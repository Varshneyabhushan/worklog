# Cancel Agent Run Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working agent can be cancelled, by a one-click button or as the confirmed first step of a reassignment, and no reassignment ever leaves a run going.

**Architecture:** The task entity refuses an assignee change while a run is going
(`TaskRunGoingError`, 409). A new `cancelRun` use case aborts the run through an `AbortSignal`
the engine honours. It waits until `runAgent` has closed the run with the new outcome
`cancelled`, and is exposed over REST and the main MCP server. The board catches
`TASK_RUN_GOING`, asks in a dialog, and on confirm cancels and then retries the change.

**Tech Stack:** TypeScript, Node child_process, Express, MCP SDK, vitest, React + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-11-10-cancel-agent-run-design.md`

## Global Constraints

- Layering per `server/tests/architecture.test.ts`; shared types go in `entities`.
- The rule: **while a run is going (`task.activeRun`), the assignee cannot change.** Error `TaskRunGoingError` → code `TASK_RUN_GOING`, 409. Message: `<agent> is still working on <id>; cancel its run first`.
- `cancel_run` is on the main `/mcp` server only, never on `/mcp/read`.
- Cancelled comment body, before the footer: `Run cancelled after <n> tool calls.` (`1 tool call`), or `Run cancelled.` when the count is unknown.
- A cancelled run: outcome `cancelled`, the task is assigned back to the user, its status is unchanged, and it doesn't go to review.
- If the engine had already answered when the cancel arrived, the answer stands (outcome `answered`).
- Cancel is one click; reassigning shows the confirm dialog: `<agent> is still running. Do you want to cancel it and reassign this to <target>?`
- Project rule: commit after an explanation, the git prompt being approval; messages short, imperative, lowercase. User rule: no docstrings on new names by default, one-sentence comments only.

## Review Focus

- Cancelling a task whose run already answered: `cancelRun` resolves (doesn't hang or throw) and the task is in review with the answer (Task 5 test).
- Two cancels at once on the same run: both resolve; the run closes once (Task 5 test).
- A refused mention never posts the comment (Task 2 test).
- Cancelling a task with no run: `TaskRunConflictError` 409, not a hang (Task 5 test).
- A killed CLI that ignores SIGTERM is SIGKILLed and the run still closes (Task 3 test).

---

### Task 1: The entity's rule and the `cancelled` outcome

**Files:**
- Modify: `server/src/entities/task/events.ts` (`RUN_OUTCOMES` gains `"cancelled"`; `RunFinish` gains `cancelledBy?: Actor | null`)
- Modify: `server/src/entities/task/errors.ts` (`export class TaskRunGoingError extends ConflictError {}`)
- Modify: `server/src/entities/task/index.ts` (`assertNoRunGoing()`, guard in `change` and `undo` for `assignee`)
- Test: `server/tests/entities/task.test.ts`

**Interfaces:**
- Produces: `Task.assertNoRunGoing(): void` (throws `TaskRunGoingError` with the message from Global Constraints, using `activeRun.by.name`); `RunOutcome` includes `"cancelled"`; `RunFinish.cancelledBy?: Actor | null`.

- [ ] **Step 1: Write the failing tests:** `refuses an assignee change while a run is going` (startRun, then `change("assignee", SELF, …)` throws `TaskRunGoingError` with message `fde-investigator is still working on W-1; cancel its run first`); `changes other fields while a run is going` (`change("priority", "high")` works); `refuses undoing an assignee change while a run is going`; `allows an assignee change once the run finished` (finishRun with outcome `cancelled`, `cancelledBy: SELF`, then change works and the history validates).
- [ ] **Step 2: Run** `cd server && npx vitest run tests/entities/task.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm test` passes (the existing runs tests close the run before handing back).
- [ ] **Step 5: Commit** `refuse reassigning a task while its agent works`.

### Task 2: Mentions and replies check before posting

**Files:**
- Modify: `server/src/useCases/addUpdate/index.ts`, `server/src/useCases/decideReview/index.ts`
- Test: `server/tests/useCases/runs.test.ts`

**Interfaces:**
- Consumes: `Task.assertNoRunGoing()` (Task 1).

The same-agent mention keeps its `AgentMentionConflictError`. A mention of a different agent calls `task.assertNoRunGoing()` before anything is posted, and so does a `reply` decision.

- [ ] **Step 1: Write the failing tests** (hold the run open with `claude.midRun` as the live-progress tests do):
  - `refuses reassigning a working task`: `editTask.execute({ id, assignee: SELF })` mid-run rejects with `TaskRunGoingError`.
  - `refuses a mention of another agent mid-run, posting nothing`: add a second agent to `FakeAgents`; `addUpdate` with `@other look` rejects with `TaskRunGoingError` and `updates.listByTask(id)` has no such update.
  - `refuses a reply while a mentioned agent works`: finish one run so the task is in review, mention the agent so it works again, then `decideReview` `reply` mid-run rejects with `TaskRunGoingError`, and no comment is posted.
- [ ] **Step 2: Run** `cd server && npx vitest run tests/useCases/runs.test.ts`. Expected: FAIL (the mention test posts the update before the entity refuses).
- [ ] **Step 3: Implement** the two pre-checks.
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm test` passes.
- [ ] **Step 5: Commit** `check for a working agent before posting a hand-over`.

### Task 3: The engine can be stopped

**Files:**
- Modify: `server/src/integrations/ClaudeCode/index.ts`, `server/src/integrations/ClaudeCode/errors.ts`, `server/src/integrations/ClaudeCode/stream.ts`
- Test: `server/tests/integrations/claudeCode.test.ts`, `server/tests/integrations/claudeStream.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // AgentRunRequest gains
  signal?: AbortSignal;
  // errors.ts
  export class AgentRunCancelledError extends AgentRunFailedError {
     constructor(readonly toolCalls: number | null, readonly sessionId: string | null, readonly durationMs: number);
  }
  // ClaudeStream gains
  get toolCalls(): number;            // top-level tool_use blocks seen, all tools
  get sessionId(): string | null;     // from the system/init line
  ```

- [ ] **Step 1: Write the failing tests:**
  - stream: `counts the top-level tool calls` (`stream-plan.jsonl` → 6; `stream-subagent.jsonl` → 1); `reads the session from the init line` (`"s-1"`).
  - engine: `stops the CLI when cancelled`: the fake prints one Bash line and then waits 60 s; abort the signal after the progress arrives; it rejects with `AgentRunCancelledError` with `toolCalls: 1`, `sessionId: "s-1"` (add an init line to the fake's output), within 2 s.
  - engine: `kills a CLI that ignores SIGTERM`: the fake traps SIGTERM (`process.on("SIGTERM", () => {})`); with the grace period shortened through a new optional setting `killGraceMs` (default 10 000), it still rejects with `AgentRunCancelledError`.
  - engine: `rejects at once when cancelled before it starts`: an already-aborted signal → `AgentRunCancelledError` with `toolCalls: null`, `sessionId: null`, and no CLI spawned (the fake would write a marker file; assert it's absent).
- [ ] **Step 2: Run** `cd server && npx vitest run tests/integrations/claudeCode.test.ts tests/integrations/claudeStream.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** On abort, kill as the timeout does. When the process closes and the signal has aborted, reject with `AgentRunCancelledError` even if a result line arrived. Once `run` has resolved, an abort changes nothing. `toolCalls` is `null` when the stream showed no tool calls.
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm test` passes.
- [ ] **Step 5: Commit** `let an agent run be stopped`.

### Task 4: Run controls beside live progress

**Files:**
- Modify: `server/src/integrations/LiveRuns/index.ts`
- Test: `server/tests/integrations/liveRuns.test.ts`

**Interfaces:**
- Produces (changed and new `LiveRuns` methods):
  ```ts
  start(taskId: string, agent: Actor, startedAt: Date): AbortSignal;   // now returns the run's signal
  cancel(taskId: string, by: Actor): Promise<void> | null;              // aborts; resolves on settle; null if not tracked
  cancelledBy(taskId: string): Actor | null;
  settle(taskId: string): void;                                         // the run is closed: resolve waiters, forget it
  ```
  `end` keeps its meaning (clears live progress only).

- [ ] **Step 1: Write the failing tests:** `cancel aborts the run's signal and records who`; `cancel resolves once the run settles` (the promise is pending until `settle`); `two cancels share one settle`; `cancel of an untracked task is null`; `settle forgets the run` (`cancelledBy` → `null`, a later `cancel` → `null`).
- [ ] **Step 2: Run** `cd server && npx vitest run tests/integrations/liveRuns.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm test` passes.
- [ ] **Step 5: Commit** `keep a stop switch beside each live run`.

### Task 5: Cancelling a run

**Files:**
- Create: `server/src/useCases/cancelRun/index.ts`, `schema.ts` (`{ id: TaskIdSchema, by: ActorRef default "self" }`, the same `by` shape `editTask`'s schema uses), `errors.ts`
- Modify: `server/src/useCases/runAgent/index.ts`, `server/src/useCases/runAgent/prompt.ts` (footer unchanged; add `cancelledText(toolCalls: number | null): string`)
- Modify: `server/src/app.ts` (`cancelRun: new CancelRunUseCase(tasks, updates, live, ctx)`)
- Modify: `server/tests/fakes/app.ts` (`FakeClaude.run` honours `request.signal`: when it aborts during `midRun`, throw `new AgentRunCancelledError(this.progress.length || null, "s-1", 1000)`)
- Test: `server/tests/useCases/runs.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3 and 4.
- Produces: `useCases.cancelRun.execute({ id, by? }): Promise<Task>`, which resolves with the task after the run is closed. With no run going, it throws `TaskRunConflictError(\`${id} has no run going\`)`. A run with no controller (started by an earlier process) is closed via `closeRun` as `cancelled`, with the text `Run cancelled.`.

In `runAgent`, a caught `AgentRunCancelledError` closes the run with `cancelledText(err.toolCalls)`, outcome `cancelled`, `cancelledBy: live.cancelledBy(id)`, and the footer from the error's session and duration. `live.settle(id)` runs in a `finally` after `closeRun`, on every path.

- [ ] **Step 1: Write the failing tests:**
  - `cancels a working run and hands the task back`: `claude.progress` has 2 actions; `midRun` waits on the signal; `cancelRun.execute({ id })` resolves; the agent's last comment starts with `Run cancelled after 2 tool calls.`; the task is assigned to `SELF`, its status unchanged, not `in_review`; the last `run_finished` has `outcome: "cancelled"` and `cancelledBy: SELF`.
  - `reassigns straight after cancelling`: after `cancelRun`, `editTask({ id, assignee: AGENT })` succeeds.
  - `says only that it was cancelled when nothing ran`: `claude.progress = []` → the comment starts with `Run cancelled.`.
  - `lets an answer that came first stand`: `claude.ignoreAbort = true` (a new `FakeClaude` flag: the fake answers even if its signal aborted, which is what an engine that has already returned looks like). In `midRun`, start `cancelRun.execute({ id })` without awaiting it. After `runAgent` resolves, the cancel resolves, the task is `in_review`, and the outcome is `answered`.
  - `two cancels close the run once`: `Promise.all([cancel, cancel])` resolves; exactly one `run_finished` event.
  - `refuses to cancel a task with no run`: rejects with `TaskRunConflictError`.
  - `cancelledText`: `null` → `Run cancelled.`, `1` → `Run cancelled after 1 tool call.`, `7` → `Run cancelled after 7 tool calls.`
- [ ] **Step 2: Run** `cd server && npx vitest run tests/useCases/runs.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm test` and `npm run typecheck` pass.
- [ ] **Step 5: Commit** `cancel an agent run`.

### Task 6: Cancel over REST and MCP

**Files:**
- Modify: `server/src/adapters/http/routes/tasks.router.ts` (`POST /api/tasks/:id/cancel-run · 200 · 404 · 409`)
- Modify: `server/src/adapters/mcp/tools.ts` (`cancel_run` on the main server's tool list; description: `Stop the agent working on a task. Returns once its run is closed; the task comes back to you. Reassigning a working task is refused until its run is cancelled.`)
- Test: `server/tests/adapters/http.test.ts`, `server/tests/adapters/mcp.test.ts`

**Interfaces:**
- Consumes: `useCases.cancelRun` (Task 5).

- [ ] **Step 1: Write the failing tests:** HTTP `cancels a running run` (200, `data.assignee` is self) and `409 TASK_RUN_CONFLICT with no run`; HTTP `PATCH` of the assignee mid-run → `409 TASK_RUN_GOING`; MCP `lists cancel_run on the main server and not on the read server` (follow `mcp.test.ts`'s tool-listing pattern).
- [ ] **Step 2: Run** `cd server && npx vitest run tests/adapters/http.test.ts tests/adapters/mcp.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Also extend `edit_task`'s description with: `Refused while an agent is working on the task; cancel_run it first.`
- [ ] **Step 4: Run** the tests. Expected: PASS; `npm test` passes.
- [ ] **Step 5: Commit** `offer cancel over rest and mcp`.

### Task 7: The board's Cancel button and dialog

**Files:**
- Create: `web/src/web/useRunGuard.tsx`, `web/src/web/ConfirmDialog.tsx`
- Modify: `web/src/web/api.ts` (`cancelRun: (id) => call<Task>("POST", \`/api/tasks/${id}/cancel-run\`)`), `web/src/web/history.ts` (`cancelled` → `stopped: cancelled by you`, or `cancelled by <name>` for another `cancelledBy`), `web/src/shared/types.ts` (`cancelledBy` on the run-finished data, if typed there)
- Modify: `web/src/web/views/LiveConsole.tsx` (a `Cancel` button in the header, right of the plan count, `className="quiet"`; one click → `act(() => api.cancelRun(task.id), "Run cancelled")`)
- Modify: `web/src/web/views/TaskPage.tsx` (the assignee save and `AddUpdate`'s `onAdd` go through the guard), `web/src/web/useTaskMoves.tsx` (`reply` goes through the guard)
- Test: `web/tests/history.test.ts`, `web/tests/runGuard.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // useRunGuard.tsx
  export function cancelQuestion(running: string, target: string | null): string;
  // target set:  "<running> is still running. Do you want to cancel it and reassign this to <target>?"
  // target null: "<running> is still running. Do you want to cancel it and post this?"
  export function useRunGuard(): {
     guard: (task: Task, target: string | null, change: () => Promise<unknown>, done?: string) => Promise<boolean>;
     dialog: JSX.Element;
  };
  ```
  `guard` runs `change`. On an `ApiError` with code `TASK_RUN_GOING`, it shows `ConfirmDialog` with `cancelQuestion(task.activeRun!.by.name, target)` and the buttons **Cancel and reassign** (or **Cancel and post** when `target` is null) and **Keep it running**. On confirm it runs `api.cancelRun` and then `change` again. It resolves `true` only when the change went through. Every other error goes to the notice, as `useAction` reports it. The assignee target label is `you` for self and the agent's name otherwise; mentions and replies pass `null`.

- [ ] **Step 1: Write the failing tests:** `cancelQuestion("fde-ticket-triage", "discussion-to-document")` and `cancelQuestion("fde-ticket-triage", null)` equal the two strings above; history: a `run_finished` with `outcome: "cancelled"`, `cancelledBy: self` reads `stopped: cancelled by you`.
- [ ] **Step 2: Run** `cd web && npx vitest run tests/runGuard.test.ts tests/history.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** When the dialog is kept, the assignee `<select>` shows the running agent again: it is controlled by `task.assignee`, which never changed.
- [ ] **Step 4: Run** `cd web && npm run typecheck && npm test && npm run build`. Expected: all pass.
- [ ] **Step 5: Check in the browser** (both themes) against the restarted service from Task 8: Cancel stops a run, and its comment and history line appear. Reassigning mid-run shows the dialog; Keep leaves the run going; Cancel and reassign starts the new agent.
- [ ] **Step 6: Commit** `cancel from the board, and ask before reassigning a working task`.

### Task 8: Docs and the real thing

**Files:**
- Modify: `docs/requirements.md` §3.6; `docs/DECISIONS.md` (new **D20 — Reassigning a working task asks to cancel it first**. Rejected: cancelling silently on reassign, queueing the next agent, a combined cancel-and-reassign endpoint.)

- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Build and restart** once no run is going: `cd server && npm run build && cd ../web && npm run build && systemctl --user restart worklog`. Expected: both `✅` lines in `journalctl --user -u worklog -n 5`.
- [ ] **Step 3: Real check** (ask the user first: it costs runs): assign W-1005 to `fde-ticket-triage`, click Cancel within a few seconds, and confirm the `Run cancelled…` comment, that the task is back with the user, and the history line. Then assign it again and reassign it mid-run to `discussion-to-document`; confirm the dialog and that only the second agent answers.
- [ ] **Step 4: Ask the user** before adding `cancel_run` to the worklog skill's tool table at `~/.claude/skills/worklog/SKILL.md`, which is outside this repo.
- [ ] **Step 5: Commit** `record cancelling runs in the docs`.
