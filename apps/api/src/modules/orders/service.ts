import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import { isUniqueViolation } from "../../db/postgres.js";
import { user } from "../../db/schema/auth.js";
import { products, productVariants, stores } from "../../db/schema/catalog.js";
import {
  type OrderSource,
  type OrderStatus,
  type OrderStatusChange,
  orderItems,
  orders,
} from "../../db/schema/orders.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import {
  sendNewOrderEmail,
  sendOrderReceivedEmail,
} from "../../services/email/new-order.js";
import {
  isWhatsAppCloudConfigured,
  sendNewOrderWhatsApp,
} from "../../services/whatsapp/new-order.js";
import { canManageStore } from "../stores/access.js";
import type {
  CreateOrderInput,
  ListAllOrdersQuery,
  ListOrdersQuery,
  OrderResponse,
  UpdateOrderPricingInput,
  UpdateOrderStatusInput,
} from "./schemas.js";

type OrderRow = typeof orders.$inferSelect;
type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Money is added in cents so 0.1 + 0.2 stays 0.30. */
const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

/** Moves a store may make, from each status. */
const storeMoves: Record<OrderStatus, OrderStatus[]> = {
  pending: ["accepted", "rejected"],
  accepted: ["ready", "completed"],
  ready: ["completed"],
  completed: [],
  rejected: [],
  cancelled: [],
};

/** Moves a customer may make: only cancelling a pending order. */
const customerMoves: Record<OrderStatus, OrderStatus[]> = {
  pending: ["cancelled"],
  accepted: [],
  ready: [],
  completed: [],
  rejected: [],
  cancelled: [],
};

/**
 * The saved status history. An order from before history was kept has none,
 * so the steps it surely went through are rebuilt from its dates.
 */
function historyOf(row: OrderRow): OrderStatusChange[] {
  if (row.statusHistory.length > 0) {
    return row.statusHistory;
  }
  const history: OrderStatusChange[] = [
    { status: "pending", at: row.createdAt.toISOString() },
  ];
  if (row.status !== "pending") {
    history.push({ status: row.status, at: row.updatedAt.toISOString() });
  }
  return history;
}

/** Orders with their store and lines, in the order of `rows`. */
async function toResponses(
  executor: Executor,
  rows: OrderRow[],
): Promise<OrderResponse[]> {
  if (rows.length === 0) {
    return [];
  }
  const ids = rows.map((row) => row.id);
  const storeIds = [...new Set(rows.map((row) => row.storeId))];
  const customerIds = [
    ...new Set(rows.flatMap((row) => (row.customerId ? [row.customerId] : []))),
  ];
  const [storeRows, lines, customers] = await Promise.all([
    executor
      .select({
        id: stores.id,
        name: stores.name,
        slug: stores.slug,
        logoUrl: stores.logoUrl,
        phone: stores.phone,
        whatsapp: stores.whatsapp,
        email: stores.email,
        address: stores.address,
      })
      .from(stores)
      .where(inArray(stores.id, storeIds)),
    executor
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, ids))
      .orderBy(asc(orderItems.position)),
    customerIds.length === 0
      ? Promise.resolve([])
      : executor
          .select({ id: user.id, email: user.email })
          .from(user)
          .where(inArray(user.id, customerIds)),
  ]);
  const storeById = new Map(storeRows.map((store) => [store.id, store]));
  const emailById = new Map(customers.map((row) => [row.id, row.email]));

  return rows.map((row) => {
    const store = storeById.get(row.storeId);
    if (!store) {
      throw new Error(`Store ${row.storeId} of order ${row.id} is missing.`);
    }
    return {
      id: row.id,
      status: row.status,
      currency: row.currency,
      subtotal: row.subtotal,
      deliveryFee: row.deliveryFee,
      adjustment: row.adjustment,
      adjustmentNote: row.adjustmentNote,
      total: row.total,
      fulfillment: row.fulfillment,
      deliveryAddress: row.deliveryAddress,
      paymentMethod: row.paymentMethod,
      contactName: row.contactName,
      contactPhone: row.contactPhone,
      customerEmail: row.customerId
        ? (emailById.get(row.customerId) ?? null)
        : null,
      source: row.source,
      notes: row.notes,
      store,
      statusHistory: historyOf(row),
      items: lines
        .filter((line) => line.orderId === row.id)
        .map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          name: line.name,
          variantName: line.variantName,
          imageUrl: line.imageUrl,
          unitPrice: line.unitPrice,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        })),
      archivedAt: row.archivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

async function toResponse(
  executor: Executor,
  row: OrderRow,
): Promise<OrderResponse> {
  const [order] = await toResponses(executor, [row]);
  if (!order) {
    throw new Error(`Order ${row.id} could not be read.`);
  }
  return order;
}

/** `customerId` null: an order without an account (WhatsApp). */
async function findByIdempotencyKey(
  customerId: string | null,
  key: string,
): Promise<OrderRow | null> {
  const [row] = await db
    .select()
    .from(orders)
    .where(
      and(
        customerId === null
          ? isNull(orders.customerId)
          : eq(orders.customerId, customerId),
        eq(orders.idempotencyKey, key),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Who hears about a new order, read in the order's transaction. */
type OrderRecipients = {
  storeName: string;
  storeWhatsApp: string | null;
  ownerEmail: string | null;
};

/**
 * Tells the store (email and WhatsApp) and the customer (email) about a new
 * order. Needs no database, so it can finish after the response is sent.
 * Never throws: each channel catches its own failures and logs them.
 */
export async function notifyNewOrder(
  recipients: OrderRecipients,
  order: OrderResponse,
  customer: { name: string; email: string | null },
): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  if (recipients.ownerEmail) {
    const email = {
      to: recipients.ownerEmail,
      storeName: recipients.storeName,
      orderId: order.id,
      customerName: customer.name,
      customerEmail: customer.email,
      contactName: order.contactName,
      contactPhone: order.contactPhone,
      fulfillment: order.fulfillment,
      deliveryAddress: order.deliveryAddress,
      notes: order.notes,
      currency: order.currency,
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      paymentMethod: order.paymentMethod,
      items: order.items,
    };
    tasks.push(sendNewOrderEmail(email), sendOrderReceivedEmail(email));
  }
  // The WhatsApp Cloud API notice is dormant until its secrets are set
  // (Meta business setup is on hold). The buyer sends the order on
  // WhatsApp themselves with the link on the order page instead.
  if (recipients.storeWhatsApp && isWhatsAppCloudConfigured()) {
    tasks.push(
      sendNewOrderWhatsApp({
        to: recipients.storeWhatsApp,
        storeName: recipients.storeName,
        orderId: order.id,
        contactName: order.contactName,
        contactPhone: order.contactPhone,
        fulfillment: order.fulfillment,
        deliveryAddress: order.deliveryAddress,
        notes: order.notes,
        currency: order.currency,
        // The template shows one amount, labeled as the total.
        subtotal: order.total,
        items: order.items,
      }),
    );
  }
  const results = await Promise.allSettled(tasks);
  if (results.some((result) => result.status === "rejected")) {
    console.error(`A new order notification failed for order ${order.id}.`);
  }
}

/**
 * Runs work that must not delay or fail the response. The Worker passes
 * `ctx.waitUntil`, so the work finishes after the response is sent; the
 * Node server just lets the promise run.
 */
export type RunInBackground = (work: Promise<unknown>) => void;

const runDetached: RunInBackground = (work) => {
  void work.catch(() => undefined);
};

/** A stock move: units of a variant's stock, or else of the product's. */
type StockMove = {
  productId: string | null;
  variantId: string | null;
  change: number;
};

/**
 * Adds `change` units to each variant's stock, or to the product's for a
 * line without a variant (negative takes them away). Stock not tracked
 * (null) is left alone. Callers hold the product rows' locks or checked
 * the stock in the same transaction.
 */
async function adjustStock(
  executor: Executor,
  changes: StockMove[],
): Promise<void> {
  const moves = changes.filter((move) => move.change !== 0);
  const variantMoves = moves.flatMap((move) =>
    move.variantId ? [{ id: move.variantId, change: move.change }] : [],
  );
  const productMoves = moves.flatMap((move) =>
    !move.variantId && move.productId
      ? [{ id: move.productId, change: move.change }]
      : [],
  );
  const unnest = (list: { id: string; change: number }[]) => sql`unnest(
      ${`{${list.map((move) => move.id).join(",")}}`}::text[],
      ${`{${list.map((move) => move.change).join(",")}}`}::int[]
    ) as m(id, change)`;
  // Raw SQL so stock moves don't touch updated_at: only owner edits do.
  if (productMoves.length > 0) {
    await executor.execute(sql`
      update product p
      set stock = greatest(p.stock + m.change, 0)
      from ${unnest(productMoves)}
      where p.id = m.id and p.stock is not null
    `);
  }
  if (variantMoves.length > 0) {
    await executor.execute(sql`
      update product_variant v
      set stock = greatest(v.stock + m.change, 0)
      from ${unnest(variantMoves)}
      where v.id = m.id and v.stock is not null
    `);
  }
}

export type PlacedOrder = { order: OrderResponse; created: boolean };

/**
 * Who places an order: a signed-in account on the web, or a WhatsApp
 * customer (no account) through the assistant.
 */
type Buyer = {
  id: string | null;
  name: string;
  email: string | null;
  source: OrderSource;
  whatsappConversationId: string | null;
};

/**
 * Places an order from one store. Names, prices and the currency are read
 * from the database, never taken from the client, and copied into the
 * order. Every product must be active, in that store, and in stock when the
 * store tracks stock. Placing again with the same idempotency key returns
 * the first order instead of creating another.
 */
export async function placeOrder(
  actor: AuthUser,
  input: CreateOrderInput,
  idempotencyKey: string,
  runInBackground: RunInBackground = runDetached,
): Promise<PlacedOrder> {
  const existing = await findByIdempotencyKey(actor.id, idempotencyKey);
  if (existing) {
    return { order: await toResponse(db, existing), created: false };
  }
  const [customer] = await db
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, actor.id))
    .limit(1);
  if (!customer) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in is required.");
  }
  return placeOrderFor(
    {
      id: actor.id,
      name: customer.name,
      email: customer.email,
      source: "web",
      whatsappConversationId: null,
    },
    input,
    idempotencyKey,
    runInBackground,
  );
}

/**
 * Places an order for a WhatsApp customer without an account, with the
 * same checks as the web checkout. `contactPhone` is their number.
 */
export async function placeWhatsAppOrder(
  conversation: { id: string; customerName: string | null },
  input: CreateOrderInput,
  idempotencyKey: string,
  runInBackground: RunInBackground = runDetached,
): Promise<PlacedOrder> {
  const existing = await findByIdempotencyKey(null, idempotencyKey);
  if (existing) {
    return { order: await toResponse(db, existing), created: false };
  }
  return placeOrderFor(
    {
      id: null,
      name: input.contactName ?? conversation.customerName ?? "Cliente",
      email: null,
      source: "whatsapp",
      whatsappConversationId: conversation.id,
    },
    input,
    idempotencyKey,
    runInBackground,
  );
}

async function placeOrderFor(
  customer: Buyer,
  input: CreateOrderInput,
  idempotencyKey: string,
  runInBackground: RunInBackground,
): Promise<PlacedOrder> {
  try {
    const placed = await db.transaction(async (tx) => {
      const [store] = await tx
        .select({
          id: stores.id,
          name: stores.name,
          currency: stores.currency,
          acceptsCash: stores.acceptsCash,
          acceptsTransfer: stores.acceptsTransfer,
          deliveryFee: stores.deliveryFee,
          whatsapp: stores.whatsapp,
          ownerEmail: user.email,
        })
        .from(stores)
        .leftJoin(user, eq(user.id, stores.ownerUserId))
        .where(
          and(
            eq(stores.id, input.storeId),
            eq(stores.status, "ACTIVE"),
            isNull(stores.deletedAt),
          ),
        )
        .limit(1);
      if (!store) {
        throw new ApiError(404, "NOT_FOUND", "Esta tienda no está disponible.");
      }

      if (
        input.paymentMethod &&
        !(input.paymentMethod === "cash"
          ? store.acceptsCash
          : store.acceptsTransfer)
      ) {
        throw new ApiError(
          409,
          "PAYMENT_METHOD_UNAVAILABLE",
          "Esta tienda no acepta ese método de pago.",
        );
      }

      const ids = [...new Set(input.items.map((item) => item.productId))];
      const found = await tx
        .select({
          id: products.id,
          name: products.name,
          imageUrl: products.imageUrl,
          price: products.price,
          currency: products.currency,
          stock: products.stock,
        })
        .from(products)
        .where(
          and(
            inArray(products.id, ids),
            eq(products.storeId, store.id),
            eq(products.status, "ACTIVE"),
            isNull(products.deletedAt),
          ),
        )
        // Locks the rows until the order commits, so two orders can't both
        // take the last units. Always in id order, so they never deadlock.
        .orderBy(asc(products.id))
        .for("update");
      const byId = new Map(found.map((product) => [product.id, product]));
      // The products' rows are locked, and variants only change with their
      // product (owner edits) or under its lock (orders), so these hold.
      const variantRows =
        found.length === 0
          ? []
          : await tx
              .select()
              .from(productVariants)
              .where(inArray(productVariants.productId, [...byId.keys()]));
      const variantById = new Map(variantRows.map((row) => [row.id, row]));
      const withVariants = new Set(variantRows.map((row) => row.productId));

      const unavailable = input.items.flatMap((item) => {
        const product = byId.get(item.productId);
        const variant = item.variantId
          ? variantById.get(item.variantId)
          : undefined;
        const gone =
          !product ||
          product.price === null ||
          product.currency !== store.currency ||
          (item.variantId !== null && variant?.productId !== product.id);
        return gone ? [item.productId] : [];
      });
      if (unavailable.length > 0) {
        throw new ApiError(
          409,
          "PRODUCTS_UNAVAILABLE",
          "Algunos productos ya no están disponibles.",
          { productIds: [...new Set(unavailable)] },
        );
      }

      const unchosen = input.items.filter(
        (item) => item.variantId === null && withVariants.has(item.productId),
      );
      if (unchosen.length > 0) {
        throw new ApiError(
          409,
          "VARIANT_REQUIRED",
          "Algunos productos tienen opciones: quitalos del carrito y elegí una en su página.",
          { productIds: unchosen.map((item) => item.productId) },
        );
      }

      /** The stock a line draws from: its variant's, or the product's. */
      const stockOf = (item: (typeof input.items)[number]) =>
        item.variantId
          ? (variantById.get(item.variantId)?.stock ?? null)
          : (byId.get(item.productId)?.stock ?? null);

      const short = input.items.filter((item) => {
        const stock = stockOf(item);
        return stock !== null && item.quantity > stock;
      });
      if (short.length > 0) {
        throw new ApiError(
          409,
          "OUT_OF_STOCK",
          short.every((item) => !stockOf(item))
            ? "Algunos productos están agotados."
            : "La tienda no tiene suficientes unidades de algunos productos.",
          {
            items: short.map((item) => ({
              productId: item.productId,
              variantId: item.variantId,
              available: stockOf(item) ?? 0,
            })),
          },
        );
      }

      const orderId = randomUUID();
      let subtotalCents = 0;
      const lines = input.items.map((item, position) => {
        // Checked above: every product exists with a price, and every
        // variant is the product's.
        const product = byId.get(item.productId);
        const variant = item.variantId
          ? variantById.get(item.variantId)
          : undefined;
        if (!product || product.price === null) {
          throw new Error("A checked product is missing.");
        }
        const unitPrice = variant?.price ?? product.price;
        const lineCents = toCents(unitPrice) * item.quantity;
        subtotalCents += lineCents;
        return {
          id: randomUUID(),
          orderId,
          productId: product.id,
          variantId: variant?.id ?? null,
          position,
          name: variant
            ? `${product.name} (${variant.name})`.slice(0, 200)
            : product.name,
          variantName: variant?.name ?? null,
          imageUrl: product.imageUrl,
          unitPrice,
          quantity: item.quantity,
          reservedQuantity: stockOf(item) === null ? 0 : item.quantity,
          lineTotal: fromCents(lineCents),
        };
      });

      const [row] = await tx
        .insert(orders)
        .values({
          id: orderId,
          storeId: store.id,
          customerId: customer.id,
          source: customer.source,
          whatsappConversationId: customer.whatsappConversationId,
          currency: store.currency,
          subtotal: fromCents(subtotalCents),
          deliveryFee: input.fulfillment === "delivery" ? store.deliveryFee : 0,
          paymentMethod: input.paymentMethod ?? null,
          fulfillment: input.fulfillment,
          deliveryAddress:
            input.fulfillment === "delivery" ? input.deliveryAddress : null,
          contactName: input.contactName ?? customer.name,
          contactPhone: input.contactPhone,
          notes: input.notes,
          idempotencyKey,
          statusHistory: [{ status: "pending", at: new Date().toISOString() }],
        })
        .returning();
      if (!row) {
        throw new Error("The order was not saved.");
      }
      await tx.insert(orderItems).values(lines);
      await adjustStock(
        tx,
        lines.map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          change: -line.reservedQuantity,
        })),
      );

      return {
        order: await toResponse(tx, row),
        created: true,
        recipients: {
          storeName: store.name,
          storeWhatsApp: store.whatsapp,
          ownerEmail: store.ownerEmail,
        },
      };
    });

    // The order is committed. Notifications (email, WhatsApp) run after
    // the response and can never undo or delay it.
    runInBackground(notifyNewOrder(placed.recipients, placed.order, customer));
    return { order: placed.order, created: true };
  } catch (error) {
    // A simultaneous submit with the same key saved its order first.
    if (isUniqueViolation(error)) {
      const winner = await findByIdempotencyKey(customer.id, idempotencyKey);
      if (winner) {
        return { order: await toResponse(db, winner), created: false };
      }
    }
    throw error;
  }
}

async function listWhere(
  where: ReturnType<typeof and>,
  query: Pick<ListOrdersQuery, "page" | "pageSize">,
): Promise<Page<OrderResponse>> {
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ value: count() }).from(orders).where(where),
  ]);
  return {
    items: await toResponses(db, rows),
    page: query.page,
    pageSize: query.pageSize,
    total: total?.value ?? 0,
  };
}

/** The signed-in user's own orders, newest first. */
export function listMyOrders(
  actor: AuthUser,
  query: ListOrdersQuery,
): Promise<Page<OrderResponse>> {
  return listWhere(
    and(
      eq(orders.customerId, actor.id),
      query.status ? eq(orders.status, query.status) : undefined,
    ),
    query,
  );
}

async function managedStoreOwner(storeId: string): Promise<string | null> {
  const [store] = await db
    .select({ ownerUserId: stores.ownerUserId })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1);
  return store?.ownerUserId ?? null;
}

/** Matches the client's name, phone or email. */
function matchesClient(q: string | undefined) {
  if (!q) {
    return undefined;
  }
  const term = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return or(
    ilike(orders.contactName, term),
    ilike(orders.contactPhone, term),
    exists(
      db
        .select({ one: user.id })
        .from(user)
        .where(
          and(
            eq(user.id, orders.customerId),
            or(ilike(user.name, term), ilike(user.email, term)),
          ),
        ),
    ),
  );
}

/** Orders of every store, newest first, archived ones included, for admins. */
export async function listAllOrders(
  actor: AuthUser,
  query: ListAllOrdersQuery,
): Promise<Page<OrderResponse>> {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", "Only admins can see every order.");
  }
  return listWhere(
    and(
      query.storeId ? eq(orders.storeId, query.storeId) : undefined,
      query.status ? eq(orders.status, query.status) : undefined,
      matchesClient(query.q),
    ),
    query,
  );
}

/** A store's orders, newest first, for its owner or an admin. */
export async function listStoreOrders(
  actor: AuthUser,
  storeId: string,
  query: ListOrdersQuery,
): Promise<Page<OrderResponse>> {
  const owner = await managedStoreOwner(storeId);
  if (owner === null) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  if (!canManageStore(actor, owner)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot see this store's orders.");
  }
  return listWhere(
    and(
      eq(orders.storeId, storeId),
      query.status ? eq(orders.status, query.status) : undefined,
      query.archived ? undefined : isNull(orders.archivedAt),
      matchesClient(query.q),
    ),
    query,
  );
}

/**
 * Archives every completed order of a store, taking them off its board.
 * Returns how many were archived.
 */
export async function archiveCompletedOrders(
  actor: AuthUser,
  storeId: string,
): Promise<{ archived: number }> {
  const owner = await managedStoreOwner(storeId);
  if (owner === null) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  if (!canManageStore(actor, owner)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You cannot change this store's orders.",
    );
  }
  const rows = await db
    .update(orders)
    .set({ archivedAt: new Date() })
    .where(
      and(
        eq(orders.storeId, storeId),
        eq(orders.status, "completed"),
        isNull(orders.archivedAt),
      ),
    )
    .returning({ id: orders.id });
  return { archived: rows.length };
}

type Viewer = { customer: boolean; store: boolean };

/** How `actor` relates to an order: its customer, its store (or an admin), or neither. */
async function viewerOf(
  actor: AuthUser,
  order: OrderRow,
): Promise<Viewer | null> {
  let store = isAdminRole(actor.role);
  if (!store) {
    const [row] = await db
      .select({ ownerUserId: stores.ownerUserId })
      .from(stores)
      .where(eq(stores.id, order.storeId))
      .limit(1);
    store = row?.ownerUserId === actor.id;
  }
  const customer = order.customerId === actor.id;
  return customer || store ? { customer, store } : null;
}

/**
 * Gives back the units an order took from stock, once: its lines are reset
 * to 0 so a second release gives nothing. Products are locked in id order,
 * like placing an order does.
 */
async function releaseStock(executor: Executor, orderId: string) {
  const lines = await executor
    .select({
      productId: orderItems.productId,
      variantId: orderItems.variantId,
      variantName: orderItems.variantName,
      reserved: orderItems.reservedQuantity,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  const ids = [
    ...new Set(
      lines
        .filter((line) => line.reserved > 0 && line.productId !== null)
        .map((line) => line.productId as string),
    ),
  ];
  if (ids.length === 0) {
    return;
  }
  await executor
    .select({ id: products.id })
    .from(products)
    .where(inArray(products.id, ids))
    .orderBy(asc(products.id))
    .for("update");
  await adjustStock(
    executor,
    lines.map((line) => ({
      productId: line.productId,
      variantId: line.variantId,
      // A line whose variant was deleted has nothing left to give back to.
      change: line.variantName !== null && !line.variantId ? 0 : line.reserved,
    })),
  );
  await executor
    .update(orderItems)
    .set({ reservedQuantity: 0 })
    .where(eq(orderItems.orderId, orderId));
}

const notFound = () => new ApiError(404, "NOT_FOUND", "Order was not found.");

/** One order, for its customer, its store's owner, or an admin. */
export async function getOrder(
  actor: AuthUser,
  orderId: string,
): Promise<OrderResponse> {
  const [row] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  if (!row || !(await viewerOf(actor, row))) {
    throw notFound();
  }
  return toResponse(db, row);
}

/**
 * Moves an order to a new status. The store accepts or rejects a pending
 * order, then marks it ready and completed; the customer can cancel it
 * while it is pending. The order row is locked so two moves can't race.
 */
export async function updateOrderStatus(
  actor: AuthUser,
  orderId: string,
  input: UpdateOrderStatusInput,
): Promise<OrderResponse> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .for("update")
      .limit(1);
    const viewer = row ? await viewerOf(actor, row) : null;
    if (!row || !viewer) {
      throw notFound();
    }
    if (row.status === input.status) {
      return toResponse(tx, row);
    }

    const allowed = [
      ...(viewer.store ? storeMoves[row.status] : []),
      ...(viewer.customer ? customerMoves[row.status] : []),
    ];
    if (!allowed.includes(input.status)) {
      throw new ApiError(
        409,
        "INVALID_STATUS_CHANGE",
        "El pedido no puede pasar a ese estado.",
        { from: row.status, to: input.status },
      );
    }

    if (input.status === "rejected" || input.status === "cancelled") {
      await releaseStock(tx, row.id);
    }

    const [saved] = await tx
      .update(orders)
      .set({
        status: input.status,
        statusHistory: [
          ...historyOf(row),
          { status: input.status, at: new Date().toISOString() },
        ],
        updatedAt: new Date(),
      })
      .where(eq(orders.id, row.id))
      .returning();
    if (!saved) {
      throw notFound();
    }
    return toResponse(tx, saved);
  });
}

/**
 * Sets the delivery fee and any adjustment of a pending order, so the
 * store can confirm the final total before accepting it. Only the store
 * (or an admin) can, and only while the order is pending: once accepted,
 * the total is final.
 */
export async function updateOrderPricing(
  actor: AuthUser,
  orderId: string,
  input: UpdateOrderPricingInput,
): Promise<OrderResponse> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .for("update")
      .limit(1);
    const viewer = row ? await viewerOf(actor, row) : null;
    if (!row || !viewer) {
      throw notFound();
    }
    if (!viewer.store) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Solo la tienda puede cambiar el total del pedido.",
      );
    }
    if (row.status !== "pending") {
      throw new ApiError(
        409,
        "ORDER_PRICE_FINAL",
        "El total ya está confirmado: solo se puede cambiar antes de aceptar el pedido.",
        { status: row.status },
      );
    }
    const totalCents =
      toCents(row.subtotal) +
      toCents(input.deliveryFee) +
      toCents(input.adjustment);
    if (totalCents < 0) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "El descuento no puede ser mayor que el total del pedido.",
        {
          formErrors: [],
          fieldErrors: { adjustment: ["El total no puede quedar negativo."] },
        },
      );
    }

    const [saved] = await tx
      .update(orders)
      .set({
        deliveryFee: input.deliveryFee,
        adjustment: input.adjustment,
        adjustmentNote: input.adjustment === 0 ? null : input.adjustmentNote,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, row.id))
      .returning();
    if (!saved) {
      throw notFound();
    }
    return toResponse(tx, saved);
  });
}
