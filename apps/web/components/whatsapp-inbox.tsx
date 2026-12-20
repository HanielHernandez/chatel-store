"use client";

import {
  ArrowLeft,
  Bot,
  Hand,
  MessageCircle,
  RefreshCw,
  Send,
} from "lucide-react";
import Link from "next/link";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  StoreFilter,
  useStoreOptions,
} from "@/components/dashboard/store-filter";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api";
import { getStoreFeatures } from "@/lib/feature-flags";
import { orderStatusLabels } from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";
import { isAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";
import {
  formatWaId,
  getWhatsAppChannel,
  getWhatsAppConversation,
  listWhatsAppConversations,
  sendWhatsAppReply,
  setWhatsAppConversationMode,
  updateWhatsAppChannel,
  type WhatsAppChannel,
  type WhatsAppConversation,
  type WhatsAppConversationDetail,
  type WhatsAppMessage,
} from "@/lib/whatsapp-inbox";

const cardBox =
  "rounded-3xl border border-brand-line bg-white shadow-[0_10px_30px_rgba(38,58,53,0.06)]";

/** The API's Spanish message when it wrote one, else `fallback`. */
function errorText(caught: unknown, fallback: string): string {
  if (caught instanceof ApiRequestError) {
    return caught.serverMessage && caught.code !== "VALIDATION_ERROR"
      ? caught.serverMessage
      : caught.message || fallback;
  }
  return fallback;
}

function shortTime(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return date.toLocaleString("es-NI", {
    timeZone: "America/Managua",
    ...(sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
  });
}

function preview(message: WhatsAppMessage | null): string {
  if (!message) return "";
  const prefix =
    message.author === "bot"
      ? "Asistente: "
      : message.author === "owner"
        ? "Vos: "
        : "";
  if (message.author === "system") return message.body ?? "";
  return `${prefix}${message.body ?? `[${message.kind}]`}`;
}

/** Turns the assistant on or off and edits what it should know. */
function AssistantSettings({
  storeId,
  admin,
}: {
  storeId: string;
  admin: boolean;
}) {
  const [channel, setChannel] = useState<WhatsAppChannel | null>(null);
  const [instructions, setInstructions] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setChannel(null);
    getWhatsAppChannel(storeId)
      .then((next) => {
        if (!active) return;
        setChannel(next);
        setInstructions(next.instructions ?? "");
        setPhoneNumberId(next.phoneNumberId ?? "");
      })
      .catch(() => {
        if (active) setError("No se pudo cargar la configuración.");
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  async function save(input: Parameters<typeof updateWhatsAppChannel>[1]) {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const next = await updateWhatsAppChannel(storeId, input);
      setChannel(next);
      setInstructions(next.instructions ?? "");
      setPhoneNumberId(next.phoneNumberId ?? "");
      setMessage("Guardado.");
    } catch (caught) {
      setError(errorText(caught, "No se pudo guardar."));
    } finally {
      setSaving(false);
    }
  }

  if (!channel) {
    return (
      <div className={cn(cardBox, "px-5 py-5 text-sm text-muted-foreground")}>
        {error ?? "Cargando…"}
      </div>
    );
  }

  const missing = [
    channel.webhookReady ? null : "recibir mensajes (webhook)",
    channel.sendingReady ? null : "enviar mensajes (token de WhatsApp)",
    channel.assistantReady ? null : "el asistente (clave de Anthropic)",
  ].filter(Boolean);

  return (
    <div className={cn(cardBox, "space-y-4 px-5 py-5 sm:px-6")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-medium text-brand-ink">Asistente de ventas</h2>
          <p className="text-sm text-muted-foreground">
            {channel.connected
              ? `Número conectado: ${channel.displayPhone ? `+${channel.displayPhone}` : "esperando el primer mensaje"}.`
              : "Esta tienda todavía no tiene un número de WhatsApp conectado."}
          </p>
        </div>
        {channel.connected ? (
          <Button
            type="button"
            variant={channel.botEnabled ? "outline" : "default"}
            className="rounded-full px-5"
            disabled={saving}
            onClick={() => save({ botEnabled: !channel.botEnabled })}
          >
            <Bot className="size-4" />
            {channel.botEnabled ? "Apagar asistente" : "Encender asistente"}
          </Button>
        ) : null}
      </div>

      {channel.connected ? (
        <p
          className={cn(
            "rounded-2xl px-4 py-3 text-sm",
            channel.botEnabled
              ? "bg-brand-cream text-brand-ink"
              : "bg-muted text-muted-foreground",
          )}
        >
          {channel.botEnabled
            ? "El asistente responde a tus clientes, busca productos en tu catálogo y crea pedidos cuando el cliente confirma. Si no sabe algo, te pasa el chat."
            : "El asistente está apagado: los mensajes llegan aquí y los respondés vos."}
        </p>
      ) : null}

      {missing.length > 0 ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Falta configurar en el servidor: {missing.join(", ")}.
        </p>
      ) : null}

      {admin ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (phoneNumberId.trim()) {
              void save({ phoneNumberId: phoneNumberId.trim() });
            }
          }}
        >
          <label htmlFor="wa-phone-number-id" className="space-y-1 text-sm">
            <span className="text-muted-foreground">
              Phone number ID de Meta (solo administradores)
            </span>
            <Input
              id="wa-phone-number-id"
              value={phoneNumberId}
              onChange={(event) => setPhoneNumberId(event.target.value)}
              inputMode="numeric"
              className="w-64"
            />
          </label>
          <Button
            type="submit"
            variant="outline"
            className="rounded-full"
            disabled={saving}
          >
            {channel.connected ? "Cambiar número" : "Conectar número"}
          </Button>
        </form>
      ) : null}

      {channel.connected ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save({ instructions: instructions.trim() || null });
          }}
        >
          <label htmlFor="wa-instructions" className="block space-y-1 text-sm">
            <span className="font-medium text-brand-ink">
              Indicaciones para el asistente
            </span>
            <span className="block text-muted-foreground">
              Lo que debe saber además de tu catálogo: zonas de entrega,
              tiempos, promociones, cómo saludar, preguntas frecuentes.
            </span>
            <Textarea
              id="wa-instructions"
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              maxLength={4000}
              rows={4}
              placeholder="Ej.: Entregamos solo en Managua, de lunes a sábado. Los pasteles se piden con 2 días de anticipación."
            />
          </label>
          <Button type="submit" className="rounded-full px-5" disabled={saving}>
            Guardar indicaciones
          </Button>
        </form>
      ) : null}

      {message ? <p className="text-sm text-brand">{message}</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** WhatsApp's *bold*, shown bold. */
function withBold(text: string) {
  return text.split(/(\*[^*\n]+\*)/g).map((part, index) =>
    /^\*[^*\n]+\*$/.test(part) ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed string
      <strong key={index}>{part.slice(1, -1)}</strong>
    ) : (
      part
    ),
  );
}

function Bubble({ message }: { message: WhatsAppMessage }) {
  if (message.author === "system") {
    return (
      <p className="mx-auto max-w-md rounded-2xl bg-muted px-3 py-1 text-center text-xs text-muted-foreground">
        {message.body}
      </p>
    );
  }
  const mine = message.author !== "customer";
  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] space-y-1 rounded-2xl px-3 py-2 text-sm",
          mine
            ? "bg-brand-cream text-brand-ink"
            : "border border-brand-line bg-white",
        )}
      >
        {mine ? (
          <p className="text-xs font-medium text-brand">
            {message.author === "bot" ? "Asistente" : "Vos"}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words">
          {message.body !== null ? (
            withBold(message.body)
          ) : (
            <span className="italic text-muted-foreground">
              [{message.kind} sin texto]
            </span>
          )}
        </p>
        <p className="text-right text-[11px] text-muted-foreground">
          {shortTime(message.createdAt)}
          {message.status === "failed" ? " · no se envió" : ""}
        </p>
      </div>
    </div>
  );
}

/** One chat: messages, its orders, the reply box and who answers it. */
function ConversationPane({
  conversationId,
  onBack,
  onChanged,
}: {
  conversationId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<WhatsAppConversationDetail | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const lastId = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await getWhatsAppConversation(conversationId);
      setDetail(next);
      const newest = next.messages.at(-1)?.id ?? null;
      if (newest !== lastId.current) {
        lastId.current = newest;
        requestAnimationFrame(() =>
          bottom.current?.scrollIntoView({ block: "end" }),
        );
      }
    } catch {
      setError("No se pudo cargar la conversación.");
    }
  }, [conversationId]);

  useEffect(() => {
    setDetail(null);
    lastId.current = null;
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 5000);
    return () => clearInterval(timer);
  }, [load]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      await sendWhatsAppReply(conversationId, text);
      setDraft("");
      await load();
      onChanged();
    } catch (caught) {
      setError(errorText(caught, "No se pudo enviar el mensaje."));
    } finally {
      setBusy(false);
    }
  }

  async function switchMode() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await setWhatsAppConversationMode(
        conversationId,
        detail.mode === "bot" ? "human" : "bot",
      );
      await load();
      onChanged();
    } catch (caught) {
      setError(errorText(caught, "No se pudo cambiar."));
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        {error ?? "Cargando…"}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-brand-line px-4 py-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label="Volver a los chats"
          onClick={onBack}
        >
          <ArrowLeft className="size-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-brand-ink">
            {detail.customerName ?? formatWaId(detail.waId)}
          </p>
          <a
            href={`https://wa.me/${detail.waId}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-muted-foreground hover:underline"
          >
            {formatWaId(detail.waId)}
          </a>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-full"
          disabled={busy}
          onClick={switchMode}
        >
          {detail.mode === "bot" ? (
            <>
              <Hand className="size-4" /> Tomar el chat
            </>
          ) : (
            <>
              <Bot className="size-4" /> Devolver al asistente
            </>
          )}
        </Button>
      </div>

      {detail.mode === "human" ? (
        <p className="border-b border-brand-line bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Atendés vos: el asistente no responde este chat
          {detail.handoffReason ? ` (${detail.handoffReason})` : ""}.
        </p>
      ) : null}

      {detail.orders.length > 0 ? (
        <div className="flex flex-wrap gap-2 border-b border-brand-line px-4 py-2">
          {detail.orders.map((order) => (
            <Link
              key={order.id}
              href="/dashboard/orders"
              className="rounded-full bg-brand-cream px-3 py-1 text-xs text-brand-ink hover:underline"
            >
              Pedido #{order.number} · {orderStatusLabels[order.status]} ·{" "}
              {formatProductPrice(order.total, order.currency)}
            </Link>
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-[#f7f5ef] px-4 py-4">
        {detail.messages.map((message) => (
          <Bubble key={message.id} message={message} />
        ))}
        <div ref={bottom} />
      </div>

      <form
        onSubmit={send}
        className="space-y-2 border-t border-brand-line px-4 py-3"
      >
        {detail.windowOpen ? (
          <div className="flex items-end gap-2">
            <Textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              rows={1}
              maxLength={4000}
              placeholder={
                detail.mode === "bot"
                  ? "Escribí para tomar el chat…"
                  : "Escribí tu respuesta…"
              }
              className="max-h-40 min-h-10"
            />
            <Button
              type="submit"
              size="icon"
              className="shrink-0 rounded-full"
              disabled={busy || !draft.trim()}
              aria-label="Enviar"
            >
              <Send className="size-4" />
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Pasaron más de 24 horas desde el último mensaje del cliente.
            WhatsApp solo permite volver a escribirle con una plantilla
            aprobada; podés{" "}
            <a
              href={`https://wa.me/${detail.waId}`}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              escribirle desde tu teléfono
            </a>
            .
          </p>
        )}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}

/** The chats list and the open chat, side by side on a computer. */
function Inbox({ storeId }: { storeId: string }) {
  const [items, setItems] = useState<WhatsAppConversation[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const page = await listWhatsAppConversations(storeId);
      setItems(page.items);
      setError(null);
    } catch {
      setError("No se pudieron cargar los chats.");
    }
  }, [storeId]);

  useEffect(() => {
    setItems(null);
    const chat = new URLSearchParams(window.location.search).get("chat");
    setOpenId(chat);
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15000);
    return () => clearInterval(timer);
  }, [refresh]);

  return (
    <div
      className={cn(
        cardBox,
        "grid h-[70vh] min-h-[480px] overflow-hidden md:grid-cols-[320px_1fr]",
      )}
    >
      <div
        className={cn(
          "min-h-0 flex-col border-brand-line md:flex md:border-r",
          openId ? "hidden" : "flex",
        )}
      >
        <div className="flex items-center justify-between border-b border-brand-line px-4 py-3">
          <p className="font-medium text-brand-ink">Chats</p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Actualizar"
            onClick={() => void refresh()}
          >
            <RefreshCw className="size-4" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {error ? (
            <p className="p-4 text-sm text-destructive">{error}</p>
          ) : items === null ? (
            <p className="p-4 text-sm text-muted-foreground">Cargando…</p>
          ) : items.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              Todavía no hay chats. Cuando un cliente escriba a tu WhatsApp,
              aparece aquí.
            </p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenId(item.id);
                      setItems(
                        (current) =>
                          current?.map((row) =>
                            row.id === item.id ? { ...row, unread: 0 } : row,
                          ) ?? null,
                      );
                    }}
                    className={cn(
                      "flex w-full gap-3 border-b border-brand-line px-4 py-3 text-left hover:bg-brand-cream/60",
                      openId === item.id && "bg-brand-cream",
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium text-brand-ink">
                          {item.customerName ?? formatWaId(item.waId)}
                        </p>
                        {item.mode === "human" ? (
                          <span className="shrink-0 rounded-full bg-amber-100 px-2 text-[11px] text-amber-900">
                            Atendés vos
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {preview(item.lastMessage)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-[11px] text-muted-foreground">
                        {shortTime(item.lastMessageAt)}
                      </span>
                      {item.unread > 0 ? (
                        <span className="rounded-full bg-brand px-1.5 text-[11px] font-medium text-white">
                          {item.unread}
                        </span>
                      ) : null}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className={cn("min-h-0", openId ? "block" : "hidden md:block")}>
        {openId ? (
          <ConversationPane
            key={openId}
            conversationId={openId}
            onBack={() => setOpenId(null)}
            onChanged={() => void refresh()}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
            <MessageCircle className="size-8 text-brand" />
            Elegí un chat para verlo.
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The WhatsApp page: the assistant's settings and the chats with
 * customers. An owner sees their store; an admin picks one.
 */
export function WhatsAppInboxView() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const { stores, error } = useStoreOptions(admin);
  const [storeId, setStoreId] = useState<string | null>(null);
  // Whether the module is on for the store; admins always see it.
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    if (stores && !storeId) setStoreId(stores[0]?.id ?? null);
  }, [storeId, stores]);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    setEnabled(null);
    getStoreFeatures(storeId)
      .then((result) => {
        if (active) setEnabled(result.features.includes("whatsapp"));
      })
      .catch(() => {
        if (active) setEnabled(false);
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  return (
    <section className="space-y-5">
      <PageHeader
        title="WhatsApp"
        description="Tu asistente de ventas atiende a los clientes que escriben a tu WhatsApp. Aquí ves cada chat y podés responder vos."
      />
      {stores && storeId && (admin || stores.length > 1) ? (
        <StoreFilter stores={stores} value={storeId} onChange={setStoreId} />
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {stores && stores.length === 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Creá tu tienda para usar WhatsApp.
          </p>
          <Link
            href="/dashboard/store"
            className={cn(buttonVariants(), "rounded-full px-5")}
          >
            Ir a mi tienda
          </Link>
        </div>
      ) : null}
      {storeId && enabled === false ? (
        admin ? (
          <p className={cn(cardBox, "px-5 py-4 text-sm text-muted-foreground")}>
            WhatsApp no está activo para esta tienda: el dueño no lo ve y el
            asistente no responde. Activalo en{" "}
            <Link href="/dashboard/features" className="text-brand underline">
              Funciones
            </Link>
            .
          </p>
        ) : (
          <p className={cn(cardBox, "px-5 py-4 text-sm text-muted-foreground")}>
            WhatsApp todavía no está habilitado para tu tienda. Escribinos a
            soporte si querés usarlo.
          </p>
        )
      ) : null}
      {storeId && (admin || enabled) ? (
        <>
          <AssistantSettings
            key={`s-${storeId}`}
            storeId={storeId}
            admin={admin}
          />
          <Inbox key={`i-${storeId}`} storeId={storeId} />
        </>
      ) : null}
    </section>
  );
}
