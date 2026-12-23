# Decision log

Why each significant choice was made. Dated YYYY-MM-DD.

---

## D1 — Node.js and TypeScript for the backend

**Choice:** TypeScript on Node 22, Express 5, zod, pino, vitest, over Python and FastAPI.

**Why:** the user's choice; it is also the reference stack of the use-case-architecture skill, and
the MCP Apps SDK is TypeScript-first.

**Rejected:** Next.js — the MCP App still needs a single-file Vite build, and Next's bundling works
against one composition root and a long-running process (MCP endpoint, SSE, snapshot worker).

**Update 2026-11-03:** TypeScript stays on 5.9 rather than the native 7.0 compiler until the rest of
the toolchain (ts-node, vitest) supports it.

---

## D2 — SQLite via better-sqlite3, on the WSL disk, with a nightly SQL dump

**Choice:** one SQLite file at `~/.local/share/worklog/worklog.db`, opened only by this service;
`export_backup` writes the whole database as SQL text into the notes repo, which the night routine
commits.

**Why:** a single local writer needs no server; FTS5 gives full-text search; the text dump diffs
in git where the binary file would not. `node:sqlite` is still experimental on Node 22.

**When this would change:** if anything other than this process needs to write the data.

---

## D3 — A task owns its events; times are read from them

**Choice:** `Task` holds current state plus its event history. `createdAt`, `pickedAt`, `doneAt`
and `waitingSince` are getters over the events; `moveTo`, `change`, `record` and `undo` are the
only ways to change a task, each appending the event that explains it.

**Why:** stored times drift from the history; making the class the only way to change a task turns
"every change is an event" from a convention into a guarantee. Loading every event with its task is
negligible at a single user's scale.

**Rejected:** separate `Task` and `TaskEvent` objects with a read model — any code path could
change a task without writing the event.

---

## D4 — Error families instead of per-use-case error re-exports

**Choice:** four base classes in `utils/errors.ts` (`InvalidInputError`, `InvariantError`,
`NotFoundError`, `ConflictError`). Every layer's errors extend one; adapters map families to
statuses with one `instanceof` chain, and the class name gives the code.

**Why:** the skill's per-use-case `errors.ts` re-exports and per-endpoint mapping would mean ~29
re-export files and the same mapping repeated across ~30 routes and ~26 MCP tools, for no
difference in behaviour here.

**When this would change:** if another service consumes this API and needs a documented,
per-endpoint error contract.

---

## D5 — Tests run on SQLite `:memory:` rather than hand-written in-memory repositories

**Choice:** persistence, service and use-case tests use the real SQLite repositories over an
in-memory database.

**Why:** an in-memory fake would have to reimplement FTS5 search, JSON tag filters and the
done-in-range query; `:memory:` tests the real SQL at the same speed.

---

## D6 — The use-case graph is built in `src/app.ts`

**Choice:** `src/app.ts` wires repositories, services and use cases; `src/index.ts` handles
config, the database file, the HTTP server, the worker and shutdown.

**Why:** the tests build exactly the production graph instead of a hand-kept copy.

---

## D7 — Stateless MCP over streamable HTTP on the same Express app

**Choice:** `/mcp` creates a fresh MCP server and transport per request; the app is built with the
SDK's `createMcpExpressApp`, which validates the `Host` header for loopback binds.

**Why:** nothing is held between calls, so restarts and multiple clients need no session handling;
the Host check protects an unauthenticated localhost service from DNS rebinding.

---

## D8 — The review decision is not an MCP tool

**Choice:** `decideReview` is reachable over REST for the web UI, and as the MCP tool
`decide_review` only for the MCP App's view.

**Why:** both Claude Code and Codex sessions act for the user through the same tools, so the
service cannot tell them apart; leaving the tool out is the only enforcement that holds.

**Update 2026-11-03:** the MCP App needs the decision as a tool. It is marked
`visibility: ["app"]`, which a host with MCP Apps hides from the model, but a host without them
lists every tool. So the tool also requires a key generated at startup and written into the
view's HTML: a session would have to read the view's source to get it, which is not an
accident. A restart changes the key, so an open view must be reopened.

---

## D9 — No Docker; a systemd user unit

**Choice:** `deploy/install.sh` renders `deploy/worklog.service.template` with the absolute node
path and enables it.

**Why:** a single-user service on the WSL host; the skill's Docker setup has nothing to isolate here.

---

## D10 — Import the whole history, keeping every file verbatim

**Choice:** every day file becomes its day's note and frozen Summary as written; only checkbox
lines become tasks, their history rebuilt from the days they appear on.

**Why:** the older files are free-form engineering notes that no parser maps to tasks without
loss; keeping the text verbatim loses nothing and makes all of it searchable, while the
checkbox lines carry the structure worth having.

**Rejected:** making updates from Summary bullets — matching a bullet to its task is guesswork.

---

## D11 — A marker line guards hand-written day files

**Choice:** reports start with a marker comment; `sign_off_day` refuses to overwrite a file
without it, before freezing anything.

**Why:** reports and the hand-written archive share a folder.

**Update 2026-11-03:** the guard was first tested live against a build that predated it and
overwrote `02-11-2026.md`; restored from git. Rebuild and restart before any live check.

---

## D12 — One `web/` project builds the board and the MCP view

**Choice:** React and Vite in `web/`, with two builds: the board in `web/dist`, served by the
service at `/`, and the MCP view as one inlined HTML file in `web/dist/mcp`, which the MCP
adapter serves under a `ui://worklog/` URI (D14). They share the types, the task card and the
styles. Plain CSS with custom properties; native drag and drop; a hash router.

**Why:** an MCP host loads a view from a single HTML document and the view reaches the service
only through tools, so it needs its own build, but the cards and shapes should not be written
twice. The board is one user's local tool: a CSS framework, a drag library and a router package
add more than they save.

**Rejected:** writing the review buttons to call REST from the view — the view's iframe would
need CORS on an unauthenticated service, which any web page could then use.

---

## D13 — Comments: notes kept out of the Summary

**Choice:** an update has a `kind`, `update` or `comment`. A comment stays on the task's timeline
and in search but is left out of the Summary, the report and today's progress. The skill posts a
routine's status reports, such as the daily skill-evals red line, as comments, and agents will
post their findings as comments. A task reaches the Summary only through an update, so one
finished with no update, or only comments, is ticked under `# TODOs` and nowhere else. These
were first called remarks, a boolean `inSummary`; renamed 04-11-2026 when agents' findings made
"comment" the plainer word.

**Why:** the Summary feeds the timesheet and should hold work done. A red pipeline reported
every morning made the Summary repeat itself, while the same lines still belong on the task.

**Rejected:** using day notes for them, which loses the task; and a separate comments table,
which would duplicate the update's history, editing and moving for one field.

---

## D14 — The view's data rides in `_meta`, under a URI per build

**Choice:** `show_today` returns one line of counts in `content` and today in
`_meta["worklog/today"]`, with no `structuredContent`. Its view URI is
`ui://worklog/today-<hash>.html`, the hash taken from the view's HTML; the bare URI and any
older hash still serve the current view.

**Why:** checked in the Desktop Code tab on 04-11-2026. Claude Code gives the model
`structuredContent` in place of `content` (documented, anthropics/claude-code#86032) and gives
the view none of it (#103809); `_meta` reached the view and not the model. The host caches a
view by its URI, through restarts of the app, and offers views no `serverTools`: a call from
the view fails with "IPC not available for MCP tool call". Where that is so, the view hides
Refresh and, in place of the review buttons, links each task to its page on the board.

**Rejected:** the full result as JSON text, which put every task's history in the model's
context on each call; `structuredContent`, for the reasons above; the view calling `get_today`
on load, which hangs where the host offers no `serverTools`.

---

## D15 — Actors are a type and a name; agents are read from their engines' folders

**Choice:** an assignee and every `by` are stored as `{ type, name }`: `user/self`,
`system/routine`, `claude/<name>`, `codex/<name>`, in a `…_type` column beside the existing
name. The agents a task can be assigned to are read from `~/.claude/agents/*.md` and
`~/.codex/agents/*.toml` on every request, and nothing about them is stored but the actor.

**Why:** the type is the engine that runs an agent and picks its icon, and a Claude and a Codex
agent may share a name. The files are where agents are written and edited; a stored copy would
drift. History keeps the name after an agent's file is gone.

**Rejected:** a `type/name` string, which a clash or a parser would have to pick apart; an
agents table synced from the folders; flagging a name clash instead of telling the two apart.

---

## D16 — The runner posts an agent's answer; the agent's file sets what it may do

**Choice:** a worker starts `claude -p --agent <name>` whenever an open task is assigned to a
Claude agent with no run going. The prompt goes on stdin, the worklog is connected read-only at
`/mcp/read` (the user's full `worklog` server is disallowed), and the final message is posted as
the agent's comment. The task then goes to review and back to the user. Permissions come from
the agent's file alone; the runner allows only its read-only server and caps spend per run.

**Why:** a fixed workflow posts every answer, under the right name, whether or not the agent
remembers to; an agent that could write would also be trusted to label itself. Unattended, an
action that needs approval is refused, so what an agent may do has to be decided in advance,
and per agent in its own file is where the user already writes it.

**Rejected:** the agent posting through MCP; auto mode by default, which leaves each action to
a classifier rather than to the agent's file; a stored queue of runs, when the task's own run
events already say which are going.

---

## D17 — Every agent turn comes back in review; replying hands it back

**Choice:** an agent's turn always ends with the task in review and assigned to the user,
whether the agent answered or asked. Review gains a third decision, reply: the user's comment
is posted, the task goes to picked and back to the last run's agent, and the next run resumes
that agent's session with what was posted since its last turn began.

**Why:** the runner cannot tell a question from an answer reliably. `--json-schema` is ignored
for an agent whose `tools:` list leaves out its tool, and a marker line depends on the agent
remembering it. With one rule the user reads every turn anyway, and the review queue is the
list of tasks waiting on them.

**Rejected:** a marker line that keeps the task with the agent, waiting on the user;
structured output; resuming on any comment, which would make a note to self a message to the
agent.

---

## D18 — Mentioning an agent hands it the task

**Choice:** a post by the user that mentions one agent assigns the task to it, recorded as the
user's change; the runner then starts or resumes the agent as for any assignment. A task in
review stays there while the agent works.

**Why:** an assignment alone gives the agent no word on what is wanted; a comment that names it
says both in one step, and reusing the assignment keeps one way to start a run. Leaving review
stays the user's decision on the review buttons, which a model-written `add_comment` must not
reach.

**Rejected:** mentions that leave the assignee alone and start a run beside it; parsing
mentions by routines and agents, which would let agents hand work to each other unseen.

## D19 — Run progress is live only

**Choice:** while an agent works, the task page shows its plan and its latest steps (`WORKLOG_RUN_STEPS`,
default 5), read from the CLI's `stream-json` output. The service keeps them in memory, announces
them as a `run` change at most once a second, and drops them when the run settles.

**Why:** the steps answer "what is it doing now"; once the comment lands they answer nothing the
comment and the session do not. Kept out of task events and the Summary, they cannot crowd the
timeline or break the replay invariant, and a `run` change refetches only the console.

**Rejected:** storing steps as events or comments; reading the plan from the CLI's own task store
under `~/.claude/tasks/`, which is undocumented (a resumed agent is asked to call `TaskList`
instead); showing a subagent's own steps, which would fill the five lines.

## D20 — Reassigning a working task asks to cancel it first

**Choice:** while a run is going, the task's assignee cannot change; the service refuses with
`TASK_RUN_GOING`. Cancelling is its own action (`cancelRun`, REST and the main MCP server), which
stops the CLI and returns once the run is closed as `cancelled`, handing the task back to the user.
The board catches the refusal, asks, and on yes cancels and then retries the change; an MCP caller
does the same by hand.

**Why:** a reassignment used to leave the first run going: its answer still landed, the next
agent queued behind it, and the assignee and the live console disagreed. One rule in the task
entity covers the board, MCP, mentions and replies alike, and no path can stop a run without
saying so.

**Rejected:** cancelling silently on reassign, which over MCP would let a model kill a run in
passing; queueing the next agent behind the running one; a combined cancel-and-reassign endpoint,
which would duplicate every way a task changes hands.

## D21 — A run's facts live on the run, not in its comment

**Choice:** the `run_finished` event carries the run's duration, cost, session and refused tools
beside the id of the comment it posted. The comment body is the agent's answer alone, and the task
page shows the facts behind an info mark on that comment.

**Why:** a footer in the body read as part of the answer, was sent back to agents in later
prompts, and could only be reached by parsing text.

**Rejected:** keeping the footer and hiding it in the page, which parses free text and still
leaves it in what MCP readers get.

## D22 — A task from a Linear ticket takes the ticket's id

**Choice:** a new task takes the id it is given (`FDE-561`), else its Linear source key's ticket
id when no task holds it, else the next `W-` number. A given id that is taken is refused with
`TASK_ID_TAKEN`; a given `W-` id is refused, since that sequence is the worklog's own. Task ids are
read case-insensitively. Ordering comes from the row's own `seq`, no longer from the id's digits.
Existing tasks keep their ids.

**Why:** one piece of work went by two ids, `W-1013` in the worklog and `FDE-560` in Linear.

**Rejected:** renaming existing tasks, whose ids are frozen in past Summaries and day reports.

**Consequence:** "comment on FDE-561" can now mean the worklog or Linear. The worklog skill asks
which, and Linear's `save_comment` always asks for permission.

## D23 — The morning brief lives in the service, a week at a time

**Choice:** the morning routine saves its findings with `save_brief`: one `briefs` row per date
holding sections, items and the user's ticks. The board shows it at `#/briefs`, where urgent and
todo items get a checkbox; `get_brief` reads the ticks back. Saving prunes to the newest 7, and
the SQL dump keeps the table but none of its rows.

**Why:** the chat summary was the only place to read the morning, and a page opened from disk
could not keep ticks anywhere Claude can read.

**Rejected:** a static HTML file per morning, whose ticks stay in the browser; a claude.ai
artifact, which would store mail previews and customer threads off the machine.

**Consequence:** a tick is a record, not an action: it changes no task, and the skill proposes
what a tick implies.

---

## Open decisions / TODO

- Verify that Codex connects to HTTP MCP.
- Whether WSL stays up with no terminal open; if not, a Windows login task that starts it.
