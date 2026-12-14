import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import { siteBanners, siteNotice } from "../../db/schema/site.js";
import { ApiError } from "../../http/errors.js";
import { fileIdAt } from "../files/repository.js";
import { uploadedImagesAllowed } from "../files/service.js";
import type {
  AdminSiteContent,
  BannerInput,
  BannerResponse,
  NoticeInput,
  NoticeResponse,
  PublicSiteContent,
} from "./schemas.js";

const noticeId = "main";

type NoticeRow = typeof siteNotice.$inferSelect;
type BannerRow = typeof siteBanners.$inferSelect;

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toNotice(row: NoticeRow): NoticeResponse {
  return {
    message: row.message,
    linkUrl: row.linkUrl,
    linkLabel: row.linkLabel,
    visible: row.visible,
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toBanner(row: BannerRow): BannerResponse {
  return {
    id: row.id,
    kicker: row.kicker,
    title: row.title,
    text: row.text,
    linkUrl: row.linkUrl,
    linkLabel: row.linkLabel,
    imageUrl: row.imageUrl,
    mobileImageUrl: row.mobileImageUrl,
    sortOrder: row.sortOrder,
    active: row.active,
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
  };
}

function assertAdmin(actor: AuthUser): void {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only an admin can manage the site content.",
    );
  }
}

/** Whether a row with these dates shows at `now`. */
function inDates(
  row: { startsAt: Date | null; endsAt: Date | null },
  now: Date,
): boolean {
  return (
    (row.startsAt === null || row.startsAt <= now) &&
    (row.endsAt === null || row.endsAt > now)
  );
}

export async function getPublicSiteContent(
  now = new Date(),
): Promise<PublicSiteContent> {
  const [notices, banners] = await Promise.all([
    db.select().from(siteNotice).where(eq(siteNotice.id, noticeId)).limit(1),
    db
      .select()
      .from(siteBanners)
      .where(
        and(
          eq(siteBanners.active, true),
          or(isNull(siteBanners.startsAt), lte(siteBanners.startsAt, now)),
          or(isNull(siteBanners.endsAt), gt(siteBanners.endsAt, now)),
        ),
      )
      .orderBy(asc(siteBanners.sortOrder), asc(siteBanners.createdAt)),
  ]);
  const notice = notices[0];

  return {
    notice:
      notice?.visible && inDates(notice, now)
        ? {
            message: notice.message,
            linkUrl: notice.linkUrl,
            linkLabel: notice.linkLabel,
          }
        : null,
    banners: banners.map((row) => {
      const { sortOrder, active, startsAt, endsAt, ...rest } = toBanner(row);
      return rest;
    }),
  };
}

export async function getAdminSiteContent(
  actor: AuthUser,
): Promise<AdminSiteContent> {
  assertAdmin(actor);
  const [notices, banners] = await Promise.all([
    db.select().from(siteNotice).where(eq(siteNotice.id, noticeId)).limit(1),
    db
      .select()
      .from(siteBanners)
      .orderBy(asc(siteBanners.sortOrder), asc(siteBanners.createdAt)),
  ]);
  return {
    notice: notices[0] ? toNotice(notices[0]) : null,
    banners: banners.map(toBanner),
  };
}

export async function saveNotice(
  actor: AuthUser,
  input: NoticeInput,
): Promise<NoticeResponse> {
  assertAdmin(actor);
  const values = {
    message: input.message,
    linkUrl: input.linkUrl,
    linkLabel: input.linkLabel,
    visible: input.visible,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    updatedAt: new Date(),
    updatedByUserId: actor.id,
  };
  const [row] = await db
    .insert(siteNotice)
    .values({ id: noticeId, ...values })
    .onConflictDoUpdate({ target: siteNotice.id, set: values })
    .returning();
  if (!row) {
    throw new Error("Notice upsert did not return a row.");
  }
  return toNotice(row);
}

async function assertBannerImages(
  actor: AuthUser,
  input: BannerInput,
  saved: (string | null)[] = [],
): Promise<void> {
  const allowed = await uploadedImagesAllowed(actor, {
    urls: [input.imageUrl, input.mobileImageUrl],
    kind: "banner",
    storeId: null,
    saved,
  });
  if (!allowed) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Subí la imagen del banner desde esta pantalla.",
    );
  }
}

function bannerValues(input: BannerInput) {
  const imageUrl = input.imageUrl ?? null;
  const mobileImageUrl = input.mobileImageUrl ?? null;
  return {
    kicker: input.kicker,
    title: input.title,
    text: input.text,
    linkUrl: input.linkUrl,
    linkLabel: input.linkLabel,
    imageUrl,
    imageFileId: sql`${fileIdAt(imageUrl)}`,
    mobileImageUrl,
    mobileImageFileId: sql`${fileIdAt(mobileImageUrl)}`,
    active: input.active ?? true,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
  };
}

export async function createBanner(
  actor: AuthUser,
  input: BannerInput,
): Promise<BannerResponse> {
  assertAdmin(actor);
  await assertBannerImages(actor, input);
  const [row] = await db
    .insert(siteBanners)
    .values({
      id: randomUUID(),
      ...bannerValues(input),
      // New banners go last.
      sortOrder: sql`(select coalesce(max(${siteBanners.sortOrder}) + 1, 0) from ${siteBanners})`,
    })
    .returning();
  if (!row) {
    throw new Error("Banner insert did not return a row.");
  }
  return toBanner(row);
}

async function findBanner(id: string): Promise<BannerRow> {
  const [row] = await db
    .select()
    .from(siteBanners)
    .where(eq(siteBanners.id, id))
    .limit(1);
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Banner was not found.");
  }
  return row;
}

export async function updateBanner(
  actor: AuthUser,
  id: string,
  input: BannerInput,
): Promise<BannerResponse> {
  assertAdmin(actor);
  const current = await findBanner(id);
  await assertBannerImages(actor, input, [
    current.imageUrl,
    current.mobileImageUrl,
  ]);
  const [row] = await db
    .update(siteBanners)
    .set({ ...bannerValues(input), updatedAt: new Date() })
    .where(eq(siteBanners.id, id))
    .returning();
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Banner was not found.");
  }
  return toBanner(row);
}

export async function deleteBanner(
  actor: AuthUser,
  id: string,
): Promise<{ id: string }> {
  assertAdmin(actor);
  const [row] = await db
    .delete(siteBanners)
    .where(eq(siteBanners.id, id))
    .returning({ id: siteBanners.id });
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Banner was not found.");
  }
  return row;
}

/** Puts the banners in the order of `ids`; banners not listed go after. */
export async function reorderBanners(
  actor: AuthUser,
  ids: string[],
): Promise<BannerResponse[]> {
  assertAdmin(actor);
  const unique = [...new Set(ids)];
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: siteBanners.id })
      .from(siteBanners)
      .orderBy(asc(siteBanners.sortOrder), asc(siteBanners.createdAt))
      .for("update");
    const known = new Set(rows.map((row) => row.id));
    const missing = unique.find((id) => !known.has(id));
    if (missing) {
      throw new ApiError(404, "NOT_FOUND", "Banner was not found.");
    }
    const order = [
      ...unique,
      ...rows.map((row) => row.id).filter((id) => !unique.includes(id)),
    ];
    for (const [index, id] of order.entries()) {
      await tx
        .update(siteBanners)
        .set({ sortOrder: index })
        .where(eq(siteBanners.id, id));
    }
  });
  return (await getAdminSiteContent(actor)).banners;
}
