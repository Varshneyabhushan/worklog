import { createHash } from "crypto";
import fs from "fs";
import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Logger } from "pino";
import { z } from "zod";
import { DecideReviewSchema } from "../../useCases/decideReview/schema";
import type { Today } from "../../useCases/shared/today";
import { runUseCase } from "./tools";
import type { McpUseCases } from "./useCases";

export const TODAY_VIEW_URI = "ui://worklog/today.html";
export const TODAY_META_KEY = "worklog/today";
export const todayViewUri = (build: string) => `ui://worklog/today-${build}.html`;
const VIEW_MIME_TYPE = "text/html;profile=mcp-app";
export const REVIEW_KEY_PLACEHOLDER = "__WORKLOG_REVIEW_KEY__";
export const BOARD_URL_PLACEHOLDER = "__WORKLOG_BOARD_URL__";

export interface McpAppOptions {
   /** The single-file build of the view; the view is offered only while this file exists. */
   htmlPath: string;
   reviewKey: string;
   boardUrl: string;
}

const DecideReviewToolSchema = DecideReviewSchema.extend({ key: z.string() });

// Claude Code hands the model structuredContent in place of content and the view none of it;
// _meta reaches the view and not the model.
function asGist(result: unknown): CallToolResult {
   const today = result as Today;
   const picked = today.picked.reduce((count, group) => count + group.tasks.length, 0);
   const gist =
      `Showing the worklog for ${today.date}: ${today.forReview.length} for review, ` +
      `${picked} picked, ${today.waiting.length} waiting, ${today.backlogCount} in the backlog. ` +
      "Call get_today for the details.";
   return {
      content: [{ type: "text", text: gist }],
      _meta: { [TODAY_META_KEY]: JSON.parse(JSON.stringify(today)) as unknown },
   };
}

/**
 * Hosts hide `visibility: ["app"]` tools from the model, but a host without MCP Apps lists every
 * tool; the key, written into the view's HTML, keeps decide_review out of reach there too.
 */
export function registerTodayView(
   server: McpServer,
   useCases: McpUseCases,
   options: McpAppOptions,
   logger: Logger,
): void {
   if (!fs.existsSync(options.htmlPath)) return;

   const html = fs
      .readFileSync(options.htmlPath, "utf-8")
      .replace(REVIEW_KEY_PLACEHOLDER, options.reviewKey)
      .replace(BOARD_URL_PLACEHOLDER, options.boardUrl);
   // Claude caches a view by its URI, so each build of the view gets its own.
   const viewUri = todayViewUri(createHash("sha256").update(html).digest("hex").slice(0, 12));
   const serve = (uri: URL) => ({
      contents: [{ uri: uri.href, mimeType: VIEW_MIME_TYPE, text: html }],
   });
   const metadata = {
      mimeType: VIEW_MIME_TYPE,
      description: "Today's worklog as an interactive view.",
   };
   server.registerResource("today", TODAY_VIEW_URI, metadata, serve);
   server.registerResource(
      "today-build",
      new ResourceTemplate(todayViewUri("{build}"), {
         list: () => ({ resources: [{ uri: viewUri, name: "today-build" }] }),
      }),
      metadata,
      serve,
   );

   server.registerTool(
      "show_today",
      {
         description:
            "Show the user today's worklog as an interactive view, with the review queue they decide on.",
         _meta: { ui: { resourceUri: viewUri }, "ui/resourceUri": viewUri },
      },
      () => runUseCase(useCases.getToday, {}, "show_today", logger, asGist),
   );

   server.registerTool(
      "decide_review",
      {
         description: "The user's decision on a task in review. Called by the worklog view only.",
         inputSchema: DecideReviewToolSchema,
         _meta: { ui: { visibility: ["app"] } },
      },
      ({ key, ...decision }): Promise<CallToolResult> | CallToolResult => {
         if (key !== options.reviewKey) {
            return {
               isError: true,
               content: [{ type: "text", text: "Only the worklog view can decide a review." }],
            };
         }
         return runUseCase(useCases.decideReview, decision, "decide_review", logger);
      },
   );
}
