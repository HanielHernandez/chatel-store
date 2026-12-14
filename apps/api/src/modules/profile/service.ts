import { eq, sql } from "drizzle-orm";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import { ApiError } from "../../http/errors.js";
import { fileIdAt } from "../files/repository.js";
import { uploadedImagesAllowed } from "../files/service.js";
import type { ProfileResponse, UpdateProfileInput } from "./schemas.js";

const columns = {
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  address: user.address,
  image: user.image,
  role: user.role,
  ownerTourSeenAt: user.ownerTourSeenAt,
  customerTourSeenAt: user.customerTourSeenAt,
};

export async function getProfile(actor: AuthUser): Promise<ProfileResponse> {
  const [row] = await db
    .select(columns)
    .from(user)
    .where(eq(user.id, actor.id))
    .limit(1);
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Account was not found.");
  }
  return row;
}

const tourColumns = {
  owner: "ownerTourSeenAt",
  customer: "customerTourSeenAt",
} as const;

/**
 * Records that the user finished or skipped a walkthrough (the owner's in the
 * dashboard, the buyer's in the marketplace), so it doesn't open again on any
 * device. Replaying it later keeps the first date.
 */
export async function markTourSeen(
  actor: AuthUser,
  tour: keyof typeof tourColumns,
): Promise<ProfileResponse> {
  const key = tourColumns[tour];
  const column = user[key];
  const [row] = await db
    .update(user)
    .set({ [key]: sql`coalesce(${column}, now())` })
    .where(eq(user.id, actor.id))
    .returning(columns);
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Account was not found.");
  }
  return row;
}

/**
 * A picture must come from our avatar upload, by this user, not any address
 * on the web. The picture the profile already has passes.
 */
async function checkImage(
  actor: AuthUser,
  url: string | null | undefined,
): Promise<void> {
  if (!url) {
    return;
  }
  const [current] = await db
    .select({ image: user.image })
    .from(user)
    .where(eq(user.id, actor.id))
    .limit(1);
  const allowed = await uploadedImagesAllowed(actor, {
    urls: [url],
    kind: "avatar",
    storeId: null,
    saved: [current?.image ?? null],
  });
  if (!allowed) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed", {
      formErrors: [],
      fieldErrors: { image: ["Subí la imagen desde tu perfil."] },
    });
  }
}

export async function updateProfile(
  actor: AuthUser,
  input: UpdateProfileInput,
): Promise<ProfileResponse> {
  await checkImage(actor, input.image);
  const [row] = await db
    .update(user)
    .set({
      name: input.name,
      phone: input.phone,
      address: input.address,
      ...(input.image === undefined
        ? {}
        : { image: input.image, imageFileId: fileIdAt(input.image) }),
    })
    .where(eq(user.id, actor.id))
    .returning(columns);
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Account was not found.");
  }
  return row;
}
