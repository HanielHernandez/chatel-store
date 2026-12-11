import { eq } from "drizzle-orm";
import type { AuthUser } from "../../auth/session.js";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import { ApiError } from "../../http/errors.js";
import { avatarImagePrefix } from "../uploads/images.js";
import type { ProfileResponse, UpdateProfileInput } from "./schemas.js";

const columns = {
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  address: user.address,
  image: user.image,
  role: user.role,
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

/** A picture must come from our avatar upload, not any address on the web. */
function checkImage(url: string | null | undefined): void {
  const base = env.R2_PUBLIC_URL?.replace(/\/$/, "");
  if (url && base && !url.startsWith(`${base}/${avatarImagePrefix}`)) {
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
  checkImage(input.image);
  const [row] = await db
    .update(user)
    .set({
      name: input.name,
      phone: input.phone,
      address: input.address,
      ...(input.image === undefined ? {} : { image: input.image }),
    })
    .where(eq(user.id, actor.id))
    .returning(columns);
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Account was not found.");
  }
  return row;
}
