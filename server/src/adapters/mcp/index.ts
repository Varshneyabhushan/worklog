import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Router, type Request, type Response } from "express";
import type { Logger } from "pino";
import { registerTodayView, type McpAppOptions } from "./app";
import { registerTools } from "./tools";
import type { McpUseCases } from "./useCases";

export type { McpUseCases } from "./useCases";

export interface McpDependencies {
   useCases: McpUseCases;
   logger: Logger;
   version: string;
   app?: McpAppOptions;
}

export function createMcpServer(deps: McpDependencies, readOnly = false): McpServer {
   const server = new McpServer({
      name: readOnly ? "worklog-read" : "worklog",
      version: deps.version,
   });
   registerTools(server, deps.useCases, deps.logger, readOnly);
   if (deps.app && !readOnly) registerTodayView(server, deps.useCases, deps.app, deps.logger);
   return server;
}

/**
 * Stateless streamable HTTP: a fresh server and transport per request, so nothing is held between
 * calls. `/read` serves the read tools only, for agent runs.
 */
export function createMcpRouter(deps: McpDependencies): Router {
   const router = Router();

   const handle = (readOnly: boolean) => async (req: Request, res: Response) => {
      const server = createMcpServer(deps, readOnly);
      const transport = new StreamableHTTPServerTransport({
         sessionIdGenerator: undefined,
         enableJsonResponse: true,
      });
      res.on("close", () => {
         void transport.close();
         void server.close();
      });
      try {
         await server.connect(transport);
         await transport.handleRequest(req, res, req.body);
      } catch (err) {
         deps.logger.error({ err }, "mcp request failed");
         if (!res.headersSent) {
            res.status(500).json({
               jsonrpc: "2.0",
               error: { code: -32603, message: "Internal error" },
               id: null,
            });
         }
      }
   };
   router.post("/", handle(false));
   router.post("/read", handle(true));

   const notAllowed = (_req: Request, res: Response) =>
      res.status(405).json({
         jsonrpc: "2.0",
         error: { code: -32000, message: "Method not allowed: this server is stateless" },
         id: null,
      });
   for (const route of ["/", "/read"]) {
      router.get(route, notAllowed);
      router.delete(route, notAllowed);
   }

   return router;
}
