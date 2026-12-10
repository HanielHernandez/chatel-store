import { Meilisearch } from "meilisearch";
import { env } from "../../config/env.js";

/**
 * The Meilisearch server. Only the API talks to it: browsers and apps
 * search through the API, so the key never leaves the server.
 */
export const searchClient = new Meilisearch({
  host: env.MEILISEARCH_HOST,
  apiKey: env.MEILISEARCH_API_KEY,
  timeout: 5_000,
});

/** An index name, with the environment's prefix. */
export function indexName(name: string): string {
  return `${env.MEILISEARCH_INDEX_PREFIX}${name}`;
}

/** A value quoted for a Meilisearch filter expression. */
export function filterValue(value: string): string {
  return JSON.stringify(value);
}
