# Cancelling an agent run — design

Agreed 10-11-2026.

## Why

On 10-11 the user assigned W-1005 to `fde-ticket-triage`, then six seconds later to
`discussion-to-document`. Nothing stopped the first run: it finished and posted, the second
agent started two seconds later and posted too, and for a while the assignee said one agent
while the live console showed the other. Reassigning a working task should mean "stop that
one", and there should be a way to stop a run without reassigning it.

## What the user gets

- **A Cancel button** on the live console while an agent works. One click cancels; there is no
  confirmation.
- **Cancelling** stops the agent at once. The run closes with the agent's comment
  **"Run cancelled"**, followed by how many tool calls it had made when that is known, and the
  usual footer (agent, time, cost when known, session). The task comes back to the user as
  after a failed run: assigned to them, status left as it was, not sent to review.
- **Reassigning while an agent works** (to another agent or to the user) opens a dialog:
  *"fde-ticket-triage is still running. Do you want to cancel it and reassign this to
  discussion-to-document?"* with **Cancel and reassign** and **Keep it running**.
  - Cancel and reassign: the run is cancelled and closed first, then the assignee changes. A
    new agent's run starts as for any assignment.
  - Keep it running: nothing changes; the assignee picker goes back to the running agent.
- **A mid-run comment that mentions a different agent** goes through the same dialog, worded
  for the mention. On confirm: cancel, then post the comment (which hands the task over).
- The old behaviour, where the second agent queues behind the first, is gone.

## The rule, everywhere the same

**While a run is going, the task's assignee cannot change.** The service refuses the change
with a new conflict error, `TaskRunGoingError` (`TASK_RUN_GOING`, 409), whose message names the
running agent and says to cancel the run first. This applies to `editTask` (assignee field),
`decideReview` replies, and `addUpdate` mentions that would hand the task to a different agent.
(A mention of the agent already working stays refused as today.)

**Cancelling is its own action**, a new use case `cancelRun`, exposed as:
- `POST /api/tasks/:id/cancel-run` for the board;
- the MCP tool `cancel_run` on the main `/mcp` server (not on `/mcp/read`, so a run's agent
  cannot cancel itself or others).

It returns once the run is closed, so a caller can reassign straight after. It is refused with
`TaskRunConflictError` (409) when the task has no run going.

The board does exactly what an MCP caller does: send the change, receive `TASK_RUN_GOING`, show
the dialog, and on confirm call cancel and then send the change again. There is no combined
"cancel and reassign" endpoint.

## How it works

- **The engine can be stopped.** `AgentRunRequest` gains an `AbortSignal`. On abort,
  `ClaudeCode` kills the CLI as the timeout does (SIGTERM, then SIGKILL after the grace period)
  and rejects with a new `AgentRunCancelledError` carrying the number of top-level tool calls
  the stream had shown (counted in `ClaudeStream`, `null` if the stream showed none or could not
  be read) and the session id if the stream's `system/init` line gave one.
- **Runs in progress are reachable.** The service keeps, in memory, the abort controller of each
  run it started, next to its live progress (the `LiveRuns` store or a sibling). `cancelRun`
  aborts it and awaits that run's closing.
- **A run started by an earlier process** (the service restarted mid-run) has no controller;
  startup already closes those as interrupted, so `cancelRun` never meets one. If it does, it
  closes the run as cancelled without a process to kill.
- **A new run outcome, `cancelled`**, beside `answered`, `failed`, `interrupted`: `closeRun`
  treats it like `failed` (no review, task back to the user). The history line reads
  "cancelled by you". The task's replay invariant is unchanged: a finish is a finish.
- **Who acted.** The comment and the run's finish are the agent's, as for every run; the
  cancel itself is the caller's (`by`, defaulting to the user, as other MCP writes take it), and
  the history shows it.

## Calls made in review (the builder's, unless the user overrides)

- **Recording who cancelled:** the `run_finished` event's data gains an optional
  `cancelledBy: Actor`, set only when the outcome is `cancelled`. It's a new field on existing
  JSON event data, not a new event kind, and older events read as before.
- **Cancel racing an answer:** if the engine has already returned when the cancel arrives, the
  answer stands. The run closes as `answered` and `cancelRun` returns the closed task. The
  caller can still reassign, because the run is closed. The abort only takes effect while the
  CLI is running. `cancelRun` awaits a per-run "closed" promise kept beside the abort
  controller, so the run is never closed twice.
- **What counts as "a run going":** `task.activeRun` only. A task assigned less than 250 ms ago
  that the runner hasn't started yet can still be reassigned freely, since there's no process
  to stop; the runner then starts the new assignee.
- **`decideReview`:** it can meet a run going. A task in review stays in review while a
  mentioned agent works (D18), so a reply during that run hits the same rule.
- **What the dialog reads:** the board takes the running agent from `task.activeRun.by` and
  the target from its own pending change. The 409 stays a plain error.
- **No process yet:** if the abort lands before the CLI has spawned or reported its session,
  the footer has no session and no tool-call count.

## Goals, non-goals, anti-goals

Goals: one rule for the board and for MCP; cancelling never leaves a stray process or a run that
looks answered; the dialog says plainly which agent will stop.

Non-goals: keeping the cancelled agent's partial answer (the session is there to resume);
cancelling from the board's cards or the Agents page; cancelling Codex runs (they do not run
yet); a "let it finish, then hand over" option.

Anti-goals: a reassignment that silently kills a run (over MCP or otherwise); a cancelled run
that moves the task to review or reads as answered; an agent able to cancel runs.

## Docs

- `docs/requirements.md` §3.6: cancelling, the reassignment rule and the dialog.
- `docs/DECISIONS.md`: a new decision, *Reassigning a working task asks to cancel it first*,
  with the rejected alternatives (silent cancel on reassign; queueing; a combined endpoint).
- The worklog skill's tool table (`~/.claude/skills/worklog/SKILL.md`) gains `cancel_run`;
  that file lives outside this repo and is changed with the user's go-ahead.

## Left to the builder

- Where the abort controllers live, as long as layering holds.
- The dialog's component: reuse `PromptDialog` or the board's existing confirm pattern.
- Exact history wording beyond "cancelled by you".
