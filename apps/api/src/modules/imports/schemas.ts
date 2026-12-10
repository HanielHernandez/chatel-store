import { z } from "zod";
import {
  type ImportColumnMapping,
  type ImportConfirmResult,
  type ImportItemAction,
  type ImportItemError,
  type ImportJobKind,
  type ImportJobStatus,
  importItemActions,
} from "../../db/schema/imports.js";

function queryNumber(fallback: number, max: number) {
  return z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().min(1).max(max),
  );
}

export const listImportsQuerySchema = z.object({
  page: queryNumber(1, 10_000),
  pageSize: queryNumber(20, 100),
});

export type ListImportsQuery = z.infer<typeof listImportsQuerySchema>;

export const createImportFieldsSchema = z.object({
  storeId: z.uuid(),
});

/** An import job as the API returns it. The storage key stays internal. */
export type ImportJobResponse = {
  id: string;
  storeId: string;
  kind: ImportJobKind;
  originalFilename: string;
  status: ImportJobStatus;
  totalItems: number;
  error: string | null;
  /** For a sheet in review or later, how its columns were read. */
  columnMapping: ImportColumnMapping | null;
  /** What confirming did, once the job is completed. */
  confirmResult: ImportConfirmResult | null;
  createdAt: string;
  updatedAt: string;
};

export type ImportItemResponse = {
  id: string;
  data: Record<string, unknown>;
  valid: boolean;
  errors: ImportItemError[] | null;
  action: ImportItemAction;
  matchedProductId: string | null;
  /** The product an update would change, while it still exists. */
  matchedProduct: {
    id: string;
    name: string;
    sku: string | null;
    /** Its current category's name, or null. */
    category: string | null;
  } | null;
  /**
   * Whether the item's category is one the store has (`existing`) or one
   * confirming will create (`new`); null when the item names none.
   */
  categoryStatus: "existing" | "new" | null;
  /**
   * For an update, when the item would replace the product's category with
   * another: both names, so the owner sees the change before confirming.
   */
  categoryChange: { from: string; to: string } | null;
  /** Order in the file, from 0. */
  position: number;
  /** The spreadsheet row the item came from; null for images. */
  sourceRow: number | null;
  createdAt: string;
};

export type ImportJobDetailResponse = ImportJobResponse & {
  items: ImportItemResponse[];
};

export const importItemParamsSchema = z.object({
  id: z.uuid(),
  itemId: z.uuid(),
});

/**
 * The fields an owner can edit on an item. Anything else, such as a
 * product status, is rejected. Values are checked again afterwards, so an
 * edit may leave the item invalid for the owner to finish.
 */
const editableItemData = z.strictObject({
  name: z.string().max(200).nullable().optional(),
  description: z.string().max(5000).nullable().optional(),
  price: z.number().finite().nullable().optional(),
  currency: z.string().max(10).nullable().optional(),
  sku: z.string().max(100).nullable().optional(),
  stock: z.number().int().nullable().optional(),
  category: z.string().max(100).nullable().optional(),
});

export const editImportItemSchema = z
  .strictObject({
    data: editableItemData.optional(),
    action: z.enum(importItemActions).optional(),
    /** The existing product an `update` item changes. */
    matchedProductId: z.string().min(1).max(100).nullable().optional(),
  })
  .refine(
    (body) =>
      body.data !== undefined ||
      body.action !== undefined ||
      body.matchedProductId !== undefined,
    { message: "Send data, action or matchedProductId." },
  );

export type EditImportItemInput = z.infer<typeof editImportItemSchema>;

export const confirmImportSchema = z.strictObject({
  itemIds: z.array(z.uuid()).min(1).max(5000).optional(),
});

export type ConfirmImportInput = z.infer<typeof confirmImportSchema>;

export const createImageUploadSchema = z.strictObject({
  storeId: z.uuid(),
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().min(1).max(100),
  size: z.number().int().positive(),
});

export type CreateImageUploadInput = z.infer<typeof createImageUploadSchema>;

/** Where and how the browser uploads an image, straight to storage. */
export type ImageUploadResponse = {
  jobId: string;
  uploadUrl: string;
  method: "PUT";
  /** Headers the upload must send exactly, such as content-type. */
  headers: Record<string, string>;
  expiresAt: string;
};
