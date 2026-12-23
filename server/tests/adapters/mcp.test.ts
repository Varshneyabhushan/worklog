import fs from "fs";
import os from "os";
import path from "path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { createMcpServer } from "../../src/adapters/mcp";
import {
   BOARD_URL_PLACEHOLDER,
   REVIEW_KEY_PLACEHOLDER,
   TODAY_META_KEY,
   TODAY_VIEW_URI,
   todayViewUri,
} from "../../src/adapters/mcp/app";
import { TASK, makeApp } from "../fakes/app";

const viewHtml = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "worklog-view-")), "app.html");
fs.writeFileSync(
   viewHtml,
   `<meta content="${REVIEW_KEY_PLACEHOLDER}"><meta content="${BOARD_URL_PLACEHOLDER}">`,
);

async function connect(htmlPath = viewHtml, readOnly = false) {
   const { useCases } = makeApp();
   const server = createMcpServer(
      {
         useCases,
         logger: pino({ level: "silent" }),
         version: "test",
         app: { htmlPath, reviewKey: "k1", boardUrl: "http://board/" },
      },
      readOnly,
   );
   const client = new Client({ name: "test", version: "test" });
   const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
   await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
   return client;
}

const text = (result: unknown) =>
   (result as { content: { type: string; text: string }[] }).content[0].text;

describe("MCP adapter", () => {
   it("offers the review decision to the view only", async () => {
      const client = await connect();
      const tools = (await client.listTools()).tools;
      const forModel = tools.filter(
         (tool) => !(tool._meta?.ui as { visibility?: string[] } | undefined)?.visibility,
      );
      expect(forModel.map((tool) => tool.name)).toContain("create_task");
      expect(forModel.some((tool) => tool.name.includes("review"))).toBe(false);
      expect(tools.find((tool) => tool.name === "decide_review")?._meta).toEqual({
         ui: { visibility: ["app"] },
      });
   });

   it("saves a brief and reads its ticks back", async () => {
      const client = await connect();
      await client.callTool({
         name: "save_brief",
         arguments: {
            since: "2026-11-02",
            sections: [
               { id: "gh", title: "GitHub", items: [{ id: "pr-23", level: "todo", text: "PR" }] },
            ],
         },
      });
      const brief = JSON.parse(text(await client.callTool({ name: "get_brief", arguments: {} })));
      expect(brief).toMatchObject({ date: "2026-11-03", since: "2026-11-02", checks: {} });
      expect(brief.sections[0].items[0]).toMatchObject({ checkable: true, links: [] });
   });

   it("offers cancel_run to the main server", async () => {
      const client = await connect();
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      expect(names).toContain("cancel_run");
   });

   it("gives an agent run the read tools only, and no view", async () => {
      const client = await connect(viewHtml, true);
      const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
      expect(names).toEqual([
         "get_day",
         "get_task",
         "get_today",
         "list_agents",
         "list_days",
         "list_meetings",
         "list_tasks",
         "search",
      ]);
      expect(client.getServerCapabilities()?.resources).toBeUndefined();
   });

   it("links show_today to a view URI that changes with each build, served with the key and board", async () => {
      const client = await connect();
      const show = (await client.listTools()).tools.find((tool) => tool.name === "show_today");
      const uri = (show?._meta?.ui as { resourceUri: string }).resourceUri;
      expect(uri).toMatch(/^ui:\/\/worklog\/today-[0-9a-f]{12}\.html$/);
      expect((await client.listResources()).resources.map((r) => r.uri)).toContain(uri);

      for (const asked of [uri, TODAY_VIEW_URI, todayViewUri("0123456789ab")]) {
         const view = await client.readResource({ uri: asked });
         expect(view.contents[0]).toMatchObject({ mimeType: "text/html;profile=mcp-app" });
         expect((view.contents[0] as { text: string }).text).toContain('content="k1"');
         expect((view.contents[0] as { text: string }).text).toContain('content="http://board/"');
      }
   });

   it("answers show_today with a gist for the model and today in _meta for the view", async () => {
      const client = await connect();
      await client.callTool({ name: "create_task", arguments: TASK });

      const shown = await client.callTool({ name: "show_today", arguments: {} });
      expect(text(shown)).toMatch(/^Showing the worklog for .*1 in the backlog/);
      expect(shown.structuredContent).toBeUndefined();
      expect(shown._meta?.[TODAY_META_KEY]).toMatchObject({ backlogCount: 1, forReview: [] });
   });

   it("leaves the view out until it is built", async () => {
      const client = await connect(path.join(os.tmpdir(), "no-such-view.html"));
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      expect(names).not.toContain("show_today");
      expect(names).not.toContain("decide_review");
   });

   it("decides a review only with the view's key", async () => {
      const client = await connect();
      await client.callTool({ name: "create_task", arguments: TASK });
      await client.callTool({ name: "move_task", arguments: { id: "W-1", status: "in_review" } });

      const refused = await client.callTool({
         name: "decide_review",
         arguments: { id: "W-1", decision: "done", key: "guess" },
      });
      expect(refused.isError).toBe(true);

      const decided = await client.callTool({
         name: "decide_review",
         arguments: { id: "W-1", decision: "done", key: "k1" },
      });
      expect(JSON.parse(text(decided)).status).toBe("done");
   });

   it("runs a use case and returns its result as JSON", async () => {
      const client = await connect();
      const created = await client.callTool({ name: "create_task", arguments: TASK });
      expect(JSON.parse(text(created))).toMatchObject({ id: "W-1", status: "backlog" });

      const today = await client.callTool({ name: "get_today", arguments: {} });
      expect(JSON.parse(text(today)).backlogCount).toBe(1);
   });

   it("posts a comment through add_comment, and an update through add_update", async () => {
      const client = await connect();
      await client.callTool({ name: "create_task", arguments: TASK });
      const args = { taskId: "W-1", body: "Asked Priyanka for the scope." };

      const comment = await client.callTool({ name: "add_comment", arguments: args });
      const update = await client.callTool({ name: "add_update", arguments: args });
      expect(JSON.parse(text(comment)).kind).toBe("comment");
      expect(JSON.parse(text(update)).kind).toBe("update");
   });

   it("lists agents, and takes an assignee and a routine author through the SDK's own parse", async () => {
      const client = await connect();
      const agents = JSON.parse(
         text(await client.callTool({ name: "list_agents", arguments: {} })),
      );
      expect(agents.map((a: { name: string }) => a.name)).toEqual(["fde-investigator"]);

      await client.callTool({ name: "create_task", arguments: TASK });
      const edited = await client.callTool({
         name: "edit_task",
         arguments: {
            id: "W-1",
            assignee: { type: "claude", name: "fde-investigator" },
            by: "routine",
         },
      });
      expect(edited.isError).toBeFalsy();
      const task = JSON.parse(text(edited));
      expect(task.assignee).toEqual({ type: "claude", name: "fde-investigator" });
      expect(task.events.at(-1).by).toEqual({ type: "system", name: "routine" });
   });

   it("accepts arguments the SDK has already parsed, such as a meeting's instants", async () => {
      const client = await connect();
      const result = await client.callTool({
         name: "add_meeting",
         arguments: { title: "Syncup", startsAt: "2026-11-03T08:00:00+05:30" },
      });
      expect(result.isError).toBeFalsy();
      expect(JSON.parse(text(result)).startsAt).toBe("2026-11-03T02:30:00.000Z");
   });

   it("reports a domain error as a tool error", async () => {
      const client = await connect();
      const result = await client.callTool({ name: "get_task", arguments: { id: "W-9" } });
      expect(result.isError).toBe(true);
      expect(text(result)).toBe("TaskNotFoundError: no task W-9");
   });
});
