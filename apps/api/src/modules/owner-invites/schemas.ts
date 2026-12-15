import { z } from "zod";

export const createOwnerInviteSchema = z.object({
  email: z.email(),
  planId: z.string().trim().min(1, "Elegí un plan.").max(60),
  paymentReference: z
    .string()
    .trim()
    .min(1, "Escribí el número del comprobante de pago.")
    .max(100),
});

export type CreateOwnerInviteInput = z.infer<typeof createOwnerInviteSchema>;

export const ownerInvitationStatuses = [
  "PENDING",
  "ACCEPTED",
  "EXPIRED",
] as const;

export type OwnerInvitationListStatus =
  (typeof ownerInvitationStatuses)[number];

export const listOwnerInvitesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(ownerInvitationStatuses).optional(),
  q: z.string().trim().max(200).optional(),
});

export type ListOwnerInvitesQuery = z.infer<typeof listOwnerInvitesQuerySchema>;

export type OwnerInvitationResponse = {
  id: string;
  email: string;
  plan: { id: string; name: string };
  price: number;
  currency: string;
  paymentReference: string;
  status: OwnerInvitationListStatus;
  invitedBy: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
};

export const ownerInviteIdParamSchema = z.object({
  id: z.uuid(),
});

export const previewOwnerInviteSchema = z.object({
  token: z.string().trim().min(1),
});

export const acceptOwnerInviteSchema = z
  .object({
    token: z.string().trim().min(1),
    password: z.string().min(8).max(128),
    passwordConfirmation: z.string().min(8).max(128),
    acceptTerms: z.literal(true, {
      error: "Aceptá los Términos y condiciones y la Política de privacidad.",
    }),
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    error: "Las contraseñas no coinciden.",
  });
