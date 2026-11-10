import type { AgentProgress, PlanItem, PlanStatus } from "../../entities/run";
import { describeTool } from "./wording";

export interface ClaudeResult {
   result?: string;
   subtype?: string;
   is_error?: boolean;
   session_id?: string;
   duration_ms?: number;
   total_cost_usd?: number;
   permission_denials?: { tool_name: string }[];
}

type Json = Record<string, unknown>;

const BOOKKEEPING = new Set(["TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "ToolSearch"]);
const STATUSES: PlanStatus[] = ["pending", "in_progress", "completed"];

const isJson = (value: unknown): value is Json =>
   typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const status = (value: unknown): PlanStatus | null =>
   STATUSES.find((known) => known === value) ?? null;

const firstLine = (text: string): string | null =>
   text
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .find((line) => line !== "") ?? null;

/** Reads `claude -p --output-format stream-json` line by line into the run's progress. */
export class ClaudeStream {
   private final: ClaudeResult | null = null;
   private calls = 0;
   private session: string | null = null;
   private items = new Map<string, PlanItem>();
   private readonly creating = new Map<string, Omit<PlanItem, "status">>();
   private readonly listing = new Set<string>();

   constructor(private readonly onProgress: (progress: AgentProgress) => void) {}

   get result(): ClaudeResult | null {
      return this.final;
   }

   get toolCalls(): number {
      return this.calls;
   }

   get sessionId(): string | null {
      return this.session;
   }

   line(raw: string): void {
      let message: unknown;
      try {
         message = JSON.parse(raw);
      } catch {
         return;
      }
      if (!isJson(message) || message.parent_tool_use_id) return;
      const content = isJson(message.message) ? message.message.content : null;
      const blocks = Array.isArray(content) ? content.filter(isJson) : [];

      if (message.type === "system" && message.subtype === "init") {
         this.session = str(message.session_id);
      } else if (message.type === "assistant") blocks.forEach((block) => this.said(block));
      else if (message.type === "user") {
         for (const block of blocks) {
            const id = str(block.tool_use_id);
            if (block.type === "tool_result" && id) this.answered(id, message.tool_use_result);
         }
      } else if (message.type === "result") this.final = message as ClaudeResult;
   }

   private said(block: Json): void {
      if (block.type === "text") {
         const remark = firstLine(str(block.text) ?? "");
         if (remark) this.onProgress({ kind: "remark", text: remark });
         return;
      }
      if (block.type !== "tool_use") return;
      this.calls += 1;
      const name = str(block.name) ?? "";
      const input = isJson(block.input) ? block.input : {};
      const id = str(block.id) ?? "";

      if (name === "TaskCreate") {
         this.creating.set(id, {
            subject: str(input.subject) ?? "",
            activeForm: str(input.activeForm),
         });
      } else if (name === "TaskUpdate") {
         this.updated(input);
      } else if (name === "TaskList") {
         this.listing.add(id);
      } else if (!BOOKKEEPING.has(name)) {
         this.onProgress({ kind: "action", text: describeTool(name, input) });
      }
   }

   private updated(input: Json): void {
      const key = str(input.taskId) ?? str(input.id) ?? str(input.task_id);
      const item = key === null ? undefined : this.items.get(key);
      if (key === null || !item) return;
      if (input.status === "deleted") {
         this.items.delete(key);
      } else {
         this.items.set(key, {
            subject: str(input.subject) ?? item.subject,
            activeForm: str(input.activeForm) ?? item.activeForm,
            status: status(input.status) ?? item.status,
         });
      }
      this.planChanged();
   }

   private answered(toolUseId: string, result: unknown): void {
      const created = this.creating.get(toolUseId);
      if (created) {
         this.creating.delete(toolUseId);
         const task = isJson(result) && isJson(result.task) ? result.task : null;
         const id = task ? str(task.id) : null;
         if (id === null) return;
         this.items.set(id, { ...created, status: "pending" });
         this.planChanged();
      } else if (this.listing.delete(toolUseId)) {
         const tasks = isJson(result) && Array.isArray(result.tasks) ? result.tasks : [];
         const listed = new Map<string, PlanItem>();
         for (const task of tasks.filter(isJson)) {
            const id = str(task.id);
            const known = status(task.status);
            if (id === null || known === null) continue;
            const activeForm = this.items.get(id)?.activeForm ?? null;
            listed.set(id, {
               subject: str(task.subject) ?? "",
               activeForm,
               status: known,
            });
         }
         this.items = listed;
         this.planChanged();
      }
   }

   private planChanged(): void {
      this.onProgress({
         kind: "plan",
         items: [...this.items.values()].map((item) => ({ ...item })),
      });
   }
}
