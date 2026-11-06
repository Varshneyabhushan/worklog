import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import ClaudeCode, { AgentRunFailedError } from "../../src/integrations/ClaudeCode";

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

const engine = (fake: { bin: string; runsDir: string }, timeoutMs = 10_000) =>
   new ClaudeCode({
      ...fake,
      readMcpUrl: "http://127.0.0.1:8765/mcp/read",
      timeoutMs,
      maxBudgetUsd: 5,
   });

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
      expect(seen.argv.slice(0, 4)).toEqual([
         "-p",
         "--agent",
         "fde-investigator",
         "--output-format",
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
      expect(fs.readdirSync(path.join(fake.runsDir, "W-7")).some((f) => f.endsWith(".json"))).toBe(
         true,
      );
   });

   it("continues the agent's earlier session when given one", async () => {
      const fake = fakeClaude(`
         console.log(JSON.stringify({ subtype: "success", result: process.argv.slice(2).join(" ") }));`);
      const reply = await engine(fake).run({ ...REQUEST, resume: "s-1" });
      expect(reply.answer).toMatch(/--agent fde-investigator .*--resume s-1$/);
   });

   it("reports a turn the engine marks as failed", async () => {
      const fake = fakeClaude(
         `console.log(JSON.stringify({ subtype: "error_max_budget_usd", is_error: true, session_id: "s-2" }));`,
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

   it("fails when the CLI is missing", async () => {
      const fake = { bin: "/nowhere/claude", runsDir: fakeClaude("").runsDir };
      await expect(engine(fake).run(REQUEST)).rejects.toThrow("could not start /nowhere/claude");
   });
});
