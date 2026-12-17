import type { AuthUser } from "../../auth/session.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";
import { AiExtractionError } from "../../lib/ai/errors.js";
import {
  type ProductSuggestion,
  suggestProductFromImage,
} from "../../lib/ai/suggest-product.js";
import {
  categoryKey,
  listStoreCategories,
} from "../product-categories/repository.js";
import { inspectImage, maxImageBytes } from "../uploads/images.js";
import { managedStore } from "./service.js";
import { releaseSuggestion, reserveSuggestion } from "./suggestion-limit.js";

export type ProductSuggestionResponse = Omit<ProductSuggestion, "category"> & {
  /**
   * The category the photo suggests. `id` is set when the store already has
   * it (spelling and accents ignored); otherwise the owner may create it.
   */
  category: { id: string | null; name: string } | null;
  currency: "NIO" | "USD";
};

/** The model's failure as an answer the owner can act on. */
function aiFailure(error: AiExtractionError): ApiError {
  if (error.code === "NOT_CONFIGURED") {
    return new ApiError(
      503,
      "AI_UNAVAILABLE",
      "La función de fotos con IA no está disponible todavía.",
    );
  }
  if (error.retryable) {
    return new ApiError(
      503,
      "AI_UNAVAILABLE",
      "No pudimos analizar la foto ahora. Probá de nuevo en un momento.",
    );
  }
  return new ApiError(
    422,
    "AI_FAILED",
    "No pudimos leer esta foto. Probá con otra más clara.",
  );
}

/**
 * Suggests a new product's name, description, category, attributes and an
 * estimated price from one photo. Nothing is saved: the owner reviews the
 * suggestion in the product form.
 */
export async function suggestProductFromPhoto(
  actor: AuthUser,
  storeId: string,
  file: File,
): Promise<ProductSuggestionResponse> {
  const store = await managedStore(actor, storeId);

  if (file.size <= 0 || file.size > maxImageBytes) {
    throw new ApiError(
      400,
      "FILE_TOO_LARGE",
      "La imagen puede pesar hasta 5 MB.",
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // The browser's MIME type is not trusted: the bytes decide.
  const image = inspectImage(bytes);
  if (!image) {
    throw new ApiError(
      400,
      "UNSUPPORTED_IMAGE",
      "La imagen debe ser JPG, PNG o WebP.",
    );
  }

  const categories = await listStoreCategories(store.id);
  // Only failed analyses are given back; a bad photo was checked above.
  const useId = await reserveSuggestion(actor.id);
  let suggestion: ProductSuggestion;
  try {
    suggestion = await suggestProductFromImage(env, bytes, image.contentType, {
      categories: categories.map((row) => row.name),
      currency: store.currency,
    });
  } catch (error) {
    await releaseSuggestion(useId).catch(() => undefined);
    if (error instanceof AiExtractionError) {
      throw aiFailure(error);
    }
    throw error;
  }

  const { category, ...rest } = suggestion;
  const match = category
    ? categories.find((row) => categoryKey(row.name) === categoryKey(category))
    : undefined;
  return {
    ...rest,
    category: category
      ? { id: match?.id ?? null, name: match?.name ?? category }
      : null,
    currency: store.currency,
  };
}
