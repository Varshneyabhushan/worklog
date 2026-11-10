import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import type { AgentProgress } from "../../entities/run";
import { AgentRunCancelledError, AgentRunFailedError } from "./errors";
import { ClaudeStream, type ClaudeResult } from "./stream";

export * from "./errors";

export interface AgentRunRequest {
   agent: string;
   taskId: string;
   prompt: string;
   /** The session to continue, when the agent has worked on the task before. */
   resume: string | null;
   onProgress?: (progress: AgentProgress) => void;
   signal?: AbortSignal;
}

export interface AgentReply {
   answer: string;
   /** Set when the engine itself reports the turn failed. */
   error: string | null;
   sessionId: string | null;
   durationMs: number;
   costUsd: number | null;
   /** Tools the agent reached for and was refused, since no one was there to approve them. */
   refusedTools: string[];
}

/** Runs one turn of an agent, unattended, and returns its final message. */
export interface AgentEngine {
   run(request: AgentRunRequest): Promise<AgentReply>;
}

export interface ClaudeCodeSettings {
   bin: string;
   runsDir: string;
   readMcpUrl: string;
   timeoutMs: number;
   maxBudgetUsd: number;
   killGraceMs?: number;
}

const READ_SERVER = "worklog-read";
const KILL_GRACE_MS = 10_000;

export default class ClaudeCode implements AgentEngine {
   constructor(private readonly settings: ClaudeCodeSettings) {}

   run({
      agent,
      taskId,
      prompt,
      resume,
      onProgress,
      signal,
   }: AgentRunRequest): Promise<AgentReply> {
      const { bin, runsDir, timeoutMs, killGraceMs = KILL_GRACE_MS } = this.settings;
      const started = Date.now();
      if (signal?.aborted) return Promise.reject(new AgentRunCancelledError(null, null, 0));
      const workDir = path.join(runsDir, taskId);
      fs.mkdirSync(workDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");

      // the flags below take several values each, so the prompt goes on stdin, not after them
      const child = spawn(bin, this.args(agent, resume), {
         cwd: workDir,
         env: { ...process.env, PATH: this.path(), CLAUDE_CODE_ENABLE_TODO_TOOLS: "1" },
         stdio: ["pipe", "pipe", "pipe"],
      });
      // a child that dies early breaks the pipe; the close handler reports why
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);

      const stream = new ClaudeStream((progress) => {
         try {
            onProgress?.(progress);
         } catch {
            // the console is a nicety; a failure in it must not cost the run
         }
      });
      let stdout = "";
      let pending = "";
      let stderr = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (text: string) => {
         stdout += text;
         const lines = (pending + text).split("\n");
         pending = lines.pop() ?? "";
         lines.forEach((line) => stream.line(line));
      });
      child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));

      const stop = () => {
         child.kill("SIGTERM");
         setTimeout(() => child.kill("SIGKILL"), killGraceMs).unref();
      };
      let timedOut = false;
      const timer = setTimeout(() => {
         timedOut = true;
         stop();
      }, timeoutMs);
      let cancelled = false;
      const cancel = () => {
         cancelled = true;
         stop();
      };
      signal?.addEventListener("abort", cancel, { once: true });

      return new Promise((resolve, reject) => {
         child.on("error", (err) => {
            clearTimeout(timer);
            reject(new AgentRunFailedError(`could not start ${bin}: ${err.message}`));
         });
         child.on("close", (code) => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", cancel);
            if (pending !== "") stream.line(pending);
            fs.writeFileSync(path.join(workDir, `${stamp}.jsonl`), stdout);
            if (stderr !== "") fs.writeFileSync(path.join(workDir, `${stamp}.err`), stderr);

            if (cancelled) {
               const calls = stream.toolCalls === 0 ? null : stream.toolCalls;
               return reject(
                  new AgentRunCancelledError(calls, stream.sessionId, Date.now() - started),
               );
            }
            if (timedOut) {
               const minutes = Math.round(timeoutMs / 60_000);
               return reject(new AgentRunFailedError(`no answer within ${minutes} minutes`));
            }
            if (stream.result) return resolve(toReply(stream.result));
            const detail = stderr.trim().split("\n").slice(-5).join("\n");
            reject(new AgentRunFailedError(`claude exited with code ${code}: ${detail}`));
         });
      });
   }

   private args(agent: string, resume: string | null): string[] {
      const mcpConfig = path.join(this.settings.runsDir, "mcp.json");
      fs.writeFileSync(
         mcpConfig,
         JSON.stringify({
            mcpServers: { [READ_SERVER]: { type: "http", url: this.settings.readMcpUrl } },
         }),
      );
      return [
         "-p",
         "--agent",
         agent,
         "--output-format",
         "stream-json",
         "--verbose",
         "--max-budget-usd",
         String(this.settings.maxBudgetUsd),
         "--mcp-config",
         mcpConfig,
         // the user's own worklog server can write; the run reads through worklog-read instead
         "--disallowedTools",
         "mcp__worklog",
         "--allowedTools",
         `mcp__${READ_SERVER}`,
         ...(resume === null ? [] : ["--resume", resume]),
      ];
   }

   /** systemd's PATH has neither the CLI's folder nor nvm's node, which agents' scripts need. */
   private path(): string {
      const dirs = [path.dirname(this.settings.bin), path.dirname(process.execPath)];
      return [...dirs, process.env.PATH ?? ""].join(path.delimiter);
   }
}

function toReply(json: ClaudeResult): AgentReply {
   const answer = json.result ?? "";
   const failed = json.is_error === true || json.subtype !== "success";
   return {
      answer,
      error: failed ? answer.trim() || (json.subtype ?? "the run reported an error") : null,
      sessionId: json.session_id ?? null,
      durationMs: json.duration_ms ?? 0,
      costUsd: json.total_cost_usd ?? null,
      refusedTools: [...new Set((json.permission_denials ?? []).map((d) => d.tool_name))],
   };
}
