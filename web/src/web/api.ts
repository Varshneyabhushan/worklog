import type {
   Brief,
   Agent,
   Day,
   DayView,
   LiveRun,
   SearchHit,
   Task,
   TaskDetail,
   TaskStatus,
   Today,
   Update,
} from "../shared/types";

export class ApiError extends Error {
   constructor(
      readonly code: string,
      message: string,
   ) {
      super(message);
   }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
   const res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
   });
   const json = (await res.json().catch(() => null)) as {
      data?: T;
      error?: { code: string; message: string };
   } | null;
   if (!res.ok || json === null) {
      throw new ApiError(json?.error?.code ?? "HTTP_ERROR", json?.error?.message ?? res.statusText);
   }
   return json.data as T;
}

export type TaskPatch = Partial<
   Pick<Task, "title" | "description" | "priority" | "due" | "blockedOn" | "tags" | "assignee">
>;

export const api = {
   today: () => call<Today>("GET", "/api/today"),
   agents: () => call<Agent[]>("GET", "/api/agents"),
   tasks: (statuses?: TaskStatus[]) =>
      call<Task[]>("GET", `/api/tasks${statuses ? `?statuses=${statuses.join(",")}` : ""}`),
   task: (id: string) => call<TaskDetail>("GET", `/api/tasks/${id}`),
   liveRun: (id: string) => call<LiveRun | null>("GET", `/api/tasks/${id}/run`),
   cancelRun: (id: string) => call<Task>("POST", `/api/tasks/${id}/cancel-run`),
   editTask: (id: string, patch: TaskPatch) => call<Task>("PATCH", `/api/tasks/${id}`, patch),
   move: (id: string, status: TaskStatus) =>
      call<Task>("POST", `/api/tasks/${id}/move`, { status }),
   review: (id: string, decision: "done" | "picked" | "reply", comment?: string) =>
      call<Task>("POST", `/api/tasks/${id}/review`, { decision, comment }),
   reopen: (id: string, to: "picked" | "backlog", reason: string) =>
      call<Task>("POST", `/api/tasks/${id}/reopen`, { to, reason }),
   undo: (id: string) => call<Task>("POST", `/api/tasks/${id}/undo`, {}),
   addUpdate: (id: string, body: string, kind: Update["kind"]) =>
      call("POST", `/api/tasks/${id}/updates`, { body, kind }),
   setKind: (updateId: number, kind: Update["kind"]) =>
      call("PATCH", `/api/updates/${updateId}`, { kind }),
   days: (before?: string) =>
      call<Day[]>("GET", `/api/days?limit=30${before ? `&before=${before}` : ""}`),
   day: (date: string) => call<DayView>("GET", `/api/days/${date}`),
   briefs: () => call<Brief[]>("GET", "/api/briefs"),
   brief: (date: string) => call<Brief>("GET", `/api/briefs/${date}`),
   checkBriefItem: (date: string, itemId: string, checked: boolean) =>
      call<Brief>("PUT", `/api/briefs/${date}/items/${itemId}/check`, { checked }),
   search: (query: string) =>
      call<SearchHit[]>("GET", `/api/search?q=${encodeURIComponent(query)}&limit=50`),
};
