import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

/** What an account holder can change about themselves. The email is not editable. */
export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, { error: "Escribí tu nombre." }).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,30}$/, { error: "Escribí un teléfono válido." })
    .nullish()
    .or(z.literal(""))
    .transform((value) => (value ? value : null)),
  address: optionalText(500),
  /** Omit to keep the picture; null removes it. */
  image: z.url().max(2000).nullable().optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export type ProfileResponse = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  image: string | null;
  role: string | null;
  /** Set once the owner finished or skipped the dashboard walkthrough. */
  ownerTourSeenAt: Date | null;
  /** Set once the buyer finished or skipped the marketplace walkthrough. */
  customerTourSeenAt: Date | null;
};
