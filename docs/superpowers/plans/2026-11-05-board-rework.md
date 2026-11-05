# Board Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the board in the "Quiet neutral" look, add a Today page as the default, and merge Board and List into one Tasks page.

**Architecture:** Web only (`web/`). New logic lives in small pure modules with vitest tests (`todayPlan`, `schedule`, `taskFilter`, `router`); React components stay thin over them. Styling is plain CSS on the tokens in `src/shared/tokens.css`, shared with the MCP view.

**Tech Stack:** React 18, TypeScript, @tanstack/react-query, Vite, vitest, plain CSS.

**Spec:** `docs/superpowers/specs/2026-11-05-board-rework-design.md`

## Global Constraints

- Accent `#4466c5`. Page `#fafaf9`, card `#fff`, hairline `#e7e5e4`, ink `#18181b`, greys `#52525b` / `#a1a1aa`.
- Signal pills: High `#fee2e2`/`#b91c1c`, Waiting `#fef3c7`/`#92400e`, In review `#f3e8ff`/`#7e22ce`.
- Type scale: 20px title, 14px body and card titles, 13px section heads and controls, 12px meta and pills. No other font sizes.
- System UI font stack; the Google Fonts link in `web/index.html` goes.
- No new dependencies, no component library, icon font or web font. Native `button`, `input`, `select`, `a`, `details`.
- The MCP view (`dist/mcp/mcp-app.html`, 466,400 bytes now) must stay under 480,000 bytes, and is always dark.
- No service changes; all data from `/api/today`, `/api/tasks`, `/api/search`, `/api/days`.
- Every `localStorage` access is wrapped in try/catch; the page works without it.
- Repo rule: implementers `git add` their task's changes and never run `git commit`; the controller commits after review, with the user approving each commit. Format with `npm run format` (the repo's prettier config, never bare `npx prettier`).
- Work happens in the main checkout `/home/varshneyabhushan/repos/worklog` on branch `board-rework`, so the user sees it in the session diff and the live preview (vite on http://localhost:5173). Never rebuild `web/dist` or restart the service before the final merge.
- The agents work is stashed (`stash@{0}`) and touches `TaskCard.tsx`, `tokens.css`, `types.ts`, `List.tsx`, `TaskPage.tsx`. Expect conflicts when it is popped; this plan does not pop it.

## Review Focus

1. A day with no meetings and nothing picked: Today shows short empty lines, never blank boxes or a lone rail. → Task 4 test `plans an empty day`.
2. A meeting with no end, or one before 08:00 or after 20:00: the timeline still includes its hour. → Task 2 test `covers early, late and endless meetings`.
3. A tab left open past midnight: the date and Today roll over within a minute. → Task 4 sets `refetchInterval: 60_000` on the `today` query; checked by hand in Task 7.
4. `localStorage` blocked or empty: Tasks opens in Board view. → Task 5 test `falls back to board`.
5. Long titles and multi-paragraph updates: waiting rows truncate to one line, summary updates clamp to three lines. → CSS in Task 4, checked by hand in Task 7.

---

### Task 0: Read the service's actor shape

The running service sends actors as `{ type, name }` (the stashed agents work); this tree's types say `string`. Rendering an object as a React child crashes the board. Until the agents work lands, the board reads the new shape and turns it back into the old string at the edges.

**Files:**
- Create: `web/src/shared/legacyActors.ts`
- Modify: `web/src/web/api.ts` (normalise every response in `call`)
- Modify: `web/src/mcp/TodayView.tsx` (normalise `todayOf`'s result)
- Modify: `.gitignore` (add `.superpowers/`)
- Add: `docs/superpowers/specs/2026-11-05-board-rework-design.md`, `docs/superpowers/plans/2026-11-05-board-rework.md` (already in the worktree, untracked)
- Test: `web/tests/legacyActors.test.ts`

**Interfaces:**
- Produces: `withLegacyActors<T>(value: T): T` — walks arrays and plain objects; any object whose keys are exactly `type` and `name`, with `type` one of `user | system | claude | codex`, becomes a string: `user` → `"self"`, `system` → its `name`, otherwise `` `${type}/${name}` ``. Strings and everything else pass through unchanged.

- [ ] **Step 1: Write the failing tests** — `turns actors back into strings` (`{type:"user",name:"self"}` → `"self"`, `{type:"system",name:"routine"}` → `"routine"`, `{type:"claude",name:"fde"}` → `"claude/fde"`, nested inside a task's `assignee`, `events[].by` and an update's `by`); `leaves other objects alone` (a link `{kind,url,label}` and `{type:"x",name:"y"}` unchanged; already-string actors unchanged).
- [ ] **Step 2:** `npx vitest run tests/legacyActors.test.ts` — FAIL.
- [ ] **Step 3:** Implement; apply in `call` (`return withLegacyActors(json.data as T)`) and in `TodayView`'s `todayOf`.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run build` — PASS.
- [ ] **Step 5:** `npm run format`; `git add` the files above.

### Task 1: Tokens, base components and the card

**Files:**
- Modify: `web/src/shared/tokens.css` (variables, dark block, base `button`/`input`/`select`, `.card`, `.badge` → pill)
- Modify: `web/src/shared/TaskCard.tsx` (add `focus?: boolean`)
- Modify: `web/index.html` (drop the font links)

**Interfaces:**
- Produces: CSS variables `--paper --surface --ink --ink-soft --ink-faint --rule --accent --accent-soft --high --high-bg --wait --wait-bg --review --review-bg --done --danger --font`, sizes `--fs-title:20px --fs-body:14px --fs-ui:13px --fs-meta:12px`; classes `.card`, `.card.focus`, `.pill` (+ `.high .wait .review`), `.seg` (segmented switch: a container of `a`/`button` with `[aria-current="page"]` or `[aria-pressed="true"]` as the on state), `button.primary`.
- Produces: `TaskCard` prop `focus?: boolean` → adds class `focus` (accent inset bar).

- [ ] **Step 1:** Rewrite the variables in `tokens.css` to the Global Constraints values; dark values in both the `prefers-color-scheme` block and `:root[data-theme="dark"]`, with a lighter accent (contrast ≥ 4.5:1 on the dark surface). `--accent-soft` is `color-mix(in srgb, var(--accent) 12%, var(--surface))`.
- [ ] **Step 2:** Restyle base elements and `.card` (8px radius, 1px `--rule`, 10px 12px padding, no shadow), `.card.focus` (`box-shadow: inset 3px 0 0 var(--accent)`), pills (999px radius, 1px 8px padding, `--fs-meta`), `.seg`. Replace `.stub`'s dashed box with plain `--ink-soft` 500-weight text. Rename the `badge` classes in `TaskCard.tsx` to `pill`; keep `.badge` as an alias until Task 6 removes its last users.
- [ ] **Step 3:** Remove the three font `<link>`s from `web/index.html`; `--font: system-ui, -apple-system, "Segoe UI", sans-serif`.
- [ ] **Step 4:** Run `npm run typecheck && npm test && npm run build` in `web/`. Expected: all pass; `stat -c %s dist/mcp/mcp-app.html` under 480000.
- [ ] **Step 5:** `npm run format`, then stage `web/src/shared/tokens.css web/src/shared/TaskCard.tsx web/index.html`.

### Task 2: Shared schedule helpers

**Files:**
- Create: `web/src/shared/schedule.ts`
- Modify: `web/src/web/Agenda.tsx` (use the helpers; delete its local `stateOf`/`countdown`)
- Test: `web/tests/schedule.test.ts`

**Interfaces:**
- Produces: `type MeetingState = "upcoming" | "in_progress" | "over"`; `meetingState(meeting: Meeting, now: Date): MeetingState`; `countdown(startsAt: string, now: Date): string`; `timelineHours(meetings: Meeting[], timeZone: string): number[]` (local hours, from the first meeting's hour − 1 to the last meeting's end hour + 1, clamped 0–23); `freeFrom(meetings: Meeting[], timeZone: string): string | null` ("HH:MM" after the last non-cancelled meeting ends, or starts when it has no end).

- [ ] **Step 1: Write the failing tests**

```ts
const m = (startsAt: string, endsAt: string | null = null, cancelled = false) =>
   ({ id: 1, title: "x", joinUrl: null, startsAt, endsAt, cancelled }) as Meeting;
const tz = "Asia/Kolkata";

it("states follow the service's rule", () => {
   const now = new Date("2026-11-05T08:40:00Z");
   expect(meetingState(m("2026-11-05T08:30:00Z"), now)).toBe("over");
   expect(meetingState(m("2026-11-05T08:30:00Z", "2026-11-05T09:00:00Z"), now)).toBe("in_progress");
   expect(meetingState(m("2026-11-05T09:30:00Z"), now)).toBe("upcoming");
});
it("counts down", () => {
   const now = new Date("2026-11-05T08:05:00Z");
   expect(countdown("2026-11-05T08:30:00Z", now)).toBe("in 25m");
   expect(countdown("2026-11-05T10:05:00Z", now)).toBe("in 2h");
   expect(countdown("2026-11-05T10:20:00Z", now)).toBe("in 2h 15m");
});
it("covers early, late and endless meetings", () => {
   expect(timelineHours([m("2026-11-05T08:30:00Z"), m("2026-11-05T09:30:00Z")], tz)).toEqual([13, 14, 15, 16]);
   expect(timelineHours([m("2026-11-05T01:30:00Z", "2026-11-05T02:30:00Z")], tz)).toEqual([6, 7, 8, 9]);
   expect(timelineHours([], tz)).toEqual([]);
});
it("says when the day is free", () => {
   expect(freeFrom([m("2026-11-05T08:30:00Z"), m("2026-11-05T09:30:00Z", "2026-11-05T10:00:00Z")], tz)).toBe("15:30");
   expect(freeFrom([m("2026-11-05T09:30:00Z", null, true)], tz)).toBeNull();
});
```

- [ ] **Step 2:** `npx vitest run tests/schedule.test.ts` — FAIL, module not found.
- [ ] **Step 3:** Implement the four functions in `schedule.ts`; local hours via `Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" })`. Point `Agenda.tsx` at them.
- [ ] **Step 4:** `npx vitest run tests/schedule.test.ts` — PASS; `npm test` — PASS.
- [ ] **Step 5:** `npm run format`; stage the three files.

### Task 3: Routes and the Today | Tasks | Days switch

**Files:**
- Modify: `web/src/web/router.ts`
- Modify: `web/src/web/App.tsx` (masthead switch, route → page)
- Test: `web/tests/router.test.ts`

**Interfaces:**
- Produces: `type Route = { view: "today" } | { view: "tasks"; layout: TaskLayout | null } | { view: "task"; id: string } | { view: "days"; date: string | null }`; `type TaskLayout = "board" | "list"`; `href.today = "#/"`, `href.tasks(layout?: TaskLayout)` → `"#/tasks"` or `"#/tasks?view=board"`; `href.task`, `href.days` unchanged.
- Consumes (Task 4, 5): App renders `<Today />` for `today`, `<Tasks layout={route.layout} />` for `tasks`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(parseRoute("")).toEqual({ view: "today" });
expect(parseRoute("#/")).toEqual({ view: "today" });
expect(parseRoute("#/tasks")).toEqual({ view: "tasks", layout: null });
expect(parseRoute("#/tasks?view=list")).toEqual({ view: "tasks", layout: "list" });
expect(parseRoute("#/board")).toEqual({ view: "tasks", layout: "board" });
expect(parseRoute("#/list")).toEqual({ view: "tasks", layout: "list" });
expect(parseRoute("#/tasks/W-974")).toEqual({ view: "task", id: "W-974" });
expect(parseRoute("#/days/2026-11-05")).toEqual({ view: "days", date: "2026-11-05" });
expect(parseRoute("#/nonsense")).toEqual({ view: "today" });
```

- [ ] **Step 2:** `npx vitest run tests/router.test.ts` — FAIL.
- [ ] **Step 3:** Implement `parseRoute`; in `App.tsx` replace the `nav` with a `.seg` of three links (task pages mark Tasks as current), and show `<Agenda>` on every route except `today`. Until Tasks 4–5 land, `today` renders `<Board />` and `tasks` renders `layout === "list" ? <List /> : <Board />`.
- [ ] **Step 4:** `npx vitest run tests/router.test.ts` — PASS; `npm run typecheck` — PASS.
- [ ] **Step 5:** `npm run format`; stage.

### Task 4: The Today page

**Files:**
- Create: `web/src/web/todayPlan.ts`
- Create: `web/src/web/views/Today.tsx` (page, `Schedule` and `SoFar` as local components)
- Modify: `web/src/web/App.tsx` (render `<Today />`; `refetchInterval: 60_000` on the `today` query)
- Modify: `web/src/web/web.css` (`/* Today */` section)
- Test: `web/tests/todayPlan.test.ts`

**Interfaces:**
- Consumes: `meetingState`, `countdown`, `timelineHours`, `freeFrom` (Task 2); `TaskCard` `focus` (Task 1); `useTaskMoves` for Mark done / Send back, as `Board.tsx` uses it.
- Produces: `planToday(today: Today): { needsYou: Task[]; workNow: Task[]; waiting: Task[] }` — `forReview`, `picked` groups flattened in order, `waiting`. `soFar(today: Today): { done: number; updates: number; entries: { task: Task; done: boolean; updates: Update[] }[] }` — one entry per task in `progress.updates` order, then done tasks with no update appended; `done` is `progress.done.length`, `updates` counts update bodies.

- [ ] **Step 1: Write the failing tests** — `plans an empty day` (all three lists empty, `soFar` all zero and no entries), `keeps the service's plan order` (two groups flatten in group order), `marks done tasks in the summary` (a done task with an update is one entry with `done: true`; a done task without updates is still an entry; an open task with two updates counts 2).
- [ ] **Step 2:** `npx vitest run tests/todayPlan.test.ts` — FAIL.
- [ ] **Step 3:** Implement `todayPlan.ts`. Build `Today.tsx` to the spec's layout: page max 980px, left column max 560px, 300px rail, one column under 800px. Sections hidden when empty; the whole left column empty shows "Nothing picked. Pick something from Tasks." linking `href.tasks()`. Waiting rows are one line with ellipsis; summary update text is `Markdown` clamped to 3 lines (`-webkit-line-clamp`). Schedule panel hidden with no meetings; Join shows on every non-cancelled meeting with a `joinUrl`, whatever its state; its "now" line is positioned by minutes within `timelineHours`, refreshed by a 30s tick like `Agenda`.
- [ ] **Step 4:** `npm test && npm run typecheck` — PASS.
- [ ] **Step 5:** `npm run format`; stage.

### Task 5: The Tasks page (Board and List merged)

**Files:**
- Create: `web/src/web/taskFilter.ts`
- Create: `web/src/web/views/Tasks.tsx` (filter bar, layout toggle, remembered layout)
- Modify: `web/src/web/views/Board.tsx` → takes `tasks: Task[]` and `done: Task[]` props, no queries of its own
- Modify: `web/src/web/views/List.tsx` → takes `tasks: Task[]`, renders compact rows (`id`, title link, signal pills, status dot + label)
- Modify: `web/src/web/App.tsx`, `web/src/web/web.css`
- Test: `web/tests/taskFilter.test.ts`

**Interfaces:**
- Produces: `interface TaskFilter { matched: Set<string> | null; tag: string; assignee: string; statuses: TaskStatus[] }`; `filterTasks(tasks: Task[], filter: TaskFilter, useStatuses: boolean): Task[]`; `readLayout(): TaskLayout` and `saveLayout(layout: TaskLayout): void` (key `worklog.tasksLayout`, `"board"` on any failure or unknown value).
- Consumes: `TaskLayout`, `href.tasks` (Task 3).

- [ ] **Step 1: Write the failing tests** — `filters by tag, assignee and search` (each narrows; `matched: null` means no search), `ignores statuses on the board` (`useStatuses: false` keeps a backlog task with statuses `["done"]`), `falls back to board` (with `localStorage.getItem` throwing, and with `"weird"` stored, `readLayout()` is `"board"`).
- [ ] **Step 2:** `npx vitest run tests/taskFilter.test.ts` — FAIL.
- [ ] **Step 3:** Implement. `Tasks.tsx` owns the queries (`["tasks","all"]`, `["today"]`, search as `List` does now) and the filter state; the URL's `layout` wins over the stored one, and switching writes both. Board receives non-done, non-dropped filtered tasks plus `today.progress.done` filtered; status toggles render only in List. Search hits in day notes stay under the List rows.
- [ ] **Step 4:** `npm test && npm run typecheck` — PASS.
- [ ] **Step 5:** `npm run format`; stage.

### Task 6: Days, the task page and the masthead in the new look

**Files:**
- Modify: `web/src/web/web.css` (masthead, Days, task page, dialog, notices)
- Modify: `web/src/web/views/TaskPage.tsx`, `web/src/web/views/Days.tsx` (class names only: `badge` → `pill`, `stub` stays)
- Modify: `web/src/shared/tokens.css` (remove the `.badge` alias)

- [ ] **Step 1:** Masthead: 20px semibold date, 1px `--rule` bottom border, `.seg` on the right, agenda below. Remove every font size not in the scale (`grep -nE "font-size" web/src/web/web.css` shows only the four variables).
- [ ] **Step 2:** Days list and detail, task page timeline, fields and dialogs on the same card, pill and button styles. `grep -rn "badge" web/src` — no matches.
- [ ] **Step 3:** `npm run typecheck && npm test && npm run build` — PASS.
- [ ] **Step 4:** `npm run format`; stage.

### Task 7: MCP view always dark, docs, and a check in the running board

**Files:**
- Modify: `web/src/mcp/main.tsx` (set `document.documentElement.dataset.theme = "dark"` before render)
- Modify: `web/src/mcp/mcp.css` (body uses `--paper`/`--ink`/`--font`, not the host's variables; sizes on the scale; `.today-head` 1px rule)
- Modify: `docs/requirements.md` §9.3 (Today default, Tasks merging Board and List with shared filters, status toggles in List only) and §9.4 (the view is always dark)

- [ ] **Step 1:** Make the two MCP edits; update the requirements.
- [ ] **Step 2:** `npm run build`; `stat -c %s dist/mcp/mcp-app.html` under 480000.
- [ ] **Step 3:** Reload http://127.0.0.1:8765/ (no service restart needed; `web/dist` existed at startup). Check by hand: Today with today's real data; Review Focus 3 by setting the system clock aside is not possible, so confirm the `today` request repeats every minute in devtools; Review Focus 5 with a long title; Tasks in both layouts with a search; Days; a task page; dark mode via the system setting.
- [ ] **Step 4:** Ask the user to quit Claude fully and run `show_today` to see the dark view.
- [ ] **Step 5:** `npm run format`; stage.
