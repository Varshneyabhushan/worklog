import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Logger } from "pino";
import type { z } from "zod";
import type { UpdateKind } from "../../entities/update";
import { AddDayNoteSchema } from "../../useCases/addDayNote/schema";
import { AddMeetingSchema } from "../../useCases/addMeeting/schema";
import { AddUpdateSchema } from "../../useCases/addUpdate/schema";
import { CancelRunSchema } from "../../useCases/cancelRun/schema";
import { CreateTaskSchema } from "../../useCases/createTask/schema";
import { DeleteDayNoteSchema } from "../../useCases/deleteDayNote/schema";
import { DeleteMeetingSchema } from "../../useCases/deleteMeeting/schema";
import { DeleteUpdateSchema } from "../../useCases/deleteUpdate/schema";
import { EditMeetingSchema } from "../../useCases/editMeeting/schema";
import { EditTaskSchema } from "../../useCases/editTask/schema";
import { EditUpdateSchema } from "../../useCases/editUpdate/schema";
import { GetBriefSchema } from "../../useCases/getBrief/schema";
import { GetDaySchema } from "../../useCases/getDay/schema";
import { GetTaskSchema } from "../../useCases/getTask/schema";
import { ListDaysSchema } from "../../useCases/listDays/schema";
import { ListMeetingsSchema } from "../../useCases/listMeetings/schema";
import { ListTasksSchema } from "../../useCases/listTasks/schema";
import { LogWorkSchema } from "../../useCases/logWork/schema";
import { MoveTaskSchema } from "../../useCases/moveTask/schema";
import { MoveUpdateSchema } from "../../useCases/moveUpdate/schema";
import { PurgeTaskSchema } from "../../useCases/purgeTask/schema";
import { ReopenTaskSchema } from "../../useCases/reopenTask/schema";
import { SaveBriefSchema } from "../../useCases/saveBrief/schema";
import { SearchSchema } from "../../useCases/search/schema";
import { SignOffDaySchema } from "../../useCases/signOffDay/schema";
import { UndoTaskChangeSchema } from "../../useCases/undoTaskChange/schema";
import { UpsertTaskFromSourceSchema } from "../../useCases/upsertTaskFromSource/schema";
import {
   ConflictError,
   InvalidInputError,
   InvariantError,
   NotFoundError,
} from "../../utils/errors";
import type { McpUseCases } from "./useCases";

interface Executable {
   execute(input?: unknown): Promise<unknown>;
}

interface ToolSpec {
   name: string;
   description: string;
   schema: z.ZodObject | null;
   useCase: Executable;
}

function withKind(useCase: Executable, kind: UpdateKind): Executable {
   return { execute: (input) => useCase.execute({ ...(input as object), kind }) };
}

/** What an agent run is given: it reads the worklog, and the runner alone writes its answer. */
const READ_TOOLS = new Set([
   "get_today",
   "list_agents",
   "list_tasks",
   "get_task",
   "get_day",
   "list_days",
   "list_meetings",
   "search",
]);

// decideReview is absent here: it is registered in app.ts, callable only from the worklog view.
function specs(useCases: McpUseCases): ToolSpec[] {
   return [
      {
         name: "get_today",
         description:
            "Today's schedule, review queue, picked and waiting tasks, progress, notes and backlog size, plus earlier days not signed off.",
         schema: null,
         useCase: useCases.getToday,
      },
      {
         name: "list_agents",
         description:
            "The agents a task can be assigned to, as the user defined them for Claude Code and Codex: type (the engine), name, description, color.",
         schema: null,
         useCase: useCases.listAgents,
      },
      {
         name: "list_tasks",
         description:
            "Tasks in plan order, filtered by statuses, tag, assignee (self, or an agent as type/name) or parent.",
         schema: ListTasksSchema,
         useCase: useCases.listTasks,
      },
      {
         name: "get_task",
         description: "One task with its history, its updates and its sub-tasks.",
         schema: GetTaskSchema,
         useCase: useCases.getTask,
      },
      {
         name: "create_task",
         description:
            "Create a task in backlog or picked. A ticket or PR link sets its source key unless one is given. id is optional: a ticket id such as FDE-561; without it the task takes its Linear ticket's id when free, else the next W- number. assignee is self (the default) or an agent from list_agents, as { type, name }.",
         schema: CreateTaskSchema,
         useCase: useCases.createTask,
      },
      {
         name: "log_work",
         description:
            "Record unplanned work: creates the task (done or picked) with its first update.",
         schema: LogWorkSchema,
         useCase: useCases.logWork,
      },
      {
         name: "edit_task",
         description:
            "Change a task's fields; only the fields given change. blockedOn sets or clears the wait. assignee is self or an agent from list_agents, as { type, name }. Refused while an agent is working on the task; cancel_run it first.",
         schema: EditTaskSchema,
         useCase: useCases.editTask,
      },
      {
         name: "cancel_run",
         description:
            "Stop the agent working on a task. Returns once its run is closed; the task comes back to you. Reassigning a working task is refused until its run is cancelled.",
         schema: CancelRunSchema,
         useCase: useCases.cancelRun,
      },
      {
         name: "move_task",
         description:
            "Change a task's status. Refused for a task in review, which only the user decides.",
         schema: MoveTaskSchema,
         useCase: useCases.moveTask,
      },
      {
         name: "reopen_task",
         description:
            "Reopen a done or dropped task into picked or backlog, with an update giving the reason.",
         schema: ReopenTaskSchema,
         useCase: useCases.reopenTask,
      },
      {
         name: "upsert_task_from_source",
         description:
            "For routines: refresh the title and links of the task with this source key, or create it, with id if given, else as create_task names it. Reports whether it is closed.",
         schema: UpsertTaskFromSourceSchema,
         useCase: useCases.upsertTaskFromSource,
      },
      {
         name: "undo_task_change",
         description: "Undo a status or field change: the given event, or the latest one.",
         schema: UndoTaskChangeSchema,
         useCase: useCases.undoTaskChange,
      },
      {
         name: "purge_task",
         description: "Delete a task with its history and updates, permanently.",
         schema: PurgeTaskSchema,
         useCase: useCases.purgeTask,
      },
      {
         name: "add_update",
         description:
            "Add a progress update to a task: work done, which goes into the day's Summary.",
         schema: AddUpdateSchema.omit({ kind: true }),
         useCase: withKind(useCases.addUpdate, "update"),
      },
      {
         name: "add_comment",
         description:
            "Comment on a worklog task, never on Linear, though a task may share its Linear ticket's id: a note kept on the task that is not work done, so it stays out of the day's Summary. A comment by self that mentions an agent (@name, or @type/name) hands the task to that agent, which then works on it.",
         schema: AddUpdateSchema.omit({ kind: true }),
         useCase: withKind(useCases.addUpdate, "comment"),
      },
      {
         name: "edit_update",
         description:
            "Replace an update's or a comment's text, or turn one into the other with kind; the task's history keeps the old values.",
         schema: EditUpdateSchema,
         useCase: useCases.editUpdate,
      },
      {
         name: "move_update",
         description: "Move an update to another task.",
         schema: MoveUpdateSchema,
         useCase: useCases.moveUpdate,
      },
      {
         name: "delete_update",
         description: "Delete an update.",
         schema: DeleteUpdateSchema,
         useCase: useCases.deleteUpdate,
      },
      {
         name: "add_day_note",
         description:
            "Add a note to a day (today when no date is given); earlier days are allowed.",
         schema: AddDayNoteSchema,
         useCase: useCases.addDayNote,
      },
      {
         name: "delete_day_note",
         description: "Delete a day note, permanently.",
         schema: DeleteDayNoteSchema,
         useCase: useCases.deleteDayNote,
      },
      {
         name: "get_day",
         description: "A day's notes, frozen Summary, tasks, done task ids and updates.",
         schema: GetDaySchema,
         useCase: useCases.getDay,
      },
      {
         name: "list_days",
         description: "Days with notes or a sign-off, newest first.",
         schema: ListDaysSchema,
         useCase: useCases.listDays,
      },
      {
         name: "sign_off_day",
         description:
            "Freeze a day's Summary from its updates and write its markdown report (today when no date is given).",
         schema: SignOffDaySchema,
         useCase: useCases.signOffDay,
      },
      {
         name: "list_meetings",
         description: "A day's meetings (today when no date is given).",
         schema: ListMeetingsSchema,
         useCase: useCases.listMeetings,
      },
      {
         name: "add_meeting",
         description:
            "Add a meeting with exact start and optional end times (ISO 8601 with offset).",
         schema: AddMeetingSchema,
         useCase: useCases.addMeeting,
      },
      {
         name: "edit_meeting",
         description: "Change a meeting's fields, including cancelled.",
         schema: EditMeetingSchema,
         useCase: useCases.editMeeting,
      },
      {
         name: "delete_meeting",
         description: "Delete a meeting.",
         schema: DeleteMeetingSchema,
         useCase: useCases.deleteMeeting,
      },
      {
         name: "search",
         description: "Full-text search over task titles and descriptions, updates and day notes.",
         schema: SearchSchema,
         useCase: useCases.search,
      },
      {
         name: "save_brief",
         description:
            "Save the morning brief the board shows at #/briefs/<date> (today when no date is given). Sections hold items, each with a level: urgent, todo, fyi or ok. urgent and todo items get a checkbox unless checkable says otherwise. Item ids are lowercase-hyphenated and unique in the brief; saving the same date again keeps the ticks of the ids it still has. Only the newest 7 briefs are kept.",
         schema: SaveBriefSchema,
         useCase: useCases.saveBrief,
      },
      {
         name: "get_brief",
         description:
            "A morning brief with the user's ticks: checks maps each ticked item id to when it was ticked. The newest brief when no date is given.",
         schema: GetBriefSchema,
         useCase: useCases.getBrief,
      },
      {
         name: "export_backup",
         description: "Write the whole database as SQL text to the backup file.",
         schema: null,
         useCase: useCases.exportBackup,
      },
   ];
}

export function registerTools(
   server: McpServer,
   useCases: McpUseCases,
   logger: Logger,
   readOnly = false,
): void {
   for (const spec of specs(useCases)) {
      if (readOnly && !READ_TOOLS.has(spec.name)) continue;
      const run = (args: unknown) => runUseCase(spec.useCase, args, spec.name, logger);
      if (spec.schema === null) {
         server.registerTool(spec.name, { description: spec.description }, () => run({}));
      } else {
         server.registerTool(
            spec.name,
            { description: spec.description, inputSchema: spec.schema },
            (args) => run(args),
         );
      }
   }
}

export async function runUseCase(
   useCase: Executable,
   args: unknown,
   tool: string,
   logger: Logger,
   present: (result: unknown) => CallToolResult = asJsonText,
): Promise<CallToolResult> {
   try {
      // the SDK passes arguments already parsed by our schema; back to JSON, so the use case parses what was sent
      return present(await useCase.execute(JSON.parse(JSON.stringify(args ?? {}))));
   } catch (err) {
      return toolError(err, tool, logger);
   }
}

function asJsonText(result: unknown): CallToolResult {
   return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
}

function toolError(err: unknown, tool: string, logger: Logger): CallToolResult {
   const known =
      err instanceof InvalidInputError ||
      err instanceof InvariantError ||
      err instanceof NotFoundError ||
      err instanceof ConflictError;
   if (!known) logger.error({ err, tool }, "tool failed");
   const text = known
      ? `${(err as Error).name}: ${(err as Error).message}`
      : "Something went wrong.";
   return { isError: true, content: [{ type: "text", text }] };
}
