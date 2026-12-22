import { env } from "../config/env.js";

/** The MCP server's URL. Tokens are issued for it and work nowhere else. */
export const mcpResource = `${env.BETTER_AUTH_URL}/mcp`;

/** What an owner can let an assistant do. */
export const mcpScopes = ["tiendas:leer"] as const;

/**
 * Any assistant may register itself while we test. Production stays closed
 * until clients are limited to the ones we know.
 */
export const allowOpenRegistration = env.APP_ENV !== "production";
