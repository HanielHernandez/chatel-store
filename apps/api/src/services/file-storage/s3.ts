import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";

type StorageConfig = {
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
  bucket: string;
  publicUrl: string;
};

function storageConfig(): StorageConfig {
  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY;
  const endpoint = env.R2_ENDPOINT;
  const bucket = env.R2_BUCKET;
  const publicUrl = env.R2_PUBLIC_URL;

  if (!accessKeyId || !secretAccessKey || !endpoint || !bucket || !publicUrl) {
    throw new ApiError(
      503,
      "STORAGE_NOT_CONFIGURED",
      "El almacenamiento de imágenes no está configurado.",
    );
  }

  return {
    accessKeyId,
    secretAccessKey,
    endpoint,
    bucket,
    publicUrl: publicUrl.replace(/\/$/, ""),
  };
}

let client: S3Client | null = null;

function storageClient(config: StorageConfig): S3Client {
  client ??= new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  return client;
}

export async function putPublicImage(input: {
  key: string;
  body: Uint8Array;
  contentType: string;
}): Promise<{ url: string }> {
  const config = storageConfig();

  try {
    await storageClient(config).send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  } catch {
    throw new ApiError(502, "STORAGE_FAILED", "No se pudo guardar la imagen.");
  }

  return { url: `${config.publicUrl}/${input.key}` };
}

/** The size and type of an object in public storage, or null if unreadable. */
export async function headPublicObject(
  key: string,
): Promise<{ bytes: number; contentType: string | null } | null> {
  const config = storageConfig();
  try {
    const head = await storageClient(config).send(
      new HeadObjectCommand({ Bucket: config.bucket, Key: key }),
    );
    return head.ContentLength === undefined
      ? null
      : { bytes: head.ContentLength, contentType: head.ContentType ?? null };
  } catch {
    return null;
  }
}
