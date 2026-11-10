# Live agent status — design

Agreed 10-11-2026.

## Why

An agent run is a black box until its comment lands. On 10-11 a triage run on W-1005 started
at 13:32 and posted at 13:56; the only sign of life for 24 minutes was a "working" pill on the
board, and the task page showed nothing at all. The user wants to see, while it works, what the
agent is up to: its plan, its recent actions, and what it says between them.

## What the user sees

While a task has a run going, the task page shows a **live console** at the end of the
"History and updates" timeline, directly above the comment box. When the run settles (answered,
failed, timed out, interrupted) the console disappears and the agent's comment is there instead.

The console, in the style the user picked (mockup "A · live console", variant "fading tail"):

- **A panel, not a message.** Dashed border tinted with the agent's colour, a background darker
  than the page, no timestamp column. It must never be mistaken for a comment or an update.
- **Header:** a pulsing dot in the agent's colour, the agent's chip, `working · 3m 12s` (ticks
  every second, from the run's start), and on the right, in faint text, `plan 2 of 4` (done
  items of all items) when the agent keeps a plan.
- **Plan**, when there is one: one line per item. Done items are struck through and faint
  (`✓`), the current item is bold and uses the agent's in-progress wording (`●`, "Comparing the
  two traces"), items still to do are soft (`○`).
- **The last N steps**, with no label. A thin rule separates them from the plan. Monospace, each
  line prefixed `›` in the agent's colour, one line each with an ellipsis. Older lines fade
  toward the top (opacity steps from about 0.3 up to full); the newest is full ink with a
  blinking cursor `▍` after it. When a new step arrives, the oldest drops off: the console never
  grows past N lines.
- **N is configuration:** `WORKLOG_RUN_STEPS`, default 5, documented in `server/sample.env`.

A step is one of two things, interleaved in the order they happened:

- **An action**: a tool call in plain words.
- **A remark**: the agent's own text between tool calls, first line only, shown in italics in
  quotes, e.g. *"The FDE token has expired, trying Langfuse instead"*.

## Goals, non-goals, anti-goals

Goals: see the plan and the latest few actions and remarks live; nothing to click; gone when the
run settles.

Non-goals (not now):
- Streaming the final answer word by word.
- A step history after the run. The raw stream is kept in the run's log file for digging.
- Live status on board cards, the Agents page, `/today` or the MCP view (`show_today`).
- Codex or any other engine. When an engine reports no plan, the plan part is left out; when it
  reports no steps either, only the header shows.

Anti-goals (would make it a failure even if it works):
- Steps stored as task events or updates, appearing in the timeline afterwards or in a Summary.
  Task history stays exactly as it is today (the replay invariant is untouched).
- A console that keeps growing.
- The whole board refetching on every step.
- A secret in a Bash command shown on screen (see action wording).

## How it works

### 1. The engine streams (`integrations/ClaudeCode`)

- Spawn with `--output-format stream-json --verbose` instead of `--output-format json`, and with
  `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` in the child's environment. Verified on CLI 2.1.319: without
  the variable, current models (Opus/Sonnet 5.5) get no task-list tools in `-p` mode; with it,
  `TaskCreate`, `TaskUpdate` and friends are offered (as deferred tools the model loads itself).
- stdout is JSON lines. Read it line by line as it arrives. The `type: "result"` line carries
  the same fields the runner reads today (`result`, `subtype`, `is_error`, `session_id`,
  `duration_ms`, `total_cost_usd`, `permission_denials`), so `AgentReply` is built from that line
  exactly as now. No result line → the same failure path as today's unparsable output.
- The log file becomes `<stamp>.jsonl` (the raw stream) instead of `<stamp>.json`; `.err` as now.
- `AgentRunRequest` gains an optional progress callback. The engine calls it with normalized
  progress so nothing above the integration knows Claude's stream shape:
  - `{ kind: "action", text }` for each `tool_use` block in an `assistant` message, except the
    plan tools and `ToolSearch`, which are bookkeeping;
  - `{ kind: "remark", text }` for each `text` block in an `assistant` message;
  - `{ kind: "plan", items: [{ subject, activeForm, status }] }` whenever the plan changes.
- **Plan reconstruction** (verified shapes): `TaskCreate` input is
  `{ subject, description, activeForm }`; its id arrives in the following `user` message's
  `tool_use_result.task.id`. `TaskUpdate` input is `{ taskId, status }` with status
  `in_progress | completed | deleted` (the docs warn the key may be `id` or `task_id`; accept
  all three). New items start `pending`; `deleted` removes the item. Keep creation order.
- **A resumed run keeps its earlier plan.** Verified: the CLI's task list survives `--resume`
  (a resumed turn's `TaskList` returned the first turn's items and statuses, and `TaskUpdate`
  on them worked). So a `TaskList` result (`tool_use_result.tasks: [{ id, subject, status }]`)
  replaces the reconstructed plan wholesale, and `replyPrompt` asks the agent to call `TaskList`
  before carrying on. A `TaskUpdate` for an id the parser has not seen is ignored. *(Builder's
  call: the CLI's own store, `~/.claude/tasks/<session>/<id>.json`, is undocumented, so it is
  not read.)*
- **Only the top-level agent counts.** Stream messages with a non-null `parent_tool_use_id`
  (a subagent's own work) are skipped for steps and plan alike; the subagent shows as its one
  `Task`/`Agent` action line. *(Builder's call.)*

### 2. Action wording

A pure, unit-tested function from `(tool name, input)` to one line:

| Tool | Line |
|---|---|
| `Bash` | its `description`; without one, `Running a command` (never the command text) |
| `mcp__<server>__<tool>` | `<server> · <tool>`, plus a short identifying argument when one is obvious (an issue id, a trace id), at most ~40 chars |
| `Read` | `Reading <basename>` |
| `Grep` / `Glob` | `Searching for <pattern>` |
| `WebFetch` | `Fetching <host>` |
| `WebSearch` | `Searching the web for <query>` |
| `Skill` | `Using skill <name>` |
| `Task` / `Agent` | its `description` |
| anything else | the tool's name |

Remarks are the first non-empty line of the text, whitespace collapsed. Lines are capped at 200
characters on the server; the page truncates further with an ellipsis.

### 3. Live state lives in memory (new `LiveRuns` store)

- An in-memory store keyed by task id: `{ agent, startedAt, plan, steps }`, where `steps` keeps
  only the last `WORKLOG_RUN_STEPS` entries (`{ at, kind, text }`).
- `RunAgentUseCase` creates the entry when it starts the run, feeds it from the progress
  callback, and removes it when the run closes, on every path (answered, failed, timed out).
  A service restart loses it, which is fine: interrupted runs are already closed at startup.
- Nothing is written to the database. Task events, updates and the Summary are unchanged.

### 4. Delivery

- A new change kind `"run"` on the `ChangeFeed`, `{ kind: "run", id: <task id> }`, published
  after progress, at most about once a second per task (trailing edge, so the last step of a
  burst is never lost).
- Every existing listener must ignore `"run"`: the agent runner already filters to `"task"`;
  the today-snapshot worker rewrites `today.json` on any change and must skip it; check the MCP
  adapter and anything else subscribed.
- `GET /api/tasks/:id/run` returns the live state, or `null` when no run is going, through a new
  read-only use case. A page opened mid-run gets the current console straight away.
- `/events` forwards the `"run"` change as it does the others.

### 5. The page

- `useLiveChanges` reads the change it receives: a `"run"` change invalidates only
  `["run", id]`; every other kind invalidates everything, as today. The run's end is a `"task"`
  change, so the console's query refetches, gets `null`, and the console disappears together
  with the comment appearing.
- `TaskPage` shows the console only while `task.activeRun` is set, querying `["run", id]`.
- The header timer ticks from `activeRun.at` (the run's start event), not from the store.

### 6. The agent keeps a plan

Add one sentence to the run prompt (both `runPrompt` and `replyPrompt`, Claude only), e.g.
"For work with several steps, keep a task list with TaskCreate and TaskUpdate; the user watches
it live on the task." `replyPrompt` adds: "Your task list from earlier turns is still there;
call TaskList before carrying on." The model still decides; with no plan, the console shows
steps only.

## Docs and config

- `docs/requirements.md` §3.6: a bullet for the live console.
- `docs/DECISIONS.md`: a new decision, *Run progress is live only*. Steps are not history: they
  stay out of task events and the Summary, and vanish when the run settles.
- `server/sample.env`: `WORKLOG_RUN_STEPS` under "agent runs".

## Tests

- The stream parser and plan reconstruction against recorded stream lines (fixtures captured
  from real runs: one with `TaskCreate`/`TaskUpdate` and their results, a resumed one opening
  with `TaskList`, and one with a subagent's nested messages).
- The action-wording function, including the Bash fallback that never shows the command.
- `RunAgentUseCase` with `FakeClaude` emitting progress: the store holds at most N steps, a
  `"run"` change is published, and the entry is gone after both an answered and a failed run.
- The today-snapshot worker does not rewrite on a `"run"` change.
- Web: whatever pure helpers the console needs (plan count, step fading) in `web/tests`.

## Left to the builder

- Names of the store, use case, route handler and component.
- The exact fade values, cursor and pulse timing, within the mockup's look.
- How the progress callback is threaded through `AgentEngine` (optional parameter or a field on
  the request).
- What "a short identifying argument" means per MCP tool; keep it conservative.
