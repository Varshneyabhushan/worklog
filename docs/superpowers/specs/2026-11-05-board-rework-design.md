# Board rework — design

Agreed 05-11-2026 with mockups in the brainstorm companion. Web only: no service changes.

## Why

The board works, but it looks blunt: the colours are off, and sizes jump around (a 2.8rem
date over 0.75rem labels, cards, buttons and pills each in several sizes), so nothing reads as
one set of components. Opening it should be pleasant, and the first thing it shows should be
what to do now, not every task grouped by status.

**Success:** opening the board answers, at a glance, "what needs me, what do I work on, what's
my day look like, and what have I done so far".

**Anti-goals:** decoration for its own sake; a separate page for the schedule (two or three
meetings a day don't justify one); extra calls to the service for the new view.

## Look

"Quiet neutral", chosen over a soft-shadow style and a borderless one.

- Warm off-white page (`#fafaf9`), white cards with a 1px hairline border (`#e7e5e4`), 8px
  radius, no shadows except on the active segment of a switch.
- Ink near-black (`#18181b`), secondary text in two greys (`#52525b`, `#a1a1aa`).
- **One accent, `#4466c5`** — picked by the user with a live picker. It marks: the next-meeting
  badge, links, primary buttons, the drop target, the focus bar, and the ✓ on finished work.
  Nothing else is blue.
- The focus bar marks the cards in Today's **Needs you** and **Work on now** only, not the
  Board or the task page. *My call.*
- Signals keep their own colours, as pale pills: High red (`#fee2e2`/`#b91c1c`), Waiting amber
  (`#fef3c7`/`#92400e`), In review purple (`#f3e8ff`/`#7e22ce`), overdue red.
- **One type scale:** 20px page title, 14px body and card titles, 13px section heads and
  controls, 12px meta, pills and badges. Section heads are 13px semibold, not big headings.
- One size each for a card, a button, a pill and a segmented switch, shared by every view.
- Dark mode follows the system, as now: the same structure in dark neutrals with a lighter
  accent. *My call; values are left to the builder, checked for contrast.*
- Font: the system UI stack used in the mockups, replacing Atkinson Hyperlegible. *My call.*

## Pages

The masthead holds the date on the left and a segmented switch on the right:
**Today | Tasks | Days**. The task page opens from any card and has no switch entry.

### Today (the default page)

Two columns inside a centred page of about 980px: tasks on the left, capped at 560px so
tiles don't stretch; a 300px rail on the right. Stacks to one column on a narrow window.

Left, in order, each section hidden when empty:

1. **Needs you** — tasks in review (`forReview`), as cards with Mark done / Send back.
2. **Work on now** — picked tasks that aren't waiting, in the service's plan order (the
   `picked` groups flattened), as cards with the accent focus bar.
3. **Waiting on others** — picked tasks that are waiting (`waiting`), as compact one-line rows:
   id, title (truncated), and what it waits on with how long.

Right rail:

- **Schedule** — today's meetings on a small hour timeline covering the hours that have
  meetings plus one either side, with a red "now" line, each meeting in its slot with
  `in 25m` / `now` and Join. Join stays on every meeting that isn't cancelled, started or not:
  most meetings have no end time, so "over" can't be trusted to mean finished. A line under it says when the day is free from. Hidden on a day
  with no meetings. States come from the clock, as the current agenda line does.
- **So far today** — a tally (`N done`, `N updates`), then one entry per task touched today:
  ✓ for done, • for still open, the title and id, and today's update text under it (first few
  lines). Built from `progress.done` and `progress.updates`; comments stay out, as in the
  Summary. Empty state: a short line, not a blank box.

All of it comes from the existing `/api/today`, which the shell already fetches and refetches
on every `/events` change. `today.json` is not used by the board.

### Tasks (Board and List merged)

One page with a filter bar — search, status toggles, tag, assignee — and a Board / List toggle
at its right. The page remembers the last view per browser.

Search, tag and assignee apply to both views. The status toggles show in List only: the Board's
four columns are fixed, its Done column stays "done today", and dropped tasks never appear on
it. *My call.*

- **Board view:** Backlog / Picked / In review / Done today columns with drag, as now.
- **List view:** compact rows (id, title, signal pills, status with a coloured dot), replacing
  the stack of full cards. Search hits in day notes stay below the rows.

Old links keep working: `#/board` and `#/list` open Tasks in that view.

### Days and the task page

No change to what they show; restyled to the same scale, card, button and pill.

### Meetings on other pages

Tasks, Days and the task page keep the one-line meeting strip under the date. Today shows the
timeline instead.

## Shared with the MCP view

The `/today` view inside Claude gets the same look: palette, scale, card, button and pill,
through the shared `tokens.css` and `TaskCard`, **always in the dark palette**, whatever the
system setting. Its layout is not part of this rework. Checking
it means quitting Claude fully after the build, since Claude caches the view.

## Light and native

No component library, icon font or web font: native elements (`button`, `input`, `select`,
`a`, `details`) styled with plain CSS on the tokens. The segmented switches are links or
buttons, not a custom widget. No new dependencies, and the single-file MCP view must not grow
noticeably.

## Docs

`docs/requirements.md` §9.3 changes in the same change: Today as the default page, Tasks
merging Board and List, and the shared filters.

## Left to the builder

Dark-mode values, hover and focus states, exact spacing, the narrow-window layout, how many
lines of an update the summary shows before it truncates, and component boundaries in code.
