import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { env } from "./config/env.js";
import {
  createImportJobHandler,
  requeueUnfinishedImports,
} from "./modules/imports/process.js";
import { importQueue } from "./modules/imports/queue.js";
import { startSearchSync } from "./services/search/sync.js";

// The import queue's consumer runs in this process, next to the HTTP server.
importQueue.setHandler(createImportJobHandler({ env }));

// Copies product changes from Postgres to the search index, every second.
startSearchSync();

serve(
  {
    fetch: app.fetch,
    port: env.PORT,
  },
  (info) => {
    console.log(`Server is running on http://localhost:${info.port}`);
  },
);

requeueUnfinishedImports(importQueue)
  .then((count) => {
    if (count > 0) {
      console.log(`Requeued ${count} unfinished import job(s).`);
    }
  })
  .catch((error: unknown) => {
    console.error(
      "Could not requeue unfinished import jobs:",
      error instanceof Error ? error.message : "unknown error",
    );
  });
