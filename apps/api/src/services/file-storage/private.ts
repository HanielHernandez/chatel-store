import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../../config/env.js";
import type { ImportJobKind } from "../../db/schema/imports.js";
import { ApiError } from "../../http/errors.js";

/**
 * Storage for files that must not be public, such as import uploads. Keys
 * are built by the API (never taken from a client) and use "/" separators.
 */
export type PrivateFileStorage = {
  put(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
  }): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
};

/**
 * Private storage the browser can upload to directly, with a short-lived
 * signed URL, so the file never passes through the API.
 */
export type DirectUploadStorage = PrivateFileStorage & {
  /** A URL that accepts one PUT of `contentType` to `key` until it expires. */
  createUploadUrl(input: {
    key: string;
    contentType: string;
    expiresInSeconds: number;
  }): Promise<string>;
  /** The stored size in bytes, or null when nothing is stored at `key`. */
  size(key: string): Promise<number | null>;
};

const safeKey = /^[a-z0-9][a-z0-9._/-]*$/i;

function assertSafeKey(key: string) {
  if (
    !safeKey.test(key) ||
    key.split("/").some((part) => part === ".." || part === "")
  ) {
    throw new Error("Unsafe storage key.");
  }
}

function storageFailed(): ApiError {
  return new ApiError(502, "STORAGE_FAILED", "No se pudo guardar el archivo.");
}

/** Writes files under a local directory. For development and tests. */
export function localPrivateStorage(root: string): PrivateFileStorage {
  const base = resolve(root);

  function pathFor(key: string): string {
    assertSafeKey(key);
    const path = resolve(base, ...key.split("/"));
    if (!path.startsWith(base + sep)) {
      throw new Error("Storage key escapes the uploads directory.");
    }
    return path;
  }

  return {
    async put({ key, body }) {
      const path = pathFor(key);
      try {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, body, { flag: "wx" });
      } catch {
        throw storageFailed();
      }
    },
    async get(key) {
      return new Uint8Array(await readFile(pathFor(key)));
    },
    async delete(key) {
      await rm(pathFor(key), { force: true });
    },
  };
}

/** Stores files in a private R2 bucket through the S3 API. */
export function r2PrivateStorage(): DirectUploadStorage {
  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY;
  const endpoint = env.R2_ENDPOINT;
  // A separate private bucket if set; otherwise the main bucket, where
  // import files sit under unguessable imports/{userId}/{jobId}/ keys.
  const bucket = env.R2_PRIVATE_BUCKET ?? env.R2_BUCKET;

  if (!accessKeyId || !secretAccessKey || !endpoint || !bucket) {
    throw new ApiError(
      503,
      "STORAGE_NOT_CONFIGURED",
      "El almacenamiento de archivos no está configurado.",
    );
  }

  const client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  return {
    async put({ key, body, contentType }) {
      assertSafeKey(key);
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: body,
            ContentType: contentType,
          }),
        );
      } catch {
        throw storageFailed();
      }
    },
    async get(key) {
      assertSafeKey(key);
      const result = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      if (!result.Body) {
        throw new Error("Stored file has no body.");
      }
      return await result.Body.transformToByteArray();
    },
    async delete(key) {
      assertSafeKey(key);
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async createUploadUrl({ key, contentType, expiresInSeconds }) {
      assertSafeKey(key);
      try {
        // content-type is signed: the browser must send the same one.
        return await getSignedUrl(
          client,
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            ContentType: contentType,
          }),
          {
            expiresIn: expiresInSeconds,
            signableHeaders: new Set(["content-type"]),
          },
        );
      } catch {
        throw storageFailed();
      }
    },
    async size(key) {
      assertSafeKey(key);
      try {
        const result = await client.send(
          new HeadObjectCommand({ Bucket: bucket, Key: key }),
        );
        return result.ContentLength ?? 0;
      } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } })
          .$metadata?.httpStatusCode;
        if (status === 404) {
          return null;
        }
        throw storageFailed();
      }
    },
  };
}

/**
 * The parts of a Cloudflare R2 bucket binding this storage uses. Declared
 * here so the API does not depend on the Workers types.
 */
export type R2BucketBinding = {
  put(
    key: string,
    value: Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<void>;
};

/**
 * Stores files in R2 through a Worker binding (`env.IMPORTS_BUCKET`), with
 * no credentials. Under `wrangler dev` the bucket is simulated on disk.
 */
export function r2BindingStorage(bucket: R2BucketBinding): PrivateFileStorage {
  return {
    async put({ key, body, contentType }) {
      assertSafeKey(key);
      try {
        await bucket.put(key, body, { httpMetadata: { contentType } });
      } catch {
        throw storageFailed();
      }
    },
    async get(key) {
      assertSafeKey(key);
      const object = await bucket.get(key);
      if (!object) {
        throw new Error("Stored file not found.");
      }
      return new Uint8Array(await object.arrayBuffer());
    },
    async delete(key) {
      assertSafeKey(key);
      await bucket.delete(key);
    },
  };
}

let configured: PrivateFileStorage | null = null;
let imageStorage: DirectUploadStorage | null = null;

/** The private storage chosen by FILE_STORAGE. */
export function privateStorage(): PrivateFileStorage {
  configured ??=
    env.FILE_STORAGE === "r2"
      ? r2PrivateStorage()
      : localPrivateStorage(env.UPLOADS_DIR);
  return configured;
}

/**
 * Replaces the private storage, as the Worker does with its R2 binding.
 * Pass null to go back to the one FILE_STORAGE chooses.
 */
export function setPrivateStorage(storage: PrivateFileStorage | null) {
  configured = storage;
}

/**
 * Where catalog images live: always the private R2 bucket, because the
 * browser uploads them there directly. Throws STORAGE_NOT_CONFIGURED when
 * R2_PRIVATE_BUCKET or the R2 credentials are missing.
 */
export function importImageStorage(): DirectUploadStorage {
  imageStorage ??= r2PrivateStorage();
  return imageStorage;
}

/** The storage holding an import job's file. */
export function importStorageFor(kind: ImportJobKind): PrivateFileStorage {
  return kind === "image" ? importImageStorage() : privateStorage();
}

/** Replaces the image storage, for tests. Pass null to go back to R2. */
export function setImportImageStorage(storage: DirectUploadStorage | null) {
  imageStorage = storage;
}
