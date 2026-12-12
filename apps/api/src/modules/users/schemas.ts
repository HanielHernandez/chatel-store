import { z } from "zod";
import { ROLES } from "../../auth/roles.js";

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  /** Matches the name or the email, ignoring case. */
  q: z.string().trim().max(100).optional(),
  role: z.enum(ROLES).optional(),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export type UserResponse = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string | null;
  banned: boolean;
  /** The stores the account owns, deleted ones excluded. */
  stores: { id: string; name: string }[];
  createdAt: string;
};
