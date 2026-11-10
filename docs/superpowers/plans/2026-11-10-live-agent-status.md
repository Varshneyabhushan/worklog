# Live Agent Status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While an agent run is going, the task page shows a live console (plan, last N steps, timer) above the comment box, gone when the run settles.

**Architecture:** The Claude Code engine switches to `stream-json` and turns the stream into
normalized `AgentProgress` (actions, remarks, plan). `RunAgentUseCase` feeds it into an in-memory
`LiveRuns` store that keeps the last N steps and publishes a throttled `"run"` change. The board
reads `GET /api/tasks/:id/run` and refetches only that query on a `"run"` change. Nothing is
written to the database.

**Tech Stack:** TypeScript, Node child_process, Express, vitest, React + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-11-10-live-agent-status-design.md`

## Global Constraints

- Layering is enforced by `server/tests/architecture.test.ts`: integrations never import a sibling integration; shared types go in `entities`.
- Steps are never task events, updates or Summary content; `assertValidHistory` and the replay invariant are untouched.
- `WORKLOG_RUN_STEPS`, default `5`.
- Change notifications for a run: at most one per task per `1000` ms, trailing edge.
- Step text capped at `200` characters on the server.
- Bash with no `description` shows `Running a command`, never the command text.
- Child env adds `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`; CLI flags `--output-format stream-json --verbose`.
- Stream messages with a non-null `parent_tool_use_id` are skipped entirely.
- Project rule: stage each task's changes and stop; the user reviews and approves every commit (read `~/.claude/git-commits.md`). Commit messages short, imperative, lowercase.
- User rule: comments only where the code cannot say it, one sentence each; no docstrings on new names by default.

## Review Focus

- A stream line split across two stdout chunks must still parse (Task 3 test).
- A non-JSON line on stdout (a CLI warning) is skipped, not fatal (Task 2 test).
- A progress callback that throws must not fail or hang the run (Task 3 test).
- A second turn on the same task starts with an empty step list, not the last turn's steps (Task 4 test).
- A run that fails or times out still removes its live entry before the task change is published (Task 5 test).

---

### Task 1: Live run types and the step window

**Files:**
- Create: `server/src/entities/run/index.ts`
- Test: `server/tests/entities/run.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type PlanStatus = "pending" | "in_progress" | "completed";
  export interface PlanItem { subject: string; activeForm: string | null; status: PlanStatus }
  export type AgentProgress =
     | { kind: "action"; text: string }
     | { kind: "remark"; text: string }
     | { kind: "plan"; items: PlanItem[] };
  export interface LiveStep { at: string; kind: "action" | "remark"; text: string }
  export interface LiveRun { agent: Actor; startedAt: string; plan: PlanItem[]; steps: LiveStep[] }
  export const MAX_STEP_TEXT = 200;
  export function applyProgress(run: LiveRun, progress: AgentProgress, at: Date, limit: number): LiveRun;
  ```

- [ ] **Step 1: Write the failing tests** in `server/tests/entities/run.test.ts`:
  - `keeps only the last <limit> steps`: apply 7 actions `a1..a7` with limit 5 → `steps.map(s => s.text)` equals `["a3","a4","a5","a6","a7"]`.
  - `replaces the plan wholesale`: apply a plan of 2 items, then a plan of 1 → `plan` has length 1 and `steps` is unchanged (empty).
  - `caps step text`: a 300-char remark → `text.length === 200` and it ends with `…`.
  - `stamps steps with the time given`: `steps[0].at === at.toISOString()`.
  - `does not mutate its input`: the original `run.steps` is still `[]` after applying.
- [ ] **Step 2: Run** `cd server && npx vitest run tests/entities/run.test.ts` — expected FAIL (module not found).
- [ ] **Step 3: Implement** `applyProgress` in `server/src/entities/run/index.ts`; returns a new `LiveRun`.
- [ ] **Step 4: Run** the same command — expected PASS; then `npm test` (architecture test included) passes.
- [ ] **Step 5: Stage** both files; propose commit `add the live run window`.

### Task 2: Reading Claude's stream into progress

**Files:**
- Create: `server/src/integrations/ClaudeCode/wording.ts`
- Create: `server/src/integrations/ClaudeCode/stream.ts`
- Create: `server/tests/integrations/fixtures/stream-plan.jsonl`, `stream-resume.jsonl`, `stream-subagent.jsonl`
- Test: `server/tests/integrations/claudeStream.test.ts`

**Interfaces:**
- Consumes: `AgentProgress`, `PlanItem` from `entities/run` (Task 1).
- Produces:
  ```ts
  // wording.ts
  export function describeTool(name: string, input: Record<string, unknown>): string;
  // stream.ts
  export interface ClaudeResult { result?: string; subtype?: string; is_error?: boolean; session_id?: string;
     duration_ms?: number; total_cost_usd?: number; permission_denials?: { tool_name: string }[] }
  export class ClaudeStream {
     constructor(onProgress: (progress: AgentProgress) => void);
     line(raw: string): void;          // one stdout line, without its newline
     get result(): ClaudeResult | null; // the `type: "result"` line, once seen
  }
  ```
  `ClaudeResult` replaces the `ClaudeJson` interface now private to `index.ts`.

Fixtures are hand-written JSON lines in the verified shapes below (one object per line):
- `assistant`: `{ "type":"assistant", "parent_tool_use_id": null, "message": { "content": [ {"type":"text","text":…} | {"type":"tool_use","id":"tu_1","name":…,"input":{…}} ] } }`
- tool result: `{ "type":"user", "parent_tool_use_id": null, "message": { "content": [ {"type":"tool_result","tool_use_id":"tu_1"} ] }, "tool_use_result": {…} }`
- `TaskCreate` input `{ "subject", "description", "activeForm" }` → result `{ "task": { "id": "1", "subject": … } }`
- `TaskUpdate` input `{ "taskId": "1", "status": "in_progress" | "completed" | "deleted" }`
- `TaskList` result `{ "tasks": [ { "id", "subject", "status", "blockedBy": [] } ] }`
- final: `{ "type":"result", "subtype":"success", "is_error":false, "result":"…", "session_id":"s-1", "duration_ms":1, "total_cost_usd":0.01, "permission_denials":[] }`
- also `system/init`, `system/hook_started`, `rate_limit_event` lines, which produce nothing.

`stream-plan.jsonl`: ToolSearch, two TaskCreates (`Say hello` / `Saying hello`, `Say bye` / `Saying bye`) with results, a Bash with description `Query GCP logs`, TaskUpdate 1 → in_progress, a text block, TaskUpdate 1 → completed, result.
`stream-resume.jsonl`: TaskList result with ids 1 (completed) and 2 (pending), TaskUpdate 2 → in_progress, TaskUpdate 9 → completed (unknown id), result.
`stream-subagent.jsonl`: a top-level `Task` tool_use with `description: "Search the repos"`, then three `assistant` lines with `parent_tool_use_id: "tu_task"` (a Read, a text, a TaskCreate), then result.

- [ ] **Step 1: Write the failing `describeTool` tests** (`it.each` table):
  | name | input | expected |
  |---|---|---|
  | `Bash` | `{ command: "curl -H 'Authorization: x'", description: "Query GCP logs" }` | `Query GCP logs` |
  | `Bash` | `{ command: "TOKEN=abc curl …" }` | `Running a command` |
  | `mcp__linear__get_issue` | `{ id: "FDE-452" }` | `linear · get_issue FDE-452` |
  | `mcp__claude_ai_Linear__list_comments` | `{ issueId: "FDE-450" }` | `claude_ai_Linear · list_comments FDE-450` |
  | `Read` | `{ file_path: "/a/b/SKILL.md" }` | `Reading SKILL.md` |
  | `Grep` | `{ pattern: "dtv-" }` | `Searching for dtv-` |
  | `WebFetch` | `{ url: "https://linear.app/x/y" }` | `Fetching linear.app` |
  | `WebSearch` | `{ query: "directv pilot" }` | `Searching the web for directv pilot` |
  | `Skill` | `{ skill: "fde-ticket-triage" }` | `Using skill fde-ticket-triage` |
  | `Task` | `{ description: "Search the repos" }` | `Search the repos` |
  | `Monitor` | `{}` | `Monitor` |

  For MCP tools the identifying argument is the first of `id`, `issueId`, `traceId`, `query`, `url` that is a string, cut to 40 chars; none → just `<server> · <tool>`.
- [ ] **Step 2: Write the failing `ClaudeStream` tests**, feeding each fixture line by line:
  - `stream-plan`: the progress list is exactly, in order: plan `[Say hello pending]`, plan `[… pending, … pending]`, action `Query GCP logs`, plan with item 1 `in_progress`, remark (first line of the text), plan with item 1 `completed`. No action for ToolSearch or the Task* tools. `result.session_id === "s-1"`.
  - `stream-resume`: first progress is the TaskList plan (2 items, `activeForm: null`); then item 2 `in_progress`; the update for id 9 produces nothing.
  - `stream-subagent`: exactly one progress, action `Search the repos`; no plan.
  - `skips lines that are not JSON`: `line("Warning: something")` emits nothing and does not throw.
  - `a remark is the text's first non-empty line, whitespace collapsed`: text `"\n\n  The token   expired.\nMore"` → remark `The token expired.`
  - `accepts id and task_id in TaskUpdate`: both keys update the item.
- [ ] **Step 3: Run** `cd server && npx vitest run tests/integrations/claudeStream.test.ts` — expected FAIL.
- [ ] **Step 4: Implement** `describeTool` and `ClaudeStream`. The stream keeps plan items in creation order keyed by id, remembers pending `TaskCreate` inputs by `tool_use.id` until the matching `tool_result` arrives, keeps an item's `activeForm` across a `TaskList` replace when the id is known, and emits a fresh `plan` copy on every plan change.
- [ ] **Step 5: Run** the tests — expected PASS; `npm test` passes.
- [ ] **Step 6: Stage**; propose commit `read claude's stream into run progress`.

### Task 3: The engine streams

**Files:**
- Modify: `server/src/integrations/ClaudeCode/index.ts` (`AgentRunRequest`, `run`, `args`, `toReply`)
- Test: `server/tests/integrations/claudeCode.test.ts`

**Interfaces:**
- Consumes: `ClaudeStream`, `ClaudeResult` (Task 2); `AgentProgress` (Task 1).
- Produces: `AgentRunRequest` gains `onProgress?: (progress: AgentProgress) => void`. `AgentEngine.run` is otherwise unchanged; `AgentReply` is unchanged.

- [ ] **Step 1: Update the fake CLI tests.** The existing fake scripts print one JSON object; change them to print stream lines ending with the `type: "result"` line, and update the argv assertion to expect `--output-format`, `stream-json`, `--verbose`. Add:
  - `passes the plan tools switch`: the fake prints `process.env.CLAUDE_CODE_ENABLE_TODO_TOOLS` in its result → `"1"`.
  - `reports progress as it streams`: the fake writes an assistant Bash line, waits 50 ms, then the result; `onProgress` received `{ kind: "action", text: … }` before `run` resolved.
  - `parses a line split across writes`: the fake writes the first half of the result line, waits 50 ms, writes the rest and `\n` → the reply parses.
  - `survives a progress callback that throws`: `onProgress: () => { throw new Error("x") }` → `run` still resolves with the answer.
  - `keeps the raw stream as the run's log`: one `<stamp>.jsonl` file in `runsDir/W-7` whose content equals what the fake printed.
  - `fails when the stream has no result line`: the fake prints only an assistant line and exits 1 → rejects with `AgentRunFailedError` (same message shape as today).
- [ ] **Step 2: Run** `cd server && npx vitest run tests/integrations/claudeCode.test.ts` — expected FAIL.
- [ ] **Step 3: Implement.** Split stdout on `\n` with a carry-over buffer, feed each complete line to a `ClaudeStream` whose callback calls `request.onProgress` inside a try/catch; on close, feed the remaining buffer, write the raw stdout to `<stamp>.jsonl`, and build the reply from `stream.result` via `toReply`. Add `CLAUDE_CODE_ENABLE_TODO_TOOLS: "1"` to the child env.
- [ ] **Step 4: Run** the tests — expected PASS; `npm test` and `npm run typecheck` pass.
- [ ] **Step 5: Stage**; propose commit `stream an agent run's progress`.

### Task 4: The live runs store and the `run` change

**Files:**
- Create: `server/src/integrations/LiveRuns/index.ts`
- Modify: `server/src/integrations/ChangeFeed/index.ts` (`ChangeKind` gains `"run"`)
- Modify: `server/src/adapters/workers/todaySnapshot.ts` (ignore `"run"`)
- Test: `server/tests/integrations/liveRuns.test.ts`, `server/tests/adapters/todaySnapshot.test.ts`

**Interfaces:**
- Consumes: `LiveRun`, `AgentProgress`, `applyProgress` (Task 1); `Actor` from `entities/actor`.
- Produces:
  ```ts
  export default class LiveRuns {
     constructor(limit: number, notify: (taskId: string) => void, intervalMs?: number); // default 1000
     start(taskId: string, agent: Actor, startedAt: Date): void; // replaces any entry
     apply(taskId: string, progress: AgentProgress, at: Date): void; // no-op without an entry
     end(taskId: string): void;  // drops the entry and any pending notify
     get(taskId: string): LiveRun | null;
  }
  ```

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers()`):
  - `holds the last <limit> steps`: limit 5, 8 actions → `get().steps.length === 5`.
  - `notifies once per interval, after the burst`: 3 applies within 100 ms → `notify` not called yet; advance 1000 ms → called once with the task id; one more apply, advance 1000 ms → called twice in total.
  - `start replaces the previous turn`: start, apply 2 actions, start again → `get().steps` is `[]`.
  - `end drops the entry and its pending notify`: apply, end, advance 1000 ms → `get()` is `null` and `notify` never called.
  - `ignores progress for a task it is not tracking`: apply without start → `get()` is `null`.
  - In `todaySnapshot.test.ts`: `does not rewrite today.json on a run change` — publish `{ kind: "run", id: "W-1" }`, advance past the coalesce delay → no extra write (follow the file's existing pattern for counting writes).
- [ ] **Step 2: Run** `cd server && npx vitest run tests/integrations/liveRuns.test.ts tests/adapters/todaySnapshot.test.ts` — expected FAIL.
- [ ] **Step 3: Implement** `LiveRuns` (a `Map` of entries plus a `Map` of pending timers), add `"run"` to `ChangeKind`, and return early on `change.kind === "run"` in the snapshot worker's listener.
- [ ] **Step 4: Run** the tests — expected PASS; `npm test` passes (the agent runner already filters to `"task"`; confirm no other `watchChanges` subscriber reacts to `"run"`: only `events.router.ts`, which forwards it).
- [ ] **Step 5: Stage**; propose commit `keep live runs in memory and announce their progress`.

### Task 5: Runs feed the store; reading it; config and prompt

**Files:**
- Modify: `server/src/useCases/runAgent/index.ts`, `server/src/useCases/runAgent/prompt.ts`
- Create: `server/src/useCases/getLiveRun/index.ts`, `schema.ts`, `errors.ts` (copy `getTask`'s shape)
- Modify: `server/src/app.ts` (`AppSettings.runSteps: number`; build `LiveRuns`; wire both use cases)
- Modify: `server/src/config/index.ts` (`runSteps: toNumber(process.env.WORKLOG_RUN_STEPS, 5)`), `server/src/index.ts` (pass it), `server/sample.env`
- Modify: `server/tests/fakes/app.ts` (`runSteps: 5`; `FakeClaude.progress: AgentProgress[]` sent through `request.onProgress` before replying; `FakeClaude.midRun: (() => void | Promise<void>) | null` awaited after the progress)
- Test: `server/tests/useCases/runs.test.ts`

**Interfaces:**
- Consumes: `LiveRuns` (Task 4); `AgentRunRequest.onProgress` (Task 3).
- Produces: `GetLiveRunUseCase.execute(input: unknown): Promise<LiveRun | null>`, exposed as `useCases.getLiveRun`; throws the task-not-found error for an unknown id (via `tasks.get`). `RunAgentUseCase` constructor gains `live: LiveRuns` after `claude`.

Prompt copy (verbatim):
- `runPrompt` and `replyPrompt`, appended to the "How your answer reaches the user" section: `For work with several steps, keep a task list with TaskCreate and TaskUpdate; the user watches it live on the task.`
- `replyPrompt` only, after that: `Your task list from earlier turns is still there; call TaskList before carrying on.`

- [ ] **Step 1: Write the failing tests** in `runs.test.ts`:
  - `shows a run's progress while it works`: `claude.progress = [action "Reading SKILL.md", plan [one item in_progress]]`; in `midRun`, `getLiveRun.execute({ id })` returns `{ agent: AGENT, steps: [{ kind: "action", text: "Reading SKILL.md" }], plan: [...] }` (use `toMatchObject`).
  - `clears it when the run answers` and `clears it when the run fails` (`claude.failure = new Error("boom")`): after `runAgent.execute`, `getLiveRun.execute({ id })` is `null`.
  - `announces progress as a run change`: with `vi.useFakeTimers()`, in `midRun` advance 1000 ms; the changes seen through `watchChanges` include `{ kind: "run", id }`.
  - `clears it before announcing the finished task`: subscribe through `watchChanges`; on the final `{ kind: "task", id }`, `getLiveRun` already returns `null`.
  - `returns null for a task with no run` and `404s an unknown task` (expect the same error class `getTask` throws).
  - `asks the agent to keep a plan`: first run's prompt contains the first sentence; a resumed run's prompt contains both.
- [ ] **Step 2: Run** `cd server && npx vitest run tests/useCases/runs.test.ts` — expected FAIL.
- [ ] **Step 3: Implement.** In `RunAgentUseCase.execute`: `live.start(id, agent, now)` right after `startRun`; pass `onProgress: (p) => this.live.apply(id, p, this.ctx.clock.now())`; call `live.end(id)` in a `finally` around the engine call, before `closeRun`. Add `WORKLOG_RUN_STEPS` to `sample.env` under "agent runs": `# How many of a run's latest steps the task page shows while it works. Default 5.`
- [ ] **Step 4: Run** the tests — expected PASS; `npm test` and `npm run typecheck` pass.
- [ ] **Step 5: Stage**; propose commit `show a run's live progress through a use case`.

### Task 6: `GET /api/tasks/:id/run`

**Files:**
- Modify: `server/src/adapters/http/routes/tasks.router.ts` (`TasksRouterDependencies.getLiveRun`)
- Test: `server/tests/adapters/http.test.ts`

**Interfaces:**
- Consumes: `useCases.getLiveRun` (Task 5).
- Produces: `GET /api/tasks/:id/run` → `200` with a `LiveRun` JSON or `null`; `404` for an unknown task. Doc comment in the router's existing one-line style: `/** GET /api/tasks/:id/run · 200 live run or null · 404 */`.

- [ ] **Step 1: Write the failing tests**: `200 null` for a task with no run; `404 TASK_NOT_FOUND` for `W-999`; `200` with steps while a `FakeClaude.midRun` holds the run open (follow the file's request helper).
- [ ] **Step 2: Run** `cd server && npx vitest run tests/adapters/http.test.ts` — expected FAIL.
- [ ] **Step 3: Implement** the route with `handle(logger, "GET /tasks/:id/run", 200, …)`; check `handle`/`respond` send a literal `null` body (fix there if not).
- [ ] **Step 4: Run** — expected PASS; `npm test` passes.
- [ ] **Step 5: Stage**; propose commit `serve a task's live run`.

### Task 7: The board listens for run changes

**Files:**
- Modify: `web/src/shared/types.ts` (`PlanItem`, `LiveStep`, `LiveRun`, mirroring Task 1)
- Modify: `web/src/web/api.ts` (`liveRun: (id: string) => call<LiveRun | null>("GET", \`/api/tasks/${id}/run\`)`)
- Modify: `web/src/web/live.ts`
- Modify: `web/src/web/agents.ts` (`planProgress`)
- Test: `web/tests/live.test.ts`, `web/tests/agents.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // live.ts
  export function invalidationFor(change: { kind: string; id: string | null }): readonly unknown[] | null; // a query key, or null for "everything"
  // agents.ts
  export function planProgress(plan: PlanItem[]): string | null; // "plan 2 of 4"; null for an empty plan
  ```

- [ ] **Step 1: Write the failing tests**: `invalidationFor({ kind: "run", id: "W-5" })` equals `["run", "W-5"]`; `{ kind: "task", id: "W-5" }` → `null`; `planProgress([])` → `null`; two completed of four → `"plan 2 of 4"`.
- [ ] **Step 2: Run** `cd web && npx vitest run tests/live.test.ts tests/agents.test.ts` — expected FAIL.
- [ ] **Step 3: Implement**; `useLiveChanges` parses `event.data` and invalidates `invalidationFor(...)` or everything when `null`.
- [ ] **Step 4: Run** — expected PASS; `npm test` and `npm run typecheck` pass.
- [ ] **Step 5: Stage**; propose commit `refetch only the live run on its progress`.

### Task 8: The live console

**Files:**
- Create: `web/src/web/views/LiveConsole.tsx`
- Modify: `web/src/web/views/TaskPage.tsx` (render `<LiveConsole task={task} />` between the timeline `</ol>` and `<AddUpdate …>`)
- Modify: `web/src/web/web.css`

**Interfaces:**
- Consumes: `api.liveRun`, `planProgress` (Task 7); `ActorBadge`; `age` from `shared/format`; `useNow`.
- Produces: `export function LiveConsole({ task }: { task: Task }): JSX.Element | null` — renders nothing unless `task.activeRun` is set and the query returned a run.

Look (from the approved mockup, `.superpowers/brainstorm/380893-1794320314/content/console-steps.html`, option 1):
- Panel `.live-console`: `border: 1px dashed color-mix(in srgb, var(--agent) 55%, var(--rule))`, radius 8px, background `color-mix(in srgb, var(--paper) 60%, black)`, `--agent` set from the agent's colour (agents query, like `AssigneePicker`), falling back to `var(--review)`.
- Header row: pulsing dot (7px, agent colour, the existing `pulse` keyframes), `ActorBadge`, `working · {age(activeRun.at, now)}` muted, and `planProgress` right-aligned in faint 12px tabular figures. `useNow(1000)`.
- Plan (only when non-empty): `✓` struck-through faint for completed, `●` bold ink with `activeForm ?? subject` for in progress, `○` soft for pending.
- Steps (only when non-empty), no label: a 1px `--rule` top border; monospace 12px; each line `›` in agent colour, single line with ellipsis; opacities `.3 .45 .6 .8` for the 1st–4th of the last five via `:nth-last-child`, the last full ink with a blinking `▍` after it; remarks italic in curly quotes.

- [ ] **Step 1: Implement** the component and CSS.
- [ ] **Step 2: Run** `cd web && npm run typecheck && npm test && npm run build` — expected all pass.
- [ ] **Step 3: Check in the browser** (dark theme, `data-theme="dark"`): with the rebuilt service from Task 9 running, or by stubbing `api.liveRun` in a dev build, the console matches the mockup; it disappears when the run's comment lands; it never shows when no run is going.
- [ ] **Step 4: Stage**; propose commit `show the live console while an agent works`.

### Task 9: Docs, and the real thing

**Files:**
- Modify: `docs/requirements.md` §3.6 (one bullet), `docs/DECISIONS.md` (new **D19 — Run progress is live only**: steps stay out of task events and the Summary, live in memory, and vanish when the run settles; the CLI's own task store is not read because it is undocumented)
- Modify: `AGENTS.md` (Repo-specific notes: one line for `integrations/LiveRuns`)

- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Build and restart** — `cd server && npm run build && cd ../web && npm run build && systemctl --user restart worklog`; expected the boot log shows `✅ database …` and `✅ listening on …` (`journalctl --user -u worklog -n 5`).
- [ ] **Step 3: Real run** (ask the user first: it costs a run): mention `@fde-ticket-triage` on W-1005 with a short question. Expected: the console appears within a second or two, shows a plan if the agent keeps one and at most 5 steps, the timer ticks, and it disappears when the comment lands; the run's folder has a `.jsonl` log; the task's history gained only the usual run events.
- [ ] **Step 4: Stage**; propose commit `record the live console in the docs`.
