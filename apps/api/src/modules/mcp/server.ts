import { McpServer } from "@modelcontextprotocol/server";
import type { AuthUser } from "../../auth/session.js";
import { getOwnedStores } from "../stores/service.js";

/** The tools an assistant gets, acting as `actor`. One server per request. */
export function createChatelMcpServer(actor: AuthUser): McpServer {
  const server = new McpServer({ name: "chatel", version: "0.1.0" });

  server.registerTool(
    "mis_tiendas",
    {
      title: "Mis tiendas",
      description:
        "Lista las tiendas del dueño conectado, con su id, nombre y estado.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const stores = await getOwnedStores(actor);
      const result = stores.map(({ id, name, slug, status }) => ({
        id,
        name,
        slug,
        status,
      }));
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    },
  );

  return server;
}
