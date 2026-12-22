import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { Hono } from "hono";
import { auth } from "../../auth/auth.js";
import { mcpResource } from "../../auth/mcp.js";
import { findMcpActor } from "./access.js";
import { createChatelMcpServer } from "./server.js";

/** The MCP server: what Claude, ChatGPT and other assistants connect to. */
export const mcpRoutes = new Hono();

// Answers 401 with the sign-in address when the token is missing or invalid.
const handleMcp = requireMcpAuth(
  auth,
  async (request, claims) => {
    const actor = await findMcpActor(String(claims.sub), String(claims.azp));
    if (!actor) {
      return Response.json(
        {
          jsonrpc: "2.0",
          error: { code: -32000, message: "Esta conexión ya no tiene acceso." },
          id: null,
        },
        { status: 403 },
      );
    }
    return createMcpHandler(() => createChatelMcpServer(actor)).fetch(request);
  },
  { resource: mcpResource, requiredScopes: ["tiendas:leer"] },
);

mcpRoutes.post("/", (c) => handleMcp(c.req.raw));
mcpRoutes.all("/", (c) => c.body(null, 405, { Allow: "POST" }));
