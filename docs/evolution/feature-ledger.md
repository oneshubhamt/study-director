# Feature ledger

What happens to every feature of both apps in the [blueprint](README.md). Taken from the code: Study Director `main` at `3dc7787`, Ekagra Patta `ts-exp` at `a25669b`. To be checked again when the TypeScript conversion is finished, before any code is written.

**Keep** – as it is. **Merge** – joined with the other app's version. **Change** – kept, but works differently. **Drop** – goes; the reason or replacement is given.

## Dropped, for the owner to confirm

| Feature | App | Instead |
|---|---|---|
| Review screen | Study Director | The day sheet and its editor |
| Library → Days | Study Director | The calendar, with search |
| Save Today, "previous day needs review" | Study Director | Everything saves itself |
| Finish Today | Study Director | Nothing needed |
| Suspend Today, Restore Session | Study Director | Pause, and Continue here |
| Reset Today | Study Director | Discard session, Clear remaining plan, Delete block |
| Plan draft, Apply, Edit mode | Study Director | Direct editing; Composer keeps a preview |
| Unfinished Note, its Copy and Make buttons | Study Director | Dotted suggestions and the next day's tray |
| Jump to scheduled, start from beginning, use remaining time | Study Director | Start any block; "Full length" or "time left" is offered when late |
| Plain-text note editor and its search | Ekagra Patta | Study Director's editor and search |
| Backup by copying and pasting JSON | Ekagra Patta | Study Director's backup file and Drive |
| Minimum of 10% before Done works, 240-minute limit | Ekagra Patta | Done works from one minute, with no upper limit |
| "At least one domain" in every goal | Ekagra Patta | A goal may have no areas |
| Limit of 120 blocks a day, and its warnings | Ekagra Patta | A higher safety limit nobody should meet |
| "Ahead or behind" stored with each saved day | Study Director | Worked out from the blocks when needed |
| Several tabs editing at once | Ekagra Patta | Study Director's one active tab |

Everything else in both apps is kept, merged or changed below.

## Ekagra Patta

### Plan

| ID | Feature | Verdict | In the combined app |
|---|---|---|---|
| EP1 | Month and Week views, period navigation, Today | Keep | Left side of Plan |
| EP2 | Day sheet: Agenda and Hours, widening the hours shown | Keep | Right side of Plan |
| EP3 | Horizon arcs: 3, 6, 12 months, deadline overlap alerts | Keep | Folds out under the calendar |
| EP4 | Events: timed, point, all-day; four kinds; multi-day | Keep | |
| EP5 | Repeating events, exceptions, skipping one occurrence | Keep | |
| EP6 | `.ics` import, re-import, feed removal, export | Keep | |
| EP7 | Timed and untimed blocks, morning to anytime windows | Keep | Now with optional area, goal and target |
| EP8 | Move, resize, nudge, pin an untimed block, edit, delete | Keep | |
| EP9 | Shift a passed block forward | Merge | Becomes suggestions, with Study Director's push later |
| EP10 | Open pockets, filling one with blocks | Keep | |
| EP11 | Load a block into Focus | Keep | "Start now" also starts it |
| EP12 | Day modes: standard, light, sprint, rest; stamping days | Keep | |
| EP13 | One-line day headline | Merge | With the quote, as the day's line |
| EP14 | Rate, delete or log on a past day | Change | Past blocks become fully editable |
| EP15 | On the day sheet: goal target dates, phase starts and ends, paused goals ready to resume | Keep | |
| EP16 | In the calendar: floor met, partly met, rest day, planned count, season strips, multi-day spans | Keep | |
| EP17 | Blocks and events that run past midnight shown on both days | Keep | |

### Focus

| ID | Feature | Verdict | In the combined app |
|---|---|---|---|
| EF1 | Start, pause, resume, done, with no plan needed | Keep | On Study Director's engine |
| EF2 | Reset | Change | Named "Discard this session", with Undo |
| EF3 | Focus and rest lengths, presets, ±5 on the stage | Keep | |
| EF4 | Overtime or auto-finish; auto-start rest | Keep | Part of the behaviour settings |
| EF5 | Partial blocks, 80% for a full one | Keep | |
| EF6 | Two-tap Done while running, two-tap delete | Change | One tap, with Undo |
| EF7 | Claiming the next matching untimed block on Start | Keep | |
| EF8 | Rest screen, take rest at any time, rest on the Dayline | Merge | Also used for Pomodoro breaks |
| EF9 | Rest rituals: switch, shuffle, did it, own list | Keep | |
| EF10 | Rating the last block during rest, and turning that off | Keep | |
| EF11 | Zen, session veil, living atmosphere | Keep | In every skin |
| EF12 | Dayline: stream or list, hours shown, key, energy tide, point markers | Keep | |
| EF13 | Daily floor, one-day adjustment, locking | Change | Counts focus rounds, or minutes |
| EF14 | Seven-day ledger | Keep | |
| EF15 | Recovery sprint (10 or 15 minutes), its three calming steps, and fresh starts | Keep | |
| EF16 | Quick log for untimed work | Keep | Also the editor on any day |
| EF17 | Goal strip, area chips, one-line intent | Keep | |
| EF18 | Restoring the timer after a reload | Merge | Now also when paused |
| EF19 | Today's numbers: blocks, minutes focused, minutes standing, bonus blocks past the floor | Keep | Blocks become rounds |
| EF20 | The time shown in the browser tab and in a small pill on other screens | Keep | |
| EF21 | Posture following the area's default when it is chosen | Keep | |
| EF22 | On the goal strip: days to the target, current phase, this week's track days, resume date | Keep | |

### Goals, rhythm and personal touches

| ID | Feature | Verdict | In the combined app |
|---|---|---|---|
| EG1 | Goals and tracks as different kinds | Keep | |
| EG2 | One main goal and up to two companion tracks active | Keep | |
| EG3 | Planned, active, paused, completed, retired; restore, delete | Keep | |
| EG4 | Warm pause: resume date, where I left off, last note | Keep | |
| EG5 | Phases for goals | Keep | |
| EG6 | Track cycles, weekly targets, closing summary | Keep | |
| EG7 | Completion summary and archive | Keep | |
| EG8 | Accents, dates, subtitle | Keep | |
| EG9 | Domains: add, rename, archive, restore, default posture | Merge | Become areas |
| EG10 | Goal notes | Keep | |
| EG11 | Changing a goal into a track, or back | Keep | |
| ER1 | Floor by blocks or minutes; explicit or relative | Keep | |
| ER2 | Weekly rhythm | Keep | |
| ER3 | Rhythm seasons | Keep | |
| ER4 | Dayline hours, day start, presets | Merge | 04:00 is the default start |
| ET1 | Posture | Keep | In the collapsible panel |
| ET2 | Nap guard and energy boost | Keep | In the collapsible panel |
| ET3 | Environment checklist, own list, two presets | Keep | In the collapsible panel |
| ET4 | Panel open, closed or automatic; each part on or off | Keep | |
| ET5 | Calm or direct voice | Keep | For the study screens; safety messages stay plain |
| ET6 | Grayscale, day and night | Keep | A setting over any skin |
| ET7 | Text size | Merge | With Study Director's font size |

### Notes, Insights, settings and the app itself

| ID | Feature | Verdict | In the combined app |
|---|---|---|---|
| EN1 | Notes drawer: scratchpad, domain, diary | Merge | Same drawer, Study Director's editor |
| EN2 | Diary by date, with jumps to written days | Keep | |
| EN3 | Time stamp; moving scratchpad text to an area | Keep | |
| EN4 | Markdown export of one note or all | Merge | With Study Director's export |
| EN5 | Notes search | Merge | Study Director's |
| EI1 | Time by goal, track and area | Merge | Into Areas |
| EI2 | Consistency heatmap, floor hit rate, streaks | Keep | |
| EI3 | Usual range and weekly recap | Keep | |
| EI4 | Focus by hour and weekday, energy tide | Merge | Into Study Dynamics |
| EI5 | Focus quality from block ratings | Keep | |
| EI6 | Planned against actual | Merge | With Study Director's |
| EI7 | Habit patterns: posture, nap, cues | Keep | |
| EI8 | Areas needing attention | Merge | Into Areas |
| EI9 | Recent headlines | Keep | |
| EI10 | One-sentence summary of the period | Merge | Into Coach |
| EI11 | Alignment: share of time on the active goal and its tracks | Keep | In Areas |
| EI12 | Mix of timed, logged, recovery and partial blocks | Keep | In Execution |
| EI13 | Quality by posture, nap, area, kind and best hour | Keep | With EI5 |
| EI14 | Planned blocks kept to, average start shift, rest minutes | Merge | Into Execution |
| EI15 | Ranges of 7, 30, 90 days and all; opening a day in Plan | Merge | One range control |
| EX1 | CSV export of sessions, safe for spreadsheets | Keep | |
| EX2 | JSON backup and restore | Merge | Study Director's backup |
| EX3 | Chime, wake lock, recovery of sound after interruption | Merge | Study Director's sounds |
| EX4 | Keyboard shortcuts: Space, D, R, F, N, Esc | Keep | |
| EX5 | App shortcuts, back and forward, install, update when ready | Merge | |
| EX6 | Read-only protection for newer data | Merge | Study Director's |
| EX7 | Guide | Merge | One guide, rewritten |

## Study Director

### Plan and Execute

| ID | Feature | Verdict | In the combined app |
|---|---|---|---|
| SP1 | Composer and its format | Keep | Adds untimed rows and an optional goal |
| SP2 | Saved plans: name, use, update, rename, default, delete | Change | Templates; saved from any day |
| SP3 | Draft, Apply, Edit, Cancel | Drop | See the list above |
| SP4 | Rows: add, remove, reorder, times follow | Merge | Dragging on the day sheet |
| SP5 | Work, support and fixed blocks | Keep | |
| SP6 | Measure and target | Keep | Optional, under "More" |
| SP7 | Quote of the day | Merge | The day's line |
| SP8 | Now marker, live progress on the board | Merge | On the Dayline and day sheet |
| SP9 | Totals for the plan: hours, finished, remaining | Keep | Day sheet footer |
| SP10 | Warnings for gaps and overlaps | Change | Overlaps are shown, not refused; gaps are not a warning |
| SE1 | Timer: pause, resume, overtime, clock-change safety | Keep | The engine for everything |
| SE2 | Pause records with times and causes | Keep | |
| SE3 | Away-time question: focus, break, split, ignore | Change | Counts up to the block's length by itself; one quiet line instead of a dialog |
| SE4 | Starting blocks at their time | Change | In the Structured preset |
| SE5 | Fixed blocks stopping the timer | Change | In the Structured preset; a reminder otherwise |
| SE6 | Finish and go to the next block | Change | In the Structured preset |
| SE7 | Skip block | Keep | |
| SE8 | Pomodoro nudge, focus and break lengths, on or off | Merge | One rhythm, one rest screen |
| SE9 | Practice Pacer: simple, paper plan, cues, undo, restart | Keep | In any running work block |
| SE10 | Progress: done of total, or percent | Keep | Shown when there is a target |
| SE11 | Alignment with the schedule | Change | Seen on the Dayline, no separate panel |
| SE12 | Push the remaining plan later | Merge | "Fit the rest of my day" |
| SE13 | Jump to scheduled, start full, use remaining time | Drop | See the list above |
| SE14 | Unfinished note | Drop | See the list above |
| SE15 | Notes beside the timer, linked notes, support note | Keep | The drawer can be pinned; Support Activities becomes an area |
| SE16 | Suspend, Finish, Reset, Restore | Drop | See the list above |
| SE17 | Continue Here and one running device | Keep | For a block, not a day |
| SE18 | Keep the screen awake, full screen | Keep | |
| SE19 | Today's focus and this block's focus, live | Keep | |
| SE20 | Notes of parent areas shown under a block's note | Keep | In the drawer |
| SE21 | Next block's name while one runs | Keep | In Structured, and on the Dayline |
| SE22 | Header clock and date | Keep | In skins that show it |
| SE23 | Pop-up news held back while a work block runs | Keep | |

### Review and Library

| ID | Feature | Verdict | In the combined app |
|---|---|---|---|
| SV1 | Day summary and block outcomes | Change | One quiet line in the day sheet; detail in Insights |
| SV2 | Correcting a block's progress | Merge | The editor |
| SV3 | Daily reflection, for any date | Merge | The diary |
| SV4 | Day rating | Keep | Day sheet |
| SV5 | Practice Pacer runs, deleting one | Keep | On the past block |
| SV6 | Copy report, choosing its contents | Keep | Day sheet menu |
| SV7 | Save Today, Save Reflection | Drop | See the list above |
| SV8 | Where a completion came from: units, percent, time estimate, finished, skipped | Keep | See the blueprint, §4 |
| SL1 | Saved Days list, filters, open a day | Change | Calendar and search |
| SL2 | Notes: tree, move, rename, merge, tags, links, linked bar | Keep | The Notes place |
| SL3 | Images, audio, PDFs, full view, attachment library | Keep | |
| SL4 | Import, export, print, earlier versions, Recently deleted | Keep | |
| SL5 | Clear Library, by kind | Keep | In Data |
| SL6 | Choosing several notes and exporting them | Keep | |
| SL7 | Sorting notes, resizing the list, notes not yet written | Keep | |
| SL8 | Files: search, rename, where used, removing references, separate export and import | Keep | In Data |
| SL9 | Reflections for past dates without study | Merge | Diary entries for any date |

### Insights, data and the app itself

| ID | Feature | Verdict | In the combined app |
|---|---|---|---|
| SI1 | Coach, Performance, Output, Execution, Areas, Study Dynamics, Analytics Lab | Keep | Reading the new records; see "What Insights needs" |
| SI2 | Practice Pacing | Keep | |
| SI3 | Time windows, sample data | Keep | |
| SI4 | Study streak | Merge | Beside the floor streak: any study, and floor met, stay two different counts |
| SX1 | Google Drive and Device Folder backup, Version History | Keep | |
| SX2 | Backup file, combine, add missing, replace, single-note restore | Keep | |
| SX3 | Encryption password | Keep | |
| SX4 | Kept versions to review | Change | Notes mostly; small edits no longer ask |
| SX5 | Sync status, Recent, diagnostics, storage checks | Keep | |
| SX6 | Profiles, first start, device names | Keep | |
| SX7 | Skins and themes | Keep | Ekagra Patta's look is added |
| SX8 | App sounds, device notifications | Keep | |
| SX9 | Guide and its starter plans, legal pages | Change | Starter plans become templates |
| SX10 | Install, offline use, safe update | Keep | |
| SX11 | Detecting cleared browser data, emergency copies, recovery after an interrupted restore | Keep | |
| SX12 | Data from a newer version kept aside and shown | Keep | |

## What Insights needs

Insights and the statistics have no buttons of their own, so they are listed by what they read. If the new records lacked any of this, the finding would disappear without an error.

| Finding | App | Needs |
|---|---|---|
| Completion, output stability, weekly rhythm, calendar heatmap | Study Director | Progress with its source; unknown kept apart from zero |
| Planned against tracked time | Both | Plan, focus time |
| Schedule movement, plan kept to, start shift | Both | Original plan and the final plan |
| Start delay, time of day, energy tide, best hour | Both | Actual start with time zone |
| Order in the day: where it breaks down, after a strong or missed block | Study Director | Planned order, outcome |
| Focus friction and interruptions | Study Director | Pauses, rests and away time kept apart |
| Break discipline: accepted, returned on time, overrun | Study Director | Rests with planned length and the nudge's time |
| Area balance, coverage gaps, areas needing attention | Both | Area with its parents, last studied |
| Support and fixed time | Study Director | Block type |
| Quality against completion | Study Director | Day rating |
| Quality by area, posture, nap and hour | Ekagra Patta | Block rating, posture, nap-free |
| Practice pace, slippage, margins, segments | Study Director | Pacer runs with units, plan and segments |
| Study dynamics, workload and forecast | Study Director | A long run of days, unchanged by later settings |
| Floor hit rate, floor streak, heatmap, usual range, weekday profile | Ekagra Patta | The day's locked floor, unit and round length |
| Habit patterns | Ekagra Patta | Nap-free and cues ticked for each day |
| Track weeks, goal and cycle summaries | Ekagra Patta | The block's own goal |

Two rules follow. Spontaneous blocks have no plan, so they are left out of planned-against-actual and schedule findings, never counted as unplanned failures. And days with no plan are ordinary days, not missing ones.

## Stored fields

Every field either app stores for the person, and where it goes. A field missing here would be data lost in the conversion.

### Study Director

| Stored now | New home |
|---|---|
| Saved Day: `date` | day key |
| `savedAt` `updatedAt` `sourceRevision` `recordKind` | Not carried; replaced by the record's own bookkeeping |
| `quote` | day: the line |
| `reflection` | note: diary |
| `studyQuality` | day: rating |
| `carryForwardDraft` | note: diary, under its own heading |
| `realTimeSnapshot` | Dropped; can be worked out |
| Schedule row: `id` `start` `duration` `name` `kind` `area` `measure` `target` | block: ID, original plan, intent, type, area, target |
| Result: `adjustedStart` | block: plan, with `start` kept as the original |
| `completion` `completionSource` `done` `total` | block: progress |
| `doneFlag` `skipped` | block: outcome |
| `actualSeconds` `actualStart` `actualEnd` | sitting |
| `actualStartLocalMinute` `actualStartUtcOffsetMinutes` `actualStartTimeZone` | sitting: zone |
| `pauseEvents`: `startedAt` `endedAt` `seconds` `type` | sitting: pause, rest or away segments, by type |
| `plannedSeconds` `cueIssuedAt` | sitting: rest's planned length and nudge time |
| `sessionCount` | sitting: kept as a note on the converted summary |
| Practice run: `taskId` `targetMs` `unitMs` `partial` `totalUnits` `sessionTargetMs` `unitPlan` | pacerRun |
| Note: `key` `label` `text` `links` | note, and area name where it is one |
| Saved plan: `label` `scheduleText`, and which is default | template |
| Preferences: `studentName` | profile |
| `theme` `presentation` `fontScale` `practiceCueMode` `practiceTargetMs` `nudge` | setting |
| Attachments and their references | attachment |

### Ekagra Patta

| Stored now | New home |
|---|---|
| Day: `dayMode` `floorPinned` `floorLocked` `napFree` `headline` `friction` | day |
| Block: `goalId` `domainId` `intent` `posture` `plannedMin` `plannedStartMin` `bucket` `rating` | block |
| `state` `kind` | Worked out; rests become sittings |
| `startAt` `endAt` `actualMin` `source` | sitting |
| `ref` | Dropped; nothing in the app sets it |
| Goal: `name` `accentToken` `status` `sortOrder` `createdAt` `startDate` `targetDate` `tentative` `closedAt` | goal |
| `pauseState`: `pausedAt` `resumeDate` `note` | goal: pause details |
| `phases`: `focusNote` and dates | goal: phases |
| `cycles`: `weeklyTargetDays` `weeklyTargetBlocks` and dates | goal: cycles |
| `pattaSnapshot`: `totalMinutes` `totalBlocks` `activeDays` `peakHour` `topDomains` `reflection` | goal or cycle: closing summary, unchanged |
| `domains`: `defaultPosture` `archived` | area, linked to the goal |
| Event: `title` `timeMode` `startMin` `endMin` `endDate` `recurrence` `freq` `interval` `byWeekday` `until` `exDates` `externalUid` `sourceTag` | event |
| Seasons and default rhythm: `unit` `modeCalc` `modes` `offsets` `week` | season, setting |
| Config: `dayWindow` `dayCutoffMin` `focusMin` `restMin` `autoRest` `timerEndBehavior` `floorUnit` `defaultRhythm` `seasons` `restActivities` `restRatingPrompt` `voice` `frictionRules` | setting |
| Current `activeGoalContextId` `activeDomainId` | setting |
| On this device: `lastBackupAt` `intentText` `lastRestIdx` | Stay on the device; not in its backup |
| Device: `theme` `grayscale` `textScale` `chime` `railState` `railModules` `designCraft` | setting; not in its backup, so set again by hand |
| Notes: `scratch` `domain` `goal` `diary` | note |

## Coverage check

Checked by script against the code, in four parts: Study Director's named actions, its other controls, Ekagra Patta's action functions and its controls. Insights and stored data are covered by the two sections above.

### Study Director: `data-action`, `data-input`, `data-change`, `data-blur`

| Row | Names |
|---|---|
| SP1 | `apply-schedule` `schedule-draft` |
| SP2 | `load-default` |
| SP3 | `edit-plan` `confirm-plan-edit` `cancel-plan-edit` `clear-schedule-draft` |
| SP7 | `quote` |
| SE1 | `toggle-pause` |
| SE3 | `gap-focus` `gap-break` `gap-split` `gap-apply` `gap-ignore` |
| SE6 | `mark-done` |
| SE7 | `skip-task` |
| SE8 | `toggle-pomodoro` `take-pomodoro-break` `close-nudge` |
| SE9 | `practice-mode` `practice-setup` `practice-total-toggle` `practice-cue-toggle` `practice-start` `practice-toggle` `practice-next` `practice-undo` `practice-finish` `practice-reset` `practice-reset-confirm` `practice-reset-cancel` |
| SE10 | `pnote-progress` |
| SE12 | `shift-remaining-day` |
| SE13 | `jump-scheduled-now` `start-scheduled-full` `start-remaining-window` |
| SE14 | `generate-carry-forward` `copy-carry-forward` `close-unfinished-note` `unfinished-note` |
| SE15 | `toggle-pnote-info` `open-notes` |
| SE16 | `suspend-session` `finish-session` `reset-session` |
| SE17 | `restore-session` |
| SE18 | `keep-screen-awake` `toggle-fullscreen` |
| SV3 | `save-reflection` `change-reflection-date` |
| SV5 | `practice-delete-run` |
| SV6 | `copy-review` `toggle-copy-report-menu` `reset-copy-report` |
| SV7 | `save-day` |
| SL1 | `render-library` `load-more-library` `open-library-day` |
| SL5 | `clear-library` |
| SX1 | `backup-now` `connect-drive-backup` `cancel-drive-backup` `disconnect-drive-backup` `connect-device-backup` `cancel-device-backup` `disconnect-device-backup` `open-version-history` `close-version-history` `refresh-version-history` `cancel-version-history-operation` `recover-managed-version` `remove-managed-version` `toggle-backup-settings` `toggle-backup-info` `close-drive-connect` |
| SX2 | `export-backup` `pick-import-file` `import-backup` `cancel-standalone-import` `compare-managed-note` |
| SX3 | `backup-protection` |
| SX4 | `review-kept-versions` |
| SX5 | `sync-status-action` `sync-now` `retry` `recent-more` `recent-action` `clear-recent` `copy-backup-diagnostics` `recheck-device-integrity` `recheck-drive-integrity` `protect-local-data` `dismiss-storage-warning` |
| SX6 | `open-profile` `close-profile` `add-profile` `rename-profile` `delete-profile` `switch-profile` `profile-drive` `profile-name` `first-start-continue` `first-start-drive` `first-start-skip` `first-start-password` |
| SX7 | `set-presentation` `set-theme` `toggle-display-tools` `font-larger` `font-smaller` `font-reset` |
| SX8 | `sound-mode` `test-sound` `toggle-system-alerts` `test-system-alert` |
| SX10 | `apply-pwa-update` `check-unsupported-update` `install-notice-action` `dismiss-install-notice` |

### Study Director: controls without a named action

`*` stands for the rest of the name.

| Row | Controls |
|---|---|
| Screens | `tab-*` `library-tab-*` `execute-open-plan` |
| SP1 | "Composer" "Format" "Plan field help" |
| SP2 | `saved-plan-*` "Save current draft" |
| SE3 | `gap-focus-min` |
| SE8 | `ns-*` |
| SE9 | "Format examples" |
| SE15 | `pn-extra` |
| SV1 | "Execution details" |
| SV4 | "* out of 5" "Clear study quality rating" |
| SL2 | `library-note-add` `library-notes-info` `library-notes-search` |
| SL4 | `library-note-import*` `library-notes-trash-toggle` |
| SL5 | `library-clear-*` |
| SL6 | `library-note-select*` `library-note-export` |
| SL7 | `library-notes-sort` |
| SL8 | `attachment-*` "Files" |
| SL9 | `library-diary-add` |
| SX1 | "Advanced" |
| SX6 | `first-start-*` |

Six folding headings have no name in the code: Adjust Plan (SE12, SE13), Today's Blocks (SV1), Unfinished Note (SE14), Diary (SL9), Backup model (SX1) and Saved plans (SP2).

### Ekagra Patta: exported functions of `13a` to `13e`

| Row | Names |
|---|---|
| EP1 | `setPlanMode` `selectPlanDate` `openPlanForDate` `shiftPlanPeriod` `jumpPlanToday` `togglePlanTools` |
| EP2 | `setPlanDayTab` `expandPlanStudioWindow` |
| EP3 | `togglePlanHorizon` `setPlanHorizonMonths` |
| EP4 | `openCalendarEventEditor` `closeCalendarEventEditor` `saveCalendarEvent` `deleteCalendarEvent` `setPlanEventTimeMode` `togglePlanEvtMore` `inspectDaylinePointMarker` |
| EP5 | `skipCalendarEventOccurrence` |
| EP6 | `importIcsText` `importPlanIcsFile` `removeIcsFeed` `exportPlanIcs` |
| EP7 | `openPlanSketchEditor` `closePlanSketchEditor` `savePlanSketch` `setPlanSketchKind` `openDaylineComposer` `closeDaylineComposer` `saveDaylineSketch` `setDaylineComposerKind` `upsertPlannedBlock` |
| EP8 | `movePlannedBlock` `resizePlannedBlock` `movePlanDateBlock` `resizePlanDateBlock` `nudgePlannedBlock` `pinUnscheduledBlock` `deletePlannedBlock` `removePlannedBlock` `removePlanDateBlock` |
| EP9 | `shiftPassedSketchForward` |
| EP10 | `fillOpenPocketWithBlocks` |
| EP11 | `loadPlannedBlockIntoFocus` |
| EP12 | `setPlanStampMode` `setDateDayMode` `togglePlanRhythmPicker` |
| EP13 | `saveDayHeadlineText` |
| EP14 | `handleSessionDeleteClick` |
| EF4 | `setAutoRest` |
| EF8 | `removeRestBlock` |
| EF9 | `mutateRestActivities` `addRestRitualFromSettings` `saveRestRitualEdit` `deleteRestActivity` `resetRestActivitiesToDefault` |
| EF10 | `setSessionRating` `setRestRatingPrompt` |
| EF11 | `setFocusMode` `setDesignCraft` |
| EF12 | `setDaylineMode` |
| EF13 | `adjustFloor` `resetTodayFloorPin` |
| EF15 | `openRecoveryModal` |
| EF16 | `openManualLogModal` `saveManualLog` |
| EF17 | `selectDomain` `setIntentText` |
| EG1 | `createGoalFromModal` `setSelectedGoalKind` `openGoalManager` |
| EG2 | `toggleCompanionTrack` `activateGoal` `applyGoalActivationInState` |
| EG3 | `setSelectedGoalPlanned` `archiveSelectedGoal` `restoreSelectedGoal` `deleteSelectedGoal` |
| EG4 | `toggleGoalPausePanel` `pauseSelectedGoal` `resumeGoalFromPlan` `openGoalLastDomainNote` |
| EG5 | `openGoalPhaseEditor` `closeGoalPhaseEditor` `saveGoalPhase` `deleteGoalPhase` |
| EG6 | `openTrackCycleEditor` `closeTrackCycleEditor` `saveTrackCycle` `openCloseTrackCyclePanel` `closeTrackCycle` `deleteTrackCycle` |
| EG7 | `toggleGoalCompletePanel` `completeSelectedGoal` `setGoalManagerView` |
| EG8 | `setSelectedGoalAccent` `saveSelectedGoalDetails` |
| EG9 | `addDomainToSelectedGoal` `focusDomainRenameBtn` `saveDomainRename` `archiveDomain` `restoreDomain` `toggleDomainPosture` |
| ER1 | `setFloorUnit` `setFloorModeCalc` `stepDefaultFloorMode` |
| ER2 | `cycleDefaultWeekdayMode` `resetDefaultWeekRhythm` |
| ER3 | `openRhythmSeasonForm` `cloneCurrentRhythmIntoSeasonForm` `closeRhythmSeasonForm` `setSeasonDraftUnit` `setSeasonDraftModeCalc` `stepSeasonDraftMode` `setSeasonDraftCustomWeek` `cycleSeasonDraftWeekday` `saveRhythmSeason` `deleteRhythmSeason` |
| ER4 | `setDayRhythm` `applyDayRhythmPreset` |
| ET1 | `setPosture` |
| ET2 | `toggleNapFree` |
| ET3 | `toggleFrictionRule` `mutateFrictionRules` `addCueItemFromSettings` `saveCueEdit` `deleteFrictionRule` `applyFrictionPreset` |
| ET4 | `setRailState` `toggleRailExpanded` `setRailModule` |
| ET5 | `setAppVoice` |
| ET6 | `toggleTheme` `toggleGrayscale` |
| ET7 | `setTextScale` `stepTextScale` |
| EN1 | `openNotesDrawer` `setNotesTab` `saveActiveNoteDraft` |
| EN2 | `setDiaryDate` `shiftDiaryDate` `openDiaryForDate` |
| EN3 | `insertScratchStamp` `moveScratchToActiveDomain` |
| EN4 | `exportCurrentNoteMd` `buildAllNotesMarkdown` `exportAllNotesMd` |
| EN5 | `toggleNotesSearch` |
| EX1 | `buildCsvExport` `exportCsv` |
| EX2 | `openDataModal` `toggleDataPasteDrawer` `triggerBackupImportFile` `recordBackupTimestamp` `buildBackupPayload` `exportBackup` `copyBackupJson` `hasEkagraBackupSignature` `applyBackupJsonText` `importBackup` |
| EX3 | `toggleChime` |
| EX6 | `ensureWritable` |
| EX7 | `openSettingsModal` `setSettingsTab` |

Shared plumbing with no feature of its own: `getOpenModal` `openModal` `closeModal` `hasPendingRemoteSync` `clearPendingRemoteSync` `flushPendingRemoteSync` `maybeApplyRemoteSync` `swapListItem` `toggleSettingsAccordion` `startSettingsRowEdit` `cancelSettingsRowEdit` `deleteSettingsRowAndFocus` `focusMovedRowControl`.

### Ekagra Patta: controls on the page

| Row | Controls |
|---|---|
| Screens | `nav-tab-*` `btn-close-*` `plan-live-pill` `insights-live-pill` `btn-dayline-open-plan` |
| EP1 | `btn-plan-prev` `btn-plan-today` `btn-plan-next` `btn-plan-month` `btn-plan-week` `btn-plan-tools` |
| EP2 | `plan-studio-window` `btn-plan-studio-*` |
| EP3 | `btn-plan-horizon-toggle` |
| EP4 | `plan-evt-*` `btn-plan-evt-*` |
| EP6 | `btn-plan-ics-*` `input-plan-ics-file` |
| EP7 | `plan-sk-*` `btn-plan-sk-*` `dl-*` `btn-dl-*` `btn-dayline-plan` |
| EP13 | `input-day-headline` |
| EF1 | `btn-start-pause` `btn-focus-done` `btn-rest-start-pause` `btn-rest-done` |
| EF2 | `btn-reset` `btn-rest-reset` |
| EF3 | `btn-toggle-intervals` `btn-focus-dec` `input-focus-min` `btn-focus-inc` `btn-rest-dec` `input-rest-min` `btn-rest-inc` `btn-nudge-*` `btn-rest-nudge-*` |
| EF4 | `btn-end-*` `chk-auto-rest` |
| EF8 | `btn-take-rest` `btn-back-to-focus` |
| EF9 | `btn-toggle-rest-list` `btn-shuffle-rest` `btn-stage-edit-rituals` `chk-rest-done` `btn-toggle-settings-rituals` `btn-rituals-*` `settings-ritual-*` |
| EF10 | `chk-rest-rating-prompt` |
| EF11 | `btn-focus-mode` |
| EF12 | `btn-dayline-stream` `btn-dayline-list` `btn-dayline-window` `btn-dayline-legend` |
| EF13 | `btn-floor-reset-today` `btn-floor-dec` `btn-floor-inc` |
| EF15 | `btn-open-recovery` `input-recovery-intent` `btn-launch-*` |
| EF16 | `btn-open-manual-log` `ml-*` `btn-ml-*` |
| EF17 | `input-intent` `btn-stage-edit-domains` |
| EG1 | `btn-manage-goals` `btn-gm-new` `gm-new-*` `btn-gm-create-*` `gm-edit-*` `btn-gm-save` |
| EG2 | `btn-gm-activate` `btn-gm-companion` |
| EG3 | `btn-gm-plan` `btn-gm-archive` `btn-gm-restore` `btn-gm-delete` |
| EG4 | `btn-gm-pause*` `gm-pause-*` `btn-gm-open-last-note` |
| EG5 | `btn-gm-phase-*` `gm-phase-*` |
| EG6 | `btn-gm-cycle-*` `gm-cycle-*` |
| EG7 | `btn-gm-complete*` `gm-complete-*` `btn-gm-view-*` |
| EG9 | `gm-add-domain-input` `btn-gm-add-*` |
| ER1 | `btn-open-floor-rhythm` `btn-floor-unit-*` `btn-mode-calc-*` |
| ER2 | `btn-reset-week-rhythm` |
| ER3 | `btn-season-*` `season-*` `chk-season-custom-week` `btn-toggle-settings-seasons` `btn-plan-tools-season` `btn-plan-horizon-season` |
| ER4 | `settings-day-*` |
| ET1 | `btn-posture-*` |
| ET2 | `btn-toggle-nap` `btn-toggle-groggy` |
| ET3 | `btn-friction-toggle` `btn-toggle-settings-cues` `btn-cues-*` `settings-cue-*` |
| ET4 | `btn-rail-*` `chk-mod-*` |
| ET5 | `btn-voice-*` |
| ET6 | `btn-theme` `btn-grayscale` |
| ET7 | `btn-text-scale-*` |
| EN1 | `btn-open-notes` `tab-notes-*` `btn-notes-jump-active` `notes-domain-select` `notes-textarea` |
| EN2 | `btn-notes-diary-*` `notes-diary-date` |
| EN3 | `btn-notes-stamp` `btn-notes-move` |
| EN4 | `btn-notes-export-*` |
| EN5 | `btn-notes-search` `notes-search-input` |
| EI1 | `ins-dom-scope-*` |
| EI2 | `ins-heat-*` |
| EI4 | `ins-rhy-*` |
| EI15 | `btn-ins-open-plan` |
| EX1 | `btn-export-csv` |
| EX2 | `btn-open-data` `btn-export` `btn-import` `btn-copy-json` `btn-paste-*` `input-paste-backup` `input-import-file` |
| EX3 | `btn-sound` |
| EX5 | `btn-install-pwa` `btn-pwa-update` |
| EX7 | `btn-open-settings` `btn-open-guide` `tab-settings-*` |

Another 41 have no name in the code because they are choices inside these: day modes to stamp (EP12), horizon months (EP3), weekdays to repeat on (EP5), block lengths (EP7), Insights ranges (EI15), accents (EG8), recovery steps (EF15), day presets (ER4), and atmosphere and veil (EF11).

### What this check cannot show

It proves that every control, action, stored field and Insights input found in the code has a place. It does not prove that the new version behaves the same. Each step of the build has to test that, row by row.
