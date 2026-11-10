import pino from "pino";
import { createUseCases } from "../../src/app";
import type { Agent } from "../../src/entities/actor";
import type { AgentCatalog } from "../../src/integrations/AgentFolders";
import type { AgentProgress } from "../../src/entities/run";
import {
   AgentRunCancelledError,
   type AgentEngine,
   type AgentReply,
   type AgentRunRequest,
} from "../../src/integrations/ClaudeCode";
import type { Clock } from "../../src/integrations/Clock";
import type { FileWriter } from "../../src/integrations/FileSystem";
import { openDatabase, type Db } from "../../src/persistence/sqlite/database";

export const IST = "Asia/Kolkata";

export class FakeClock implements Clock {
   constructor(public current: Date) {}

   now(): Date {
      return this.current;
   }

   set(iso: string): void {
      this.current = new Date(iso);
   }
}

export class MemoryFiles implements FileWriter {
   readonly written = new Map<string, string>();

   read(filePath: string): string | null {
      return this.written.get(filePath) ?? null;
   }

   writeAtomic(filePath: string, content: string): void {
      this.written.set(filePath, content);
   }
}

export const INVESTIGATOR: Agent = {
   type: "claude",
   name: "fde-investigator",
   description: "Investigates a vague FDE ticket.",
   color: "cyan",
};

export class FakeAgents implements AgentCatalog {
   constructor(public agents: Agent[] = [INVESTIGATOR]) {}

   list(): Agent[] {
      return this.agents;
   }
}

/** Sends `progress`, waits on `midRun`, then answers, or throws `failure` or, once aborted, a cancel. */
export class FakeClaude implements AgentEngine {
   readonly requests: AgentRunRequest[] = [];
   reply: AgentReply = {
      answer: "The ticket is about the brand kit's fonts.",
      error: null,
      sessionId: "s-1",
      durationMs: 252_000,
      costUsd: 0.42,
      refusedTools: [],
   };
   failure: Error | null = null;
   progress: AgentProgress[] = [];
   midRun: ((request: AgentRunRequest) => void | Promise<void>) | null = null;
   ignoreAbort = false;

   async run(request: AgentRunRequest): Promise<AgentReply> {
      this.requests.push(request);
      this.progress.forEach((progress) => request.onProgress?.(progress));
      await this.midRun?.(request);
      if (request.signal?.aborted && !this.ignoreAbort) {
         throw new AgentRunCancelledError(this.progress.length || null, "s-1", 1000);
      }
      if (this.failure) throw this.failure;
      return this.reply;
   }
}

export interface TestApp {
   db: Db;
   clock: FakeClock;
   files: MemoryFiles;
   agents: FakeAgents;
   claude: FakeClaude;
   useCases: ReturnType<typeof createUseCases>;
}

/** The real wiring over an in-memory database, at 10:00 IST on 03-11-2026 unless told otherwise. */
export function makeApp(nowIso = "2026-11-03T04:30:00Z"): TestApp {
   const db = openDatabase(":memory:");
   const clock = new FakeClock(new Date(nowIso));
   const files = new MemoryFiles();
   const agents = new FakeAgents();
   const claude = new FakeClaude();
   const useCases = createUseCases({
      db,
      clock,
      files,
      agents,
      claude,
      logger: pino({ level: "silent" }),
      timeZone: IST,
      reportRoot: "/reports",
      snapshotPath: "/data/today.json",
      backupPath: "/reports/db/worklog.sql",
      runSteps: 5,
   });
   return { db, clock, files, agents, claude, useCases };
}

export const TASK = {
   title: "Route model calls through UMG",
   description: "Move the judge and actor calls to UMG.",
};
