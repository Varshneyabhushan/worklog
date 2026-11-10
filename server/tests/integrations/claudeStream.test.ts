import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { AgentProgress } from "../../src/entities/run";
import { ClaudeStream } from "../../src/integrations/ClaudeCode/stream";
import { describeTool } from "../../src/integrations/ClaudeCode/wording";

function feed(fixture: string): {
   progress: AgentProgress[];
   stream: ClaudeStream;
} {
   const progress: AgentProgress[] = [];
   const stream = new ClaudeStream((p) => progress.push(p));
   const text = fs.readFileSync(path.join(__dirname, "fixtures", fixture), "utf-8");
   for (const line of text.split("\n")) if (line !== "") stream.line(line);
   return { progress, stream };
}

const assistant = (content: unknown[]) =>
   JSON.stringify({
      type: "assistant",
      parent_tool_use_id: null,
      message: { content },
   });
const result = (id: string, toolUseResult: unknown) =>
   JSON.stringify({
      type: "user",
      parent_tool_use_id: null,
      message: { content: [{ type: "tool_result", tool_use_id: id }] },
      tool_use_result: toolUseResult,
   });

describe("tool wording", () => {
   it.each<[string, Record<string, unknown>, string]>([
      [
         "Bash",
         { command: "curl -H 'Authorization: x'", description: "Query GCP logs" },
         "Query GCP logs",
      ],
      ["Bash", { command: "TOKEN=abc curl …" }, "Running a command"],
      ["mcp__linear__get_issue", { id: "FDE-452" }, "linear · get_issue FDE-452"],
      [
         "mcp__claude_ai_Linear__list_comments",
         { issueId: "FDE-450" },
         "claude_ai_Linear · list_comments FDE-450",
      ],
      ["Read", { file_path: "/a/b/SKILL.md" }, "Reading SKILL.md"],
      ["Grep", { pattern: "dtv-" }, "Searching for dtv-"],
      ["WebFetch", { url: "https://linear.app/x/y" }, "Fetching linear.app"],
      ["WebSearch", { query: "directv pilot" }, "Searching the web for directv pilot"],
      ["Skill", { skill: "fde-ticket-triage" }, "Using skill fde-ticket-triage"],
      ["Task", { description: "Search the repos" }, "Search the repos"],
      ["Monitor", {}, "Monitor"],
   ])("%s %j → %s", (name, input, expected) => {
      expect(describeTool(name, input)).toBe(expected);
   });

   it("cuts an MCP tool's identifying argument to 40 characters", () => {
      expect(describeTool("mcp__langfuse__get_trace", { traceId: "t".repeat(60) })).toBe(
         `langfuse · get_trace ${"t".repeat(40)}`,
      );
   });

   it.each(["toString", "constructor"])("names a tool called %s by its name", (name) => {
      expect(describeTool(name, {})).toBe(name);
   });

   it("names an MCP tool alone when no argument identifies the call", () => {
      expect(describeTool("mcp__azure__list_vaults", { limit: 5 })).toBe("azure · list_vaults");
   });
});

describe("Claude stream", () => {
   it("turns a planned run into actions, remarks and plan changes", () => {
      const { progress, stream } = feed("stream-plan.jsonl");
      const hello = { subject: "Say hello", activeForm: "Saying hello" };
      const bye = {
         subject: "Say bye",
         activeForm: "Saying bye",
         status: "pending",
      };
      expect(progress).toEqual([
         { kind: "plan", items: [{ ...hello, status: "pending" }] },
         { kind: "plan", items: [{ ...hello, status: "pending" }, bye] },
         { kind: "action", text: "Query GCP logs" },
         { kind: "plan", items: [{ ...hello, status: "in_progress" }, bye] },
         { kind: "remark", text: "Saying hello now." },
         { kind: "plan", items: [{ ...hello, status: "completed" }, bye] },
      ]);
      expect(stream.result?.session_id).toBe("s-1");
   });

   it("takes a resumed run's plan from TaskList and ignores ids it never saw", () => {
      const { progress } = feed("stream-resume.jsonl");
      expect(progress).toEqual([
         {
            kind: "plan",
            items: [
               { subject: "alpha", activeForm: null, status: "completed" },
               { subject: "beta", activeForm: null, status: "pending" },
            ],
         },
         {
            kind: "plan",
            items: [
               { subject: "alpha", activeForm: null, status: "completed" },
               { subject: "beta", activeForm: null, status: "in_progress" },
            ],
         },
      ]);
   });

   it("shows a subagent as its one line", () => {
      const { progress } = feed("stream-subagent.jsonl");
      expect(progress).toEqual([{ kind: "action", text: "Search the repos" }]);
   });

   it("skips lines that are not JSON", () => {
      const progress: AgentProgress[] = [];
      const stream = new ClaudeStream((p) => progress.push(p));
      expect(() => stream.line("Warning: something")).not.toThrow();
      expect(progress).toEqual([]);
      expect(stream.result).toBeNull();
   });

   it("makes a remark of the text's first non-empty line, whitespace collapsed", () => {
      const progress: AgentProgress[] = [];
      const stream = new ClaudeStream((p) => progress.push(p));
      stream.line(assistant([{ type: "text", text: "\n\n  The token   expired.\nMore" }]));
      expect(progress).toEqual([{ kind: "remark", text: "The token expired." }]);
   });

   it.each(["id", "task_id"])("accepts %s in TaskUpdate", (key) => {
      const progress: AgentProgress[] = [];
      const stream = new ClaudeStream((p) => progress.push(p));
      stream.line(
         assistant([
            {
               type: "tool_use",
               id: "c",
               name: "TaskCreate",
               input: { subject: "A", activeForm: "Aing" },
            },
         ]),
      );
      stream.line(result("c", { task: { id: "1", subject: "A" } }));
      stream.line(
         assistant([
            {
               type: "tool_use",
               id: "u",
               name: "TaskUpdate",
               input: { [key]: "1", status: "completed" },
            },
         ]),
      );
      expect(progress.at(-1)).toEqual({
         kind: "plan",
         items: [{ subject: "A", activeForm: "Aing", status: "completed" }],
      });
   });

   it("counts the top-level tool calls", () => {
      expect(feed("stream-plan.jsonl").stream.toolCalls).toBe(6);
      expect(feed("stream-subagent.jsonl").stream.toolCalls).toBe(1);
   });

   it("reads the session from the init line", () => {
      expect(feed("stream-plan.jsonl").stream.sessionId).toBe("s-1");
      expect(new ClaudeStream(() => {}).sessionId).toBeNull();
   });
});
