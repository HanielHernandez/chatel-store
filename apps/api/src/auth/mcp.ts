import { env } from "../config/env.js";

/** The MCP server's URL. Tokens are issued for it and work nowhere else. */
export const mcpResource = `${env.BETTER_AUTH_URL}/mcp`;

/** What an owner can let an assistant do. */
export const mcpScopes = ["tiendas:leer"] as const;

/**
 * Any assistant may register itself only on this computer and in staging.
 * Everywhere else it stays closed until clients are limited to the ones we
 * know. It names where it is open because production sets no APP_ENV.
 */
export const allowOpenRegistration =
  env.APP_ENV === "staging" || new URL(mcpResource).hostname === "localhost";
