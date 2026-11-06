import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { AgentRunFailedError } from "./errors";

export * from "./errors";

export interface AgentRunRequest {
   agent: string;
   taskId: string;
   prompt: string;
   /** The session to continue, when the agent has worked on the task before. */
   resume: string | null;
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
}

const READ_SERVER = "worklog-read";
const KILL_GRACE_MS = 10_000;

interface ClaudeJson {
   result?: string;
   subtype?: string;
   is_error?: boolean;
   session_id?: string;
   duration_ms?: number;
   total_cost_usd?: number;
   permission_denials?: { tool_name: string }[];
}

export default class ClaudeCode implements AgentEngine {
   constructor(private readonly settings: ClaudeCodeSettings) {}

   run({ agent, taskId, prompt, resume }: AgentRunRequest): Promise<AgentReply> {
      const { bin, runsDir, timeoutMs } = this.settings;
      const workDir = path.join(runsDir, taskId);
      fs.mkdirSync(workDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");

      // the flags below take several values each, so the prompt goes on stdin, not after them
      const child = spawn(bin, this.args(agent, resume), {
         cwd: workDir,
         env: { ...process.env, PATH: this.path() },
         stdio: ["pipe", "pipe", "pipe"],
      });
      // a child that dies early breaks the pipe; the close handler reports why
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);

      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
      child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));

      let timedOut = false;
      const timer = setTimeout(() => {
         timedOut = true;
         child.kill("SIGTERM");
         setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS).unref();
      }, timeoutMs);

      return new Promise((resolve, reject) => {
         child.on("error", (err) => {
            clearTimeout(timer);
            reject(new AgentRunFailedError(`could not start ${bin}: ${err.message}`));
         });
         child.on("close", (code) => {
            clearTimeout(timer);
            fs.writeFileSync(path.join(workDir, `${stamp}.json`), stdout);
            if (stderr !== "") fs.writeFileSync(path.join(workDir, `${stamp}.err`), stderr);

            if (timedOut) {
               const minutes = Math.round(timeoutMs / 60_000);
               return reject(new AgentRunFailedError(`no answer within ${minutes} minutes`));
            }
            try {
               resolve(toReply(JSON.parse(stdout) as ClaudeJson));
            } catch {
               const detail = stderr.trim().split("\n").slice(-5).join("\n");
               reject(new AgentRunFailedError(`claude exited with code ${code}: ${detail}`));
            }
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
         "json",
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

function toReply(json: ClaudeJson): AgentReply {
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
