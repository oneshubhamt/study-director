# Evolution: the blueprint

**Status: a plan for the owner's review. No app code exists for it, and none is written until the TypeScript conversion is finished, through its Phase 8 (owner, December 2026).** It combines Study Director and Ekagra Patta into one app, inside Study Director. The rest of `docs/` describes the shipping app and stays as it is.

Read with the [feature ledger](feature-ledger.md), which says what happens to every feature of both apps. Audited sources: Study Director `main` at `3dc7787` (F36) and Ekagra Patta `ts-exp` at `a25669b` (va131). "Agreed" below means agreed with the owner in conversation, December 2026.

## 1. What we are making

One app, where a plan is optional.

- **No plan:** open it, press Start, sort out the details later or never.
- **A loose plan:** drop a few blocks on the day, timed or not, and pick any of them up.
- **A full plan:** paste one through Composer or use a saved plan, and follow it.

These are the same screens with more or less on them, not modes. A person can move between them during one day.

**From Study Director:** the timer's honesty about time, Practice Pacer, progress targets, Composer and saved plans, rich notes, Insights, backup and sync, profiles, sounds and notifications, its skins.
**From Ekagra Patta:** the calm interface, the Dayline, the calendar and day sheet, spontaneous blocks, goals and tracks, rhythm and seasons, rest rituals, the notes drawer, personal touches.

### Principles

1. **Nothing is required except pressing Start.** Goal, area, intent, target, rating, headline and diary are all optional. The app never nags about an empty one.
2. **Plan and reality are separate records.** Neither overwrites the other.
3. **Everything saves itself.** There is no Save, Apply, Finish or Reset for a day.
4. **Nothing moves by itself.** The app suggests; the person places.
5. **Recorded time is never lost quietly.** Only a deliberate delete or discard removes it, and both have Undo.
6. **One way to do each thing.** Where the two apps overlap, one mechanism remains.

## 2. Decisions already made (owner)

| Subject | Decision |
|---|---|
| Foundation | Study Director, in the TypeScript version that Phase 8 produces (SDVC1); Ekagra Patta's features and feel are brought in |
| When | **Nothing from Ekagra Patta is merged or built before Phase 8 is done** |
| Sync | Timing left open by the owner; settled in §8 |
| Same thing changed on two devices | The later edit wins for small things, never for notes or recorded time (§8) |
| Time with the phone locked | Normal studying; never a reason to interrupt (§5) |
| Small actions | Quiet: Discard, Delete, Clear, Change and Undo never compete with the main button |
| Modes | One app, no separate modes; behaviour is set by presets (§5) |
| Looks | Ekagra Patta's look becomes a new skin; Director, Glass and Aurora stay |
| Goal, track, area, block | Four separate things. A block needs neither a goal nor an area |
| Shared areas | An area may serve several goals and has **one shared note** |
| Missed blocks | Shown as dotted, muted suggestions to place, or not |
| Headline and quote | Merged into one optional line for the day |
| Diary | Separate and optional; Daily Reflection becomes the diary entry |
| Ratings | Both block and day rating stay, optional and unobtrusive |
| Day start | Set by the person, 04:00 by default |
| Removed | Review, Library → Days, Save Today, Finish Today, Suspend Today, Reset Today |
| Day sheet | One editor there creates blocks and edits any block, past or planned |
| Practice Pacer | Its runs are a detail of a past block, not a field on a new one |
| Personal touches | One collapsible panel |
| Old data | A clean break. The owner's backups are converted once, outside the app |

## 3. Screens

Four places: **Plan, Focus, Notes, Insights.** Settings, Data, Guide and the profile sit behind the header.

*Notes as a main place replaces an earlier decision in [notes.md](../areas/notes.md) ("a separate Notes tab: not doing"). That was made when Library also held Days and Data; without them, Library is only notes.*

### Plan

- **Left:** Month or Week, with goals' target dates, phases, cycles, seasons and events. The 3, 6 and 12 month Horizon folds out below.
- **Right:** the **day sheet** for the chosen day, as Agenda or Hours.
- On a phone the day sheet sits under the calendar.

The day sheet holds, top to bottom: the day's line and day mode; the agenda or hours; the editor when open; then a quiet footer with planned and actual time, the day rating and a link to the diary entry. Its **⋯ menu** has: Use a saved plan, Save this day as a plan, Composer, Clear remaining plan, Copy report.

**The editor.** One form, opened by "+", by clicking an empty hour, or by clicking any block, here or on the Dayline.

| | New or planned block | Past block |
|---|---|---|
| Always shown | Intent, area, length, time (or "sometime": morning, afternoon, evening, any) | Intent, area, recorded start, end and minutes |
| Under "More" | Goal, target, posture, work or support, start behaviour | Goal, target and progress, posture, work or support |
| Only when present | – | Pauses and rests, Practice Pacer runs, original plan |
| Actions | Start now, Delete | Rate, Skip or restore, Delete |

A new block needs only a length. Changes to an existing block save as they are made, with Undo.

### Focus

Ekagra Patta's stage: the time, Start or Pause, Done, one line of intent, the area, and the daily floor. While the timer runs, everything around it dims. Zen hides the rest. Below sit the **Dayline**, the seven-day ledger and the collapsible personal panel.

- **Notes** open from the side at the running block's area. On a wide screen the drawer can be pinned beside the timer, so writing while the clock runs still works as in Execute today.
- **Practice Pacer** opens from the stage while a work block runs, whether or not the day was planned.
- **Progress** (done of total) shows only when the block has a target.

### The Dayline

| Look | Meaning |
|---|---|
| Solid | Happened, or happening now |
| Outlined | Planned, still ahead |
| Dotted, muted | A suggestion for a missed block (§6) |
| Band | A fixed item or calendar event |
| Tray beside it | Blocks with no time |

Drag to move, pull the edge to change length, tap to open in the editor. Keyboard equivalents exist for each.

### Notes

The drawer has three tabs: **Scratchpad, Area, Diary.** The Notes place shows the full tree, search, tags and links. Both use Study Director's editor and the same records.

### Where the four actions live

| Action | Place | What it does |
|---|---|---|
| **Discard this session** | Focus, a quiet button beside Done, only while the timer is running, paused or resting | Drops the current run only. A planned block returns to planned; earlier runs of that block stay |
| **Clear remaining plan** | Day sheet ⋯ menu | Removes blocks not yet started on that day. Never touches recorded time, fixed events from the calendar, or other days |
| **Delete block** | The editor, last action; also the Delete key on a selected block | Removes one block. If it has recorded time, the button says how much ("Delete, with 45 min") |
| **Skip** | The editor, and the block's menu on the Dayline | Keeps the block as not done, and stops suggesting it |

The running block cannot be deleted; discard or finish it first. No action erases a whole day's recorded work.

**How they look.** Plain text or a small icon in a muted colour, no filled button, no red until pressed, and still a full-size touch target. Ekagra Patta already has two of them: Reset beside Done, and a small × that deletes a block after a second tap. Clear remaining plan and the "Change" link for away time are new. With Undo, the second tap goes.

**Undo** lives in memory only, for about 15 seconds. It needs no stored field and no change to the data design.

- The action is saved at once, and Undo simply saves the old record back. If the app closes first, the action stands.
- Undoing a discard brings the session back with its original start, so the clock is right. If another session has started meanwhile, the discarded one returns as recorded time, not running.
- Only the latest action can be undone.

## 4. Data

### Records

Each row is its own record, with a permanent random ID (or the fixed key shown), so records sync and merge separately.

| Record | Holds |
|---|---|
| **goal** | Kind (`goal` or `track`), name, status, accent, order, dates, subtitle, pause details, linked `areaIds`, phases (goals) or cycles (tracks), closing summary |
| **area** | Name, `parentId`, `noteId`, default posture, archived, order |
| **day** (key: date) | The line, day mode, day rating, day start used, floor adjusted for the day, floor locked, nap-free, cues ticked, preset |
| **block** | `dayKey`, type, `goalId`, `areaId`, intent, posture, plan, target, progress, outcome, rating, origin |
| **sitting** | `blockId` (or none), `dayKey`, source, time zone, and timed segments: what actually happened |
| **pacerRun** | `blockId`, `dayKey`, targets, unit times, segments |
| **event** | Title, kind, timing, recurrence and exceptions, linked goal, `.ics` source |
| **season** | Name, dates, unit, floors, week pattern, note |
| **template** (saved plan) | Name, preset, rows |
| **note** | Rich text, links; one of: area note, ordinary note, scratchpad (`scratch`), diary (`diary:<date>`), goal note (`goal:<goalId>`) |
| **attachment** | As today, with its bytes in OPFS |
| **setting** | One record per setting, including the current goal and area. Unsent intent, posture and last rest ritual stay on the device |
| **live** (single) | Which sitting is running, on which device, since when (§5) |

Totals, floors met, streaks, completion percentages and the energy tide are **worked out, never stored**. A rebuildable cache may speed them up. The one exception is the closing summary of a finished goal or cycle, which is frozen on purpose.

### Goals and areas

- An area stands alone. A goal or track lists the areas it draws on; the same area may be on several lists.
- A block stores `goalId` and `areaId` separately. Choosing an area linked to exactly one active goal fills the goal in; otherwise the current goal is used, and either can be cleared.
- The block keeps its own `goalId`, so relinking an area later does not rewrite history.
- **No combined name is stored.** The screen builds the label: `Mains 2027 · Geology`; `Geology` with no goal; `Unsorted` with neither. Unsorted is an empty field, not a hidden area.
- Areas nest, as note titles do today (`Cardiology › Heart failure`). The path is built from `parentId`, so a rename changes one record.
- **The note.** `noteId` is created with the area, so every device agrees on it before anything is written. The area's name is the note's title, stored once, on the area. Turning an ordinary note into an area points a new area at that note; its links and images are untouched.
- Two areas with the same name under the same parent can appear when two devices create them offline. Both are kept, shown as duplicates, and Merge joins them: blocks are repointed and both notes' text is kept.

### Blocks

```
block {
  id, dayKey,
  type: work | support | fixed,
  goalId?, areaId?, intent, posture?,
  plan: { start | window, minutes, original? } | null,
  target?: { measure, total },   progress?: { done?, percent? },
  outcome: null | done | skipped | moved,
  rating?: 1–5,
  origin: { kind, templateId?, carriedFrom? },
  behaviour?: overrides of the day's preset
}
```

- `plan: null` is a spontaneous block. `original` is written once, the first time a block is moved or resized after its day has begun.
- What a block looks like (planned, running, done, missed) is derived from its plan, its sittings and its outcome. It is not a stored status that can disagree with them.
- **How complete a block is** comes from the best evidence, in Study Director's order: skipped is zero; then a percentage given by hand; then done of total; then focus time as an estimate, labelled as one. A block finished with none of these is "finished, not measured". **Missing evidence is unknown, never zero**; Insights depends on that.
- **Support** blocks are timed but do not count towards the floor.
- **Fixed** items (a meal in today's plan) belong to that day and its template. Commitments that exist outside a plan (a weekly class, an exam) are calendar **events**. One function returns both as the day's walls, so everything that avoids them treats them alike.

### Sittings

A sitting is one run of the timer: an ordered list of segments, each `focus`, `pause`, `rest` or `away`, with a start and an end.

```
sitting {
  id, blockId?, dayKey,
  source: timer | manual | recovery | import,
  zone: { name, utcOffset },   corrected?,
  segments: [ { kind, start, end, cause?, plannedMinutes?, promptedAt?, ritual? } ]
  // or, when only totals are known:
  summary: { focusSeconds, start?, end? }
}
```

- Focus time is the sum of focus segments. Pauses are only ever the person's own, and keep their real clock times. Away time and rests are separate kinds, so none of the three is mistaken for another.
- A rest records its cause (after a block, a nudge, or the person's choice), its ritual, its planned length and, for a nudge, when it came. Insights uses these for break discipline and overrun.
- The time zone is stored because start-time and time-of-day findings are wrong without it after travel.
- `summary` is for quick logs with a length but no clock, and for old records whose exact timeline was never kept. It is counted in totals and never drawn as if its shape were known.
- A rest after Done is the last part of the same sitting. A rest taken on its own is a sitting without a block.
- Editing a past block's time edits its segments and marks the sitting as corrected. "Quick log" creates a sitting marked `manual`.
- Blocks and sittings are separate records, so correcting an intent on the laptop cannot clash with the phone's running timer.

### Days

- `dayKey` is decided when a block starts, from the local clock and the day start in force, and then stored. A block that runs past the day start stays with the day it began.
- Changing the day start affects days from then on. Each day keeps the one it used.
- The day's floor, its unit and the length of a round are locked at the first recorded focus, so later settings never change whether a past day met its floor.

**The floor counts focus rounds.** A block no longer than the long-block rhythm (50 minutes by default) is one round once 80% of its length is done. A longer block counts one round for each 50 minutes of focus, with a last part counting from 80%. So 25 minutes is one round, and two hours is two. Minutes remain the other unit.

### Rules that must always hold

1. At most one sitting is open in a profile.
2. Elapsed time comes from timestamps, never from a counter.
3. No recorded segment is changed except by the person editing it.
4. Every reference may dangle. A block whose area was deleted shows as Unsorted and still counts.
5. Clearing or replacing a plan touches only blocks that have no sitting.
6. Time covered by two overlapping sittings is counted once in day totals.
7. Every record carries a version, and data from a newer version is left alone, as today ([data-and-storage.md](../areas/data-and-storage.md)). This is a safety check, not migration code.

## 5. The timer

One state machine, built on Study Director's engine. It only records. Settings decide what it suggests or starts.

| State | Meaning |
|---|---|
| **idle** | Nothing open |
| **focus** | A focus segment is open |
| **rest** | A rest segment is open |
| **paused** | A pause is open; it remembers whether focus or rest was running |

Overtime is not a state: it is focus past the target. Away time is not one either: it is a segment, so it never blocks anything. Recovery is not a state either: it is a short block with its own origin.

| From | Event | To | Recorded |
|---|---|---|---|
| idle | Start (a chosen block, the next matching one, or none) | focus | New sitting; a new block if none was chosen |
| focus, rest | Pause | paused | Segment closed, pause opened |
| paused | Resume | what it was | Pause closed, segment opened |
| focus | Take rest | rest | Same sitting continues |
| rest | Back to focus | focus | Same sitting, if its block is unfinished |
| focus, paused | Done | rest or idle | Block done; sitting closed, or continued as rest |
| rest | Done resting | idle, or focus in the next block | Sitting closed |
| focus | Start another block | focus | First sitting closed; its block keeps its time |
| focus | Return after a gap past the target | focus | Focus to the target, away after it, focus again from the return |
| any open | Discard | idle | Sitting removed, with Undo |

- **Paused sessions survive a reload.** Every change is stored before the screen confirms it, with the same emergency copy the session has today. (Ekagra Patta loses a paused session on reload; confirmed in a browser.)
- **Done** works from one minute. Under 80% of the target is a partial block, with its real time. Ekagra Patta's rule that nothing under 10% can be logged goes, because a long block could then lose ten real minutes.
- There is no upper limit on a sitting, so nothing is cut at 240 minutes.

### Away time

People lock the phone and read. That is studying, however long it lasts, and the app must not question it. A locked phone also freezes the app, so it cannot tell reading from sleeping, and often cannot sound the end of a block. The only thing it knows is what the person set out to do: the block's length.

**Away** means the app was frozen or closed for more than two minutes while a focus segment was open. An open, awake screen is never away.

So the block's length decides, and nothing ever interrupts:

| On return | Counted as focus | Shown |
|---|---|---|
| Before the target | All of it | Nothing |
| Up to 10 minutes past it | All of it, as overtime | Nothing |
| Later than that | Up to the target; the rest is held as away time | One quiet line: "Counted 50 min. Away 35 min since. **Count it too** · Change" |
| After a fixed item began, in Structured | Up to where it began | The same line |
| After the day has ended | Up to the target, and the block is closed | The same line, on that day's block |

- **Count it too** turns the away time into focus in one tap. **Change** opens the block in the editor, where it can be split or marked as rest.
- Ignoring the line is fine. The held time is a segment like any other, so it can still be changed next week.
- If the person carries on after returning, new focus time counts from the return.
- Pauses and rests never ask. A rest counts up to its planned length.

An example: a 50 minute block starts at 10:00, the phone is locked, and it is opened at 12:10. The block shows 50 minutes, with 80 held. Someone who read the whole time taps once; someone who fell asleep does nothing.

This replaces a dialog in Study Director that stops everything after any gap over two minutes, and Ekagra Patta's rule of counting everything, which logged a three-hour sleep as focus in our test. The ten minutes is a starting value to adjust in real use.

### Behaviour presets

| Setting | Flexible (default) | Structured |
|---|---|---|
| Start | The person presses Start | At its planned time, with "Not yet" |
| Starting late | Full length | The time left, with "Full length" offered |
| At the target | Overtime, one chime | Overtime, with an alert |
| After Done | Offer rest | Start the next block |
| Rhythm in long blocks | Off; one long stretch | Nudge every 50 min for a 10 min rest |
| At a fixed item | Remind | Stop and keep the time |

Each can be changed alone, including Ekagra Patta's "finish at zero" and "start rest by itself". A template carries its preset, so using the class-day plan sets the day to Structured. A single block may override it. A nudge, once accepted, opens the same rest screen, with rituals, as a rest after a block.

## 6. When the day goes off plan

A block is **missed** when its planned time has passed, it has no sitting, and it was not skipped. The app then works out where it could go:

1. Take the free gaps from now to the end of the day, around fixed items, blocking events, blocks still ahead and the running block.
2. Place missed blocks in their original order, each in the first gap that fits.
3. Show at most three, dotted and muted, on the Dayline. The rest wait in the tray.

- **Tap** accepts the place, **drag** chooses another, **×** skips the block.
- **Fit the rest of my day** previews every unfinished block laid out again from now, fixed items unmoved, and applies only when confirmed. It replaces "Push Remaining Plan Later".
- Suggestions are worked out, never stored, and a placement holds still until it stops being possible, so nothing jitters.
- Starting Geology during the hour planned for Polity records Geology there, and Polity becomes a suggestion.
- When the day ends, the leftovers are offered **once** in the next day's tray. Accepting makes a new block there; the old one stays in its day as moved. Ignored ones are not offered again. This replaces the Unfinished Note.

## 7. Making plans

- **Directly:** add, move and resize blocks on any day. There is no draft and no Apply.
- **Open gaps** can be filled with focus blocks in one step, as in Ekagra Patta.
- **Saved plans** are templates. Using one copies its blocks onto the day, and changing it later never changes past days. "Save this day as a plan" makes one. One can be the default.
- **Composer** stays for pasted plans, including ones written with an AI. It accepts today's format unchanged (`START | MINS | TASK | KIND | AREA | MEASURE | TARGET`). Two additions: START may be blank for an untimed block, and an eighth column, GOAL, is optional.
- Composer keeps a **preview**, because it can place a whole day at once: *Add to this day* or *Replace what remains*. Areas it does not recognise are listed before anything is made, to be matched or created.
- TASK becomes the intent. Rows that overlap are shown and can still be placed; today they are refused.

## 8. Sync and backup

The new records do not fit today's sync, which moves one day-long session between devices. A sync redesign was agreed in November and is on the `Sync` branch (`docs/sync-design.md`). It syncs small records one by one, which suits this data. **Decision: that design is built for these records, as part of this work, and the old sync is not adapted.** Both plans need the same clean start on Drive, so it happens once.

- **In step 1,** storage is made ready for it: every save records its change in the same transaction, each record carries its change counters, and the recovery marker exists. Adding these later would mean reworking every save.
- **In step 9,** the sync itself is built, when the records have stopped changing shape.
- It is not started inside the TypeScript conversion, whose job is to match today's app.

What changes in that design:

| There | Here |
|---|---|
| Kinds `savedDay`, `activeSession`, `planDraft`, `savedPlan` | Replaced by the records in §4 |
| Session file with the whole session | Only `live` and the open sitting |
| A version written at Finish Today or Save Today | At the day's end and after Clear or Replace; otherwise the 20-minute rule |
| "The day starts at 04:00", shared with Practice Director | Each day carries its own start; the exchange file must say which it used |

**Two devices.** One device runs the timer. Pausing uploads at once. Another device offers **Continue here** on the running or paused block. If both ran while offline, both sittings are kept, the overlap is counted once, and the day sheet points it out.

**When both devices changed the same record:**

| Record | Rule |
|---|---|
| Sittings, Pacer runs | Never merged away; both kept |
| Notes | As today: joined when safe, otherwise both kept for review |
| Everything else | Joined field by field. If both changed the same field, the later edit wins and the other is offered in Recent |
| Changed on one, deleted on the other | The change survives |

**Why clocks were never allowed to decide.** "The newer edit wins" was the rule for part of 18 October 2026, and the owner replaced it the same day, "so nothing is lost and nothing is decided by clocks" ([history.md](../history.md)). Two dangers were behind it. A device's clock can be wrong, which did stop sync in November. And whole notes and days were being compared, so the losing side could be an hour of writing. The cost was reviews that kept coming back, some of them for trifles.

**What changes, and what guards it.** The later edit now wins for: skin, theme and other settings; a block's intent, area, goal, planned time, target, progress, outcome and rating; a day's line, mode, rating and cues; the details of goals, areas, events, seasons and saved plans.

1. Clocks do not decide *whether* there is a conflict. Change counters do, so an edit made on one device only is always taken, whatever its clock says.
2. A clock is consulted only when both devices changed the same field before syncing. Drive's clock corrects a device's own where it is known.
3. The losing value stays in Recent and can be put back.
4. Notes, the diary, recorded time and Pacer runs are outside this rule entirely.

Backup files, Version History, Device Folder, encryption and retention keep their current behaviour.

## 9. Converting the old data

A separate tool, never shipped in the app, turns the two backups into one backup in the new form.

1. The owner exports one backup from each app.
2. The tool lists what it needs decided: which domain and area are the same subject, which goals draw on which areas, and any day where both apps logged the same hours.
3. It writes the new backup and a report comparing days, focus minutes, blocks, pauses, ratings, notes and attachments before and after. Any difference must be explained.
4. The owner imports it into an empty new app. Drive starts fresh, and the old folders and files are left alone.

| From | To |
|---|---|
| Saved Day: schedule and results | Blocks with plan, progress and outcome |
| Saved Day: first start, last end, focus total, pauses | One sitting per block. If start, end and pauses add up to the recorded total, it gets segments; if not, a `summary` with the recorded total and the known pauses |
| Saved Day: completion and its source | Progress, or left to be worked out, following the source |
| Saved Day: unfinished note | Added to that day's diary entry, under its own heading |
| Saved Day: schedule snapshot (ahead or behind at saving) | Not kept; it can be worked out |
| Quote | The day's line |
| Reflection, diary-only days | Diary notes |
| Areas used in plans and their notes | Areas, each pointing to its note |
| Saved plans, Pacer runs, attachments, notes and links | Kept, repointed. Old Pacer runs have no clock time, only their block |
| Ekagra Patta goals, tracks, seasons, events | Kept |
| Its domains | Areas, matched with Study Director's |
| Its blocks | Blocks and sittings |
| Its headline, diary, scratchpad, domain notes | The day's line and notes |

Known limits: Study Director's saved days say how many runs a block had but not when each began, so blocks run in several parts keep their total without an exact timeline. Ekagra Patta never recorded pauses, and it worked out start times backwards from the end, so some of its start times are later than the real ones. A short recovery sprint that was also partial was saved only as partial. Its days keep "one block, one round" so past floors do not change. If a day has both a quote and a headline, the headline becomes the line and the quote opens the diary entry.

**Personal backups never go into this repository, which is public.**

## 10. Build order

**Step 0, the gate: the TypeScript conversion is finished through Phase 8.** Then:

- the code work starts from that version, not from the `main` this branch was cut from; until then this branch holds documents only;
- the [feature ledger](feature-ledger.md) is checked again against it and against Ekagra Patta as it is by then, since both may have changed;
- the module names in this document are matched to the TypeScript ones.

Each step ends usable and tested. The current app stays on `main`, untouched, until the last step.

| # | Step | Done when |
|---|---|---|
| 1 | **Records and rules:** the records in §4, storage, and the pure functions for day totals, floors, rounds and walls | The rules in §4 hold under randomised tests |
| 2 | **Timer and Focus:** the state machine, start with no plan, rest, both presets, away time | A session survives reload, sleep and pause in a real browser |
| 3 | **Dayline and day sheet:** the editor, dragging, suggestions, the four actions, saving by itself | A whole unplanned day and a whole planned day can be lived in it |
| 4 | **Goals, tracks and areas** | Every lifecycle in the ledger works |
| 5 | **Calendar:** month, week, Horizon, events, `.ics`, day modes, seasons | |
| 6 | **Structured study:** Composer, saved plans, progress, Practice Pacer | Today's pasted plans work unchanged |
| 7 | **Notes:** drawer, diary, scratchpad, the Notes place | |
| 8 | **Insights** on the new records, with Ekagra Patta's additions | |
| 9 | **Sync, backup and hand-over** | The merge tests and two-device journeys pass |
| 10 | **Skins and personal touches:** all four skins, both themes, grayscale, phone and laptop | |
| 11 | **Conversion and switch-over** | The report balances and the owner has checked it |

Step 2 is the real test of the idea. If starting without a plan does not feel right there, we stop and rethink before building on it. The Ekagra Patta skin starts in step 2 and is finished in step 10.

**Carrying code over.** Ekagra Patta is strict TypeScript with no dependencies, and its calendar, selectors and `.ics` code do not touch the page or storage, so they can be adapted instead of rewritten. So can the Dayline drawing, which is plain SVG. Its storage, notes and timer are not carried over.

## 11. Still open

Only **the drop list**, the first table in the [ledger](feature-ledger.md), which the owner is checking.

Values to adjust in real use, not decisions: 10 minutes before time counts as away, 50 minutes as the long-block rhythm, three suggestions shown at once, 15 seconds for Undo.

## 12. Risks

- **The disappearing local database** on the phone and iPad ([backlog.md](../backlog.md)) is unexplained. The owner has set it aside for now. The new storage still needs the recovery marker from the sync design from step 1, and the owner's data should not move over before step 9 can bring it back.
- **Waiting.** Study Director and Ekagra Patta may both change before the gate opens. New features in either should be added to the ledger as they land.
- **Crowding.** Two rich apps can make one busy one. Anything optional starts folded, and each screen is checked with nothing planned.
- **Size.** This replaces the session, plan, review and sync layers. Steps 1 to 3 are the point to judge whether it is worth finishing.
- **Insights** reads Saved Days in many places, so step 8 is larger than it looks. The ledger lists what each part needs.
- **Locked phones.** The end of a block or a nudge may not sound until the phone is opened. Without a server this cannot be promised, so nothing in the timer relies on it.
