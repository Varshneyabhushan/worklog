# Agents in the worklog — design

Agreed 04-11-2026. Phases are built in order; each one is usable on its own.

## Why

A vague task lands on the user — an FDE ticket, say. Instead of digging into it themselves, they
assign it to an agent, an *FDE investigator* that uses the `fde-ticket-triage` skill. The agent
researches the ticket and its findings arrive on the task as a comment. The task goes to review;
the user reads the comment and either sends it back to in progress or posts an update and closes
it. Assigning is the trigger: an agent that has to be nudged by hand is half the value.

## Vision

- **Anyone who acts is an actor** with a `type` and a `name`: the user (`user`/`self`), the
  system's routines (`system`/`routine`), and agents (`claude`/`<name>`, `codex`/`<name>`). The
  type is the engine that drives an agent, and picks its icon.
- **Agents are defined where their engine keeps them**, and the worklog discovers them: no copy
  is stored, only the actor's type and name wherever it is referenced.
- **A comment is a note on a task that is not work done**: it stays out of the day's Summary.
  Both the user and agents comment. Today's remarks become comments.
- **A runner turns an assignment into a run**: it starts the agent, takes its final message,
  posts it as the agent's comment, moves the task to review and hands it back to the user.
- **Later**, the morning routine becomes an agent the runner starts on a schedule, and who wrote
  something comes from the connection rather than from the model.

## Non-goals and anti-goals

- No agents in repos or plugins: only the user's personal folders are scanned.
- No agent writes to the worklog during a task run. A fixed workflow posts its result; nothing
  depends on the agent remembering to.
- No rewriting of the agent's answer: the runner posts it as written.
- Not security. The service has no authentication and binds to loopback; actor labels stop a
  model mislabelling work, not an attacker.
- A failed run must never look like a finished one.

## Findings this design rests on

**Claude Code agents** ([sub-agents](https://code.claude.com/docs/en/sub-agents),
[headless](https://code.claude.com/docs/en/headless)):

- Personal agents are `~/.claude/agents/*.md`: YAML frontmatter, the body is the instructions.
  `name` and `description` are required; `color` is one of red, blue, green, yellow, purple,
  orange, pink, cyan. There is no icon field.
- `claude -p --agent <name> "<prompt>"` runs one non-interactively as the main thread;
  `--output-format json` returns `result` and `session_id`, and `--resume <id>` reopens the run.
  `--mcp-config` / `--strict-mcp-config` set the MCP servers the run sees. In `-p`, a tool call
  that needs approval is denied. That `--agent` and `-p` combine is to be confirmed on this
  machine.

**Codex agents** ([subagents](https://learn.chatgpt.com/codex/agent-configuration/subagents),
[non-interactive](https://learn.chatgpt.com/codex/non-interactive-mode)):

- Personal agents are `~/.codex/agents/*.toml` with `name`, `description`,
  `developer_instructions`, optional `model`.
- `codex exec "<prompt>"` runs non-interactively (`--json`, `-o` for the last message,
  `exec resume <id>`), but no documented flag picks a named agent: the runner passes the TOML's
  instructions and model itself.

**Who wrote what, today:** every MCP tool takes `by`, and the model fills it in. Chats and the
morning routine (`/worklog good morning`, which the user runs) are the same Claude on the same
connection, so the service cannot tell them apart; only the label the skill asks for differs.

## Phases

### Phase 1 — Comments (built 04-11-2026)

- An update is either an **update** (counts towards the Summary) or a **comment** (does not).
  This replaces `inSummary`; existing remarks become comments, and the history's
  `update_summary_changed` events read as turning an update into a comment or back.
- MCP: `add_comment` posts one; `edit_update` can still turn one into the other. The web task
  page and the MCP view call them comments.
- The Summary, the report and today's progress leave comments out, as they leave remarks out
  today.
- `docs/requirements.md` and `docs/DECISIONS.md` (D13) say comment where they say remark.

### Phase 2 — Actors and discovery

- Wherever the worklog records who — a task's assignee, an event's and an update's `by` — it
  stores `{ type, name }`. `self` becomes `user/self`, `routine` becomes `system/routine`.
- The service scans `~/.claude/agents/*.md` and `~/.codex/agents/*.toml` whenever the list is
  asked for (`list_agents`, `GET /api/agents`): type, name, description, colour. A Claude and a
  Codex agent may share a name; the type tells them apart.
- A task can be assigned to an agent the scan finds now. History keeps the name after the file
  goes; the board then shows it without an engine icon.
- The board and the MCP view show actors with an icon per type (person, gear, Claude, Codex) and
  the agent's colour.
- `by` stays a model-supplied argument limited to `self` / `routine`.

### Phase 3 — The runner, for Claude agents

A worker in the service watches for a task being assigned to an agent:

1. Builds a prompt from the task: title, description, links, earlier comments, and the
   instruction to end with the complete analysis.
2. Runs `claude -p --agent <name> --output-format json` with an MCP config that points at a
   **read-only** worklog endpoint (only the read tools).
3. Posts the whole final message as the agent's comment, with the engine, session ID and timings
   under it.
4. Moves the task to review and assigns it back to the user.
5. On an error, a timeout or an empty answer: posts that as the comment, leaves the status, and
   assigns the task back.

One run per task at a time; the run's start and end are events on the task.

### Phase 4 — The runner, for Codex agents

`codex exec` with the agent's `developer_instructions` and `model` taken from its TOML, the
worklog connected read-only, `-o` for the final message. Otherwise as phase 3.

### Phase 5 — The routine as an agent

The morning routine becomes an agent the runner starts on a schedule, with a write connection
that names it. Every connection then says who it is — the user's own sessions are `user/self`,
runner connections are their agent — and `by` leaves the MCP tools.

### Later

Work sessions and claims on a task; several agents on one task.

## Left to the builder

Storage layout for actors and comments, the read-only endpoint's shape, prompt wording, run
timeouts, and where run output is kept, within the repo's architecture and invariants.
