import { z } from "zod";
import { type FileKind, fileKinds } from "../../db/schema/files.js";
import { listQuerySchema, type Page } from "../../http/list-query.js";

export const listStoreFilesQuerySchema = listQuerySchema
  .pick({ page: true, pageSize: true })
  .extend({
    /** Avatars and site banners belong to no store. */
    kind: z
      .enum(fileKinds.filter((kind) => kind !== "avatar" && kind !== "banner"))
      .optional(),
    used: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  });

export type ListStoreFilesQuery = z.infer<typeof listStoreFilesQuerySchema>;

export type FileUse =
  | { type: "product"; id: string; name: string }
  | { type: "logo" }
  | { type: "cover" };

export type StoreFileResponse = {
  id: string;
  url: string;
  /** The uploaded file's name, or the stored one for older images. */
  name: string;
  kind: FileKind;
  contentType: string;
  /** Null for an old image whose size could not be read. */
  bytes: number | null;
  createdAt: string;
  /** Empty when the image is shown nowhere. */
  usedBy: FileUse[];
};

export type StoreFilesResponse = Page<StoreFileResponse> & {
  /** Bytes counted against the plan: images in use and recent uploads. */
  storageBytes: number;
  /** The plan's storage, or null when unlimited. */
  limitBytes: number | null;
};
