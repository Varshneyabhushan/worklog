import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import type { AgentProgress } from "../../src/entities/run";
import ClaudeCode, {
   AgentRunCancelledError,
   AgentRunFailedError,
} from "../../src/integrations/ClaudeCode";

/** A stand-in for the CLI: a node script that sees the same arguments, stdin and folder. */
function fakeClaude(body: string): { bin: string; runsDir: string } {
   const root = fs.mkdtempSync(path.join(os.tmpdir(), "worklog-claude-"));
   const bin = path.join(root, "claude");
   fs.writeFileSync(
      bin,
      `#!${process.execPath}\nconst stdin = require("fs").readFileSync(0, "utf-8");\n${body}\n`,
      { mode: 0o755 },
   );
   return { bin, runsDir: path.join(root, "runs") };
}

const engine = (fake: { bin: string; runsDir: string }, timeoutMs = 10_000, killGraceMs = 10_000) =>
   new ClaudeCode({
      ...fake,
      readMcpUrl: "http://127.0.0.1:8765/mcp/read",
      timeoutMs,
      maxBudgetUsd: 5,
      killGraceMs,
   });

const BASH_LINE = JSON.stringify({
   type: "assistant",
   parent_tool_use_id: null,
   message: {
      content: [
         { type: "tool_use", id: "b", name: "Bash", input: { description: "Query GCP logs" } },
      ],
   },
});
const INIT_LINE = JSON.stringify({ type: "system", subtype: "init", session_id: "s-1" });
const RESULT_LINE = JSON.stringify({ type: "result", subtype: "success", result: "Done." });

const REQUEST = {
   agent: "fde-investigator",
   taskId: "W-7",
   prompt: "Look into W-7.",
   resume: null,
};

describe("Claude Code engine", () => {
   it("runs the agent in the task's folder with the prompt on stdin, and reads its answer", async () => {
      const fake = fakeClaude(`
         console.log(JSON.stringify({
            type: "result", subtype: "success", is_error: false,
            result: JSON.stringify({ stdin, argv: process.argv.slice(2), cwd: process.cwd() }),
            session_id: "s-1", duration_ms: 4200, total_cost_usd: 0.12,
            permission_denials: [{ tool_name: "Bash" }, { tool_name: "Bash" }],
         }));`);
      const reply = await engine(fake).run(REQUEST);

      const seen = JSON.parse(reply.answer) as { stdin: string; argv: string[]; cwd: string };
      expect(seen.stdin).toBe("Look into W-7.");
      expect(seen.cwd).toBe(path.join(fake.runsDir, "W-7"));
      expect(seen.argv.slice(0, 6)).toEqual([
         "-p",
         "--agent",
         "fde-investigator",
         "--output-format",
         "stream-json",
         "--verbose",
      ]);
      expect(seen.argv).toContain("mcp__worklog");
      expect(seen.argv).not.toContain("--resume");
      expect(JSON.parse(fs.readFileSync(path.join(fake.runsDir, "mcp.json"), "utf-8"))).toEqual({
         mcpServers: { "worklog-read": { type: "http", url: "http://127.0.0.1:8765/mcp/read" } },
      });
      expect(reply).toMatchObject({
         error: null,
         sessionId: "s-1",
         durationMs: 4200,
         costUsd: 0.12,
         refusedTools: ["Bash"],
      });
   });

   it("continues the agent's earlier session when given one", async () => {
      const fake = fakeClaude(`
         console.log(JSON.stringify({ type: "result", subtype: "success", result: process.argv.slice(2).join(" ") }));`);
      const reply = await engine(fake).run({ ...REQUEST, resume: "s-1" });
      expect(reply.answer).toMatch(/--agent fde-investigator .*--resume s-1$/);
   });

   it("reports a turn the engine marks as failed", async () => {
      const fake = fakeClaude(
         `console.log(JSON.stringify({ type: "result", subtype: "error_max_budget_usd", is_error: true, session_id: "s-2" }));`,
      );
      expect(await engine(fake).run(REQUEST)).toMatchObject({
         error: "error_max_budget_usd",
         sessionId: "s-2",
      });
   });

   it("fails with the end of stderr when the CLI prints no result", async () => {
      const fake = fakeClaude(`console.error("Not logged in"); process.exit(1);`);
      await expect(engine(fake).run(REQUEST)).rejects.toThrow(
         new AgentRunFailedError("claude exited with code 1: Not logged in"),
      );
   });

   it("stops a run that outlasts the time limit", async () => {
      const fake = fakeClaude(`setTimeout(() => {}, 60_000);`);
      await expect(engine(fake, 300).run(REQUEST)).rejects.toThrow("no answer within 0 minutes");
   });

   it("turns on the plan tools", async () => {
      const fake = fakeClaude(`
         console.log(JSON.stringify({ type: "result", subtype: "success",
            result: String(process.env.CLAUDE_CODE_ENABLE_TODO_TOOLS) }));`);
      expect((await engine(fake).run(REQUEST)).answer).toBe("1");
   });

   it("reports progress as it streams", async () => {
      const fake = fakeClaude(`
         console.log(${JSON.stringify(BASH_LINE)});
         setTimeout(() => console.log(${JSON.stringify(RESULT_LINE)}), 300);`);
      const progress: AgentProgress[] = [];
      let resolved = false;
      const running = engine(fake)
         .run({ ...REQUEST, onProgress: (p) => progress.push(p) })
         .then(() => (resolved = true));
      await vi.waitFor(() =>
         expect(progress).toEqual([{ kind: "action", text: "Query GCP logs" }]),
      );
      expect(resolved).toBe(false);
      await running;
   });

   it("parses a line split across writes", async () => {
      const half = RESULT_LINE.length / 2;
      const fake = fakeClaude(`
         process.stdout.write(${JSON.stringify(RESULT_LINE.slice(0, half))});
         setTimeout(() => process.stdout.write(${JSON.stringify(RESULT_LINE.slice(half) + "\n")}), 50);`);
      expect((await engine(fake).run(REQUEST)).answer).toBe("Done.");
   });

   it("keeps a character split across writes whole", async () => {
      const line = JSON.stringify({ type: "result", subtype: "success", result: "a — b" }) + "\n";
      const bytes = Buffer.from(line);
      const cut = bytes.indexOf(Buffer.from("—")) + 1;
      const fake = fakeClaude(`
         const bytes = Buffer.from(${JSON.stringify(bytes.toString("base64"))}, "base64");
         process.stdout.write(bytes.subarray(0, ${cut}));
         setTimeout(() => process.stdout.write(bytes.subarray(${cut})), 50);`);
      expect((await engine(fake).run(REQUEST)).answer).toBe("a — b");
   });

   it("survives a progress callback that throws", async () => {
      const fake = fakeClaude(
         `console.log(${JSON.stringify(BASH_LINE)}); console.log(${JSON.stringify(RESULT_LINE)});`,
      );
      const reply = await engine(fake).run({
         ...REQUEST,
         onProgress: () => {
            throw new Error("x");
         },
      });
      expect(reply.answer).toBe("Done.");
   });

   it("keeps the raw stream as the run's log", async () => {
      const fake = fakeClaude(
         `console.log(${JSON.stringify(BASH_LINE)}); console.log(${JSON.stringify(RESULT_LINE)});`,
      );
      await engine(fake).run(REQUEST);
      const logs = fs
         .readdirSync(path.join(fake.runsDir, "W-7"))
         .filter((f) => f.endsWith(".jsonl"));
      expect(logs).toHaveLength(1);
      expect(fs.readFileSync(path.join(fake.runsDir, "W-7", logs[0]), "utf-8")).toBe(
         `${BASH_LINE}\n${RESULT_LINE}\n`,
      );
   });

   it("fails when the stream has no result line", async () => {
      const fake = fakeClaude(
         `console.log(${JSON.stringify(BASH_LINE)}); console.error("boom"); process.exit(1);`,
      );
      await expect(engine(fake).run(REQUEST)).rejects.toThrow(
         new AgentRunFailedError("claude exited with code 1: boom"),
      );
   });

   it("stops the CLI when cancelled", async () => {
      const fake = fakeClaude(`
         console.log(${JSON.stringify(INIT_LINE)});
         console.log(${JSON.stringify(BASH_LINE)});
         setTimeout(() => {}, 60_000);`);
      const controller = new AbortController();
      const started = Date.now();
      const running = engine(fake).run({
         ...REQUEST,
         signal: controller.signal,
         onProgress: () => controller.abort(),
      });
      await expect(running).rejects.toMatchObject({
         constructor: AgentRunCancelledError,
         toolCalls: 1,
         sessionId: "s-1",
      });
      expect(Date.now() - started).toBeLessThan(2000);
   });

   it("kills a CLI that ignores SIGTERM", async () => {
      const fake = fakeClaude(`
         process.on("SIGTERM", () => {});
         console.log(${JSON.stringify(BASH_LINE)});
         setInterval(() => {}, 1000);`);
      const controller = new AbortController();
      const running = engine(fake, 10_000, 200).run({
         ...REQUEST,
         signal: controller.signal,
         onProgress: () => controller.abort(),
      });
      await expect(running).rejects.toBeInstanceOf(AgentRunCancelledError);
   });

   it("rejects at once when cancelled before it starts", async () => {
      const fake = fakeClaude(`require("fs").writeFileSync("started", "yes");`);
      const controller = new AbortController();
      controller.abort();
      await expect(
         engine(fake).run({ ...REQUEST, signal: controller.signal }),
      ).rejects.toMatchObject({
         constructor: AgentRunCancelledError,
         toolCalls: null,
         sessionId: null,
      });
      expect(fs.existsSync(path.join(fake.runsDir, "W-7", "started"))).toBe(false);
   });

   it("fails when the CLI is missing", async () => {
      const fake = { bin: "/nowhere/claude", runsDir: fakeClaude("").runsDir };
      await expect(engine(fake).run(REQUEST)).rejects.toThrow("could not start /nowhere/claude");
   });
});
