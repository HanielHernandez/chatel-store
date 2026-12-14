import { z } from "zod";

export const productCategoryName = z.string().trim().min(1).max(100);

export const createProductCategorySchema = z.strictObject({
  name: productCategoryName,
  sortOrder: z.number().int().min(0).max(100_000).optional(),
});

export type CreateProductCategoryInput = z.infer<
  typeof createProductCategorySchema
>;

export const updateProductCategorySchema = z
  .strictObject({
    name: productCategoryName.optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Send at least one field.",
  });

export type UpdateProductCategoryInput = z.infer<
  typeof updateProductCategorySchema
>;

export const reorderProductCategoriesSchema = z.strictObject({
  /** Every live category of the store, each once, first to last. */
  ids: z.array(z.uuid()).min(1).max(200),
});

export type ReorderProductCategoriesInput = z.infer<
  typeof reorderProductCategoriesSchema
>;

/** A store's product category as the API returns it to the store's owner. */
export type ProductCategoryResponse = {
  id: string;
  storeId: string;
  name: string;
  sortOrder: number;
  /** Products of the store, of any status, in this category. */
  productCount: number;
  createdAt: string;
  updatedAt: string;
};
