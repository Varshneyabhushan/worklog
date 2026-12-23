import type { Logger } from "pino";
import type { AgentCatalog } from "./integrations/AgentFolders";
import ChangeFeed from "./integrations/ChangeFeed";
import type { AgentEngine } from "./integrations/ClaudeCode";
import type { Clock } from "./integrations/Clock";
import type { FileWriter } from "./integrations/FileSystem";
import LiveRuns from "./integrations/LiveRuns";
import SqliteBackupSource from "./persistence/sqlite/backup";
import SqliteBriefRepository from "./persistence/sqlite/briefs";
import type { Db } from "./persistence/sqlite/database";
import SqliteDayRepository from "./persistence/sqlite/days";
import SqliteMeetingRepository from "./persistence/sqlite/meetings";
import SqliteSearchIndex from "./persistence/sqlite/search";
import SqliteTaskRepository from "./persistence/sqlite/tasks";
import SqliteUpdateRepository from "./persistence/sqlite/updates";
import { BackupService } from "./services/backup";
import { BriefService } from "./services/brief";
import { DayService } from "./services/day";
import { MeetingService } from "./services/meeting";
import { SearchService } from "./services/search";
import { TaskService } from "./services/task";
import { UpdateService } from "./services/update";
import AbandonRunsUseCase from "./useCases/abandonRuns";
import CancelRunUseCase from "./useCases/cancelRun";
import CheckBriefItemUseCase from "./useCases/checkBriefItem";
import AddDayNoteUseCase from "./useCases/addDayNote";
import AddMeetingUseCase from "./useCases/addMeeting";
import AddUpdateUseCase from "./useCases/addUpdate";
import CreateTaskUseCase from "./useCases/createTask";
import DecideReviewUseCase from "./useCases/decideReview";
import DeleteDayNoteUseCase from "./useCases/deleteDayNote";
import DeleteMeetingUseCase from "./useCases/deleteMeeting";
import DeleteUpdateUseCase from "./useCases/deleteUpdate";
import EditMeetingUseCase from "./useCases/editMeeting";
import EditTaskUseCase from "./useCases/editTask";
import EditUpdateUseCase from "./useCases/editUpdate";
import GetBriefUseCase from "./useCases/getBrief";
import ExportBackupUseCase from "./useCases/exportBackup";
import GetDayUseCase from "./useCases/getDay";
import GetLiveRunUseCase from "./useCases/getLiveRun";
import GetTaskUseCase from "./useCases/getTask";
import GetTodayUseCase from "./useCases/getToday";
import ListAgentsUseCase from "./useCases/listAgents";
import ListBriefsUseCase from "./useCases/listBriefs";
import ListDaysUseCase from "./useCases/listDays";
import ListMeetingsUseCase from "./useCases/listMeetings";
import ListPendingRunsUseCase from "./useCases/listPendingRuns";
import ListTasksUseCase from "./useCases/listTasks";
import LogWorkUseCase from "./useCases/logWork";
import MoveTaskUseCase from "./useCases/moveTask";
import MoveUpdateUseCase from "./useCases/moveUpdate";
import PurgeTaskUseCase from "./useCases/purgeTask";
import ReopenTaskUseCase from "./useCases/reopenTask";
import RunAgentUseCase from "./useCases/runAgent";
import SaveBriefUseCase from "./useCases/saveBrief";
import SearchUseCase from "./useCases/search";
import type { UseCaseContext } from "./useCases/shared/context";
import SignOffDayUseCase from "./useCases/signOffDay";
import UndoTaskChangeUseCase from "./useCases/undoTaskChange";
import UpsertTaskFromSourceUseCase from "./useCases/upsertTaskFromSource";
import WatchChangesUseCase from "./useCases/watchChanges";
import WriteTodaySnapshotUseCase from "./useCases/writeTodaySnapshot";

export interface AppSettings {
   db: Db;
   clock: Clock;
   files: FileWriter;
   agents: AgentCatalog;
   claude: AgentEngine;
   logger: Logger;
   timeZone: string;
   reportRoot: string;
   snapshotPath: string;
   backupPath: string;
   runSteps: number;
}

/** Builds the use-case graph once; the server and the tests share this wiring. */
export function createUseCases(settings: AppSettings) {
   const { db, clock, files, agents, claude, logger, timeZone } = settings;

   const tasks = new TaskService(new SqliteTaskRepository(db));
   const updates = new UpdateService(new SqliteUpdateRepository(db));
   const days = new DayService(new SqliteDayRepository(db));
   const meetings = new MeetingService(new SqliteMeetingRepository(db));
   const search = new SearchService(new SqliteSearchIndex(db));
   const backup = new BackupService(new SqliteBackupSource(db));
   const briefs = new BriefService(new SqliteBriefRepository(db));

   const changes = new ChangeFeed((err) => logger.error({ err }, "change listener failed"));
   const ctx: UseCaseContext = { clock, timeZone, changes };
   const live = new LiveRuns(settings.runSteps, (id) => changes.publish({ kind: "run", id }));
   const activity = { tasks, updates, days };
   const today = { ...activity, meetings };

   return {
      createTask: new CreateTaskUseCase(tasks, agents, ctx),
      logWork: new LogWorkUseCase(tasks, updates, ctx),
      getTask: new GetTaskUseCase(tasks, updates),
      listTasks: new ListTasksUseCase(tasks, ctx),
      editTask: new EditTaskUseCase(tasks, agents, ctx),
      listAgents: new ListAgentsUseCase(agents),
      moveTask: new MoveTaskUseCase(tasks, ctx),
      decideReview: new DecideReviewUseCase(tasks, updates, ctx),
      reopenTask: new ReopenTaskUseCase(tasks, updates, ctx),
      upsertTaskFromSource: new UpsertTaskFromSourceUseCase(tasks, ctx),
      undoTaskChange: new UndoTaskChangeUseCase(tasks, ctx),
      purgeTask: new PurgeTaskUseCase(tasks, ctx),
      runAgent: new RunAgentUseCase(tasks, updates, claude, live, ctx),
      getLiveRun: new GetLiveRunUseCase(tasks, live),
      cancelRun: new CancelRunUseCase(tasks, updates, live, ctx),
      listPendingRuns: new ListPendingRunsUseCase(tasks),
      abandonRuns: new AbandonRunsUseCase(tasks, updates, ctx),
      addUpdate: new AddUpdateUseCase(tasks, updates, agents, ctx),
      editUpdate: new EditUpdateUseCase(tasks, updates, ctx),
      moveUpdate: new MoveUpdateUseCase(tasks, updates, ctx),
      deleteUpdate: new DeleteUpdateUseCase(tasks, updates, ctx),
      addDayNote: new AddDayNoteUseCase(days, ctx),
      deleteDayNote: new DeleteDayNoteUseCase(days, ctx),
      getDay: new GetDayUseCase(activity, ctx),
      listDays: new ListDaysUseCase(days),
      signOffDay: new SignOffDayUseCase(activity, files, settings.reportRoot, ctx),
      addMeeting: new AddMeetingUseCase(meetings, ctx),
      editMeeting: new EditMeetingUseCase(meetings, ctx),
      deleteMeeting: new DeleteMeetingUseCase(meetings, ctx),
      listMeetings: new ListMeetingsUseCase(meetings, ctx),
      getToday: new GetTodayUseCase(today, ctx),
      saveBrief: new SaveBriefUseCase(briefs, ctx),
      getBrief: new GetBriefUseCase(briefs),
      listBriefs: new ListBriefsUseCase(briefs),
      checkBriefItem: new CheckBriefItemUseCase(briefs, ctx),
      search: new SearchUseCase(search, updates),
      exportBackup: new ExportBackupUseCase(backup, files, settings.backupPath),
      watchChanges: new WatchChangesUseCase(ctx),
      writeTodaySnapshot: new WriteTodaySnapshotUseCase(today, files, settings.snapshotPath, ctx),
   };
}

export type UseCases = ReturnType<typeof createUseCases>;
