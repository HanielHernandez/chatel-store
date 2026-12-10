import { z } from "zod";

export const createOwnerInviteSchema = z.object({
  email: z.email(),
});

export const previewOwnerInviteSchema = z.object({
  token: z.string().trim().min(1),
});

export const acceptOwnerInviteSchema = z
  .object({
    token: z.string().trim().min(1),
    password: z.string().min(8).max(128),
    passwordConfirmation: z.string().min(8).max(128),
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    error: "Las contraseñas no coinciden.",
  });
