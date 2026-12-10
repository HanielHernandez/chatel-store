import { z } from "zod";

function queryNumber(fallback: number, max: number) {
  return z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().min(1).max(max),
  );
}

export const listQuerySchema = z.object({
  page: queryNumber(1, 10_000),
  pageSize: queryNumber(20, 100),
  sort: z.enum(["order", "name", "createdAt", "updatedAt"]).default("order"),
  order: z.enum(["asc", "desc"]).default("asc"),
});

export const idParamSchema = z.object({
  id: z.uuid(),
});

export type ListQuery = z.infer<typeof listQuerySchema>;

export type Page<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};
