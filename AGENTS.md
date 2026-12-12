# Instructions for AI agents

Study Director is a local-first study planning PWA. The owner's current instructions override repository guidance. Continue this programme only on `ts-exp`; preserve `TS-Conversion` and main.

## Delegated implementation

The owner may assign any person or model to implement a pass. Do not delegate implementation to other models or coding subagents. The planning assistant owns overall strategy, design/process and independent audits at phase ends (not after every pass); the owner may request an interim audit and authorize corrections. An audit checks recorded closure against source and behavior, revises strategy or pass boundaries when evidence warrants, and reconciles the record. The implementor owns local planning, objective reconciliation, targeted QA and corrections; no planner sign-off is needed between passes.

Use one coherent, end-to-end outcome per bounded pass, including owned callers and host wiring. The phase register is a roadmap, not a fixed session count. Set the next pass's scope in the existing worklog before editing; adjust boundaries when dependencies justify it. Avoid both whole-host rewrites and tiny file-only passes. On “continue”, finish the open pass; if it is closed, take the next bounded outcome. Complete ordinary fixes and checks without asking for permission again. Ask only when missing information or a genuinely consequential scope/design choice cannot be resolved from the instructions and source.

At a phase end, reconcile its objectives and leave a concise audit handoff in the execution record (baseline and final commit, intentional behavior changes, verification, unresolved limits). `VERIFIED — TARGETED` means implementor verification, not independent audit or full certification.

## Executor judgment across phases

Start with the user outcome, the failure that would invalidate it and the evidence that can distinguish success from failure. Preserve explicit owner decisions, data integrity, strictness, approved budgets and phase exit criteria. Within the authorized pass the executor chooses file boundaries, order of independent tasks, test layer, fixtures and tooling. Fold related checks together, split work around a genuine dependency, or substitute stronger evidence when this improves fidelity or cost. Respect an explicit instruction to stop after one pass.

Use the least expensive check that can actually expose the failure. A hand-calculated timeline can verify timer arithmetic. A restart is needed to verify recovery across a restart. One end-to-end run may support several objectives when each has a distinct observable result. Reuse evidence with its SHA, inputs and applicability. Record a consequential adaptation and its effect in the existing execution record. Routine implementation choices need no new approval. Bring material changes to product behavior, accepted risk, scope or release criteria to the owner with the competing outcomes.

## Priorities and boundaries

1. **Complete strict TypeScript conversion**, including callers and host wiring. Code must be clear, lean, efficient and reliable. Prefer simple explicit designs; no renamed-only implementations, permissive facades, casual `any`, blanket casts/suppressions or weakened gates.
2. **Fix evident bugs and make justified local improvements** encountered in converted surfaces. Explain intentional behavior changes and preserve other behavior. Do not turn conversion into an unrelated redesign or bug hunt. Defects preventing the objective working correctly belong in the pass.
3. **Strengthen relevant tests** where useful, especially for fixes. Necessary verification is part of completion; optional test expansion must not displace conversion. **In Phase 6 the test-suite objectives are the work itself:** converting a test and meeting its [Phase 6 objectives](docs/typescript/PHASE-6.md) (behavior instead of source text, failure-domain grouping, measured cost) are one outcome, within the scope due before SDVC1 ([D-19](docs/typescript/DECISIONS.md)). Never type a check that is due for replacement.

Use native DOM/event types and actual provider assignability checks. Preserve initialization order when extracting closures: providers declared later must remain deferred. A typed port calling unchecked feature behavior does not complete conversion; host files keep only thin composition. Test critical transitions with failed writes and committed writes whose verification fails, preserving newer successors. Recheck transition/editor identity after asynchronous work before publishing completion or UI feedback, including save-lane callbacks. Rollback and cleanup must match the operation's own identity/revision; never adopt a newer revision to authorize undoing it.

Keep one current canonical topology with validation, integrity and recovery intact; no historical migration/compatibility code. `vendor/wordgard/**` is immutable; our editor/adapters may change.

## Five-step procedure

1. **Audit:** confirm branch, HEAD, remote and local edits; read the [current record](TS-CONVERSION-EXECUTION.md), the current phase's objectives ([Phase 6](docs/typescript/PHASE-6.md)), affected source, callers and tests. Consult other docs as needed. Name the complete outcome and invariants before editing.
2. **Analyze:** choose the simplest sound design and coherent scope, including integration and failure paths. Tracked units are not mandatory separate sessions; combine related units when that reduces overhead without obscuring completion.
3. **Implement:** finish the agreed scope end to end, including necessary fixes. Distinguish typing from intentional behavior changes. Continue through ordinary failures; do not stop because a useful subset works.
4. **Verify objectives.** Trace each agreed outcome through its shipped entry point, source and callers. Compare behavior-sensitive paths with the pre-conversion JavaScript and explain any intentional difference. Choose a check that would fail if the old bug or a plausible regression were present. Verify that the feature implementation and its callers are strictly checked. Repair gaps and recheck affected outcomes.
5. **Targeted QA:** run checks appropriate to changed surfaces, add meaningful regression protection and repair failures. Run new/changed witnesses against their real checked owner; browser probes must leave later scenarios' fixtures valid. Rerun only invalidated checks. Close only when all outcomes and required checks pass; otherwise identify the concrete blocker and remaining work. Full certification belongs to Phase 7.

In the existing execution record, tie each closure claim to the code commit and a reproducible command with its observed result or a hosted run link. One check can support several outcomes. Identify which checks ran locally or in hosted CI and which results came from an earlier commit. For carried-forward evidence, give that commit and confirm the relevant code and checks still apply. Label source-only conclusions, simulated providers and untested device paths where they limit the claim.

Keep the original agreed scope visible. If a required outcome or check remains open, record the pass as partial, identify what passed, failed or was skipped, and name the concrete remaining work. Report an inaccessible source, chat or run when it affects a conclusion.

## Efficient batch cadence

Spend effort on outcomes, not ceremony (owner, 2026-12-12). For batched work such as a Phase 6 area:

- **Verification tiers.** While working: strict types and typed lint (read the exit code, not the first status line), the changed owners, and by id the mutants and ledger proofs whose test or target changed. Before each commit, add the fast suite. Only at batch close: the full permanent-mutant registry, the full ledger replay, the assertion comparison and hosted CI. Never edit a test while a long mutation run that uses it is still running.
- **Classify in bulk; probe only behavior.** Decide checks with an obvious disposition by a rule stated once: host-page composition or other wiring with no harness is `// structural:` (or `// after-sdvc1:` under D-19); bans on retired names or shapes and presence-only pins are retired, naming what replaced them. Break behavior checks in a scratch copy, related ones together, against behavior files only, and write witnesses only for what survives.
- **Commit coherent groups** of a few hours' work, not every step. A checkpoint adds a few lines at most to the execution record; detail lives in commit messages and the check ledger. Compress a batch's entry when it closes and link pinned history.
- **Hosted CI at batch close.** Do not wait for or poll runs mid-batch; the hosted ledger replay covers each push. At close, use the latest commit carrying the batch's code, fix failures, and record intermittents with their run link.
- **Reuse, don't repeat.** Carry evidence forward with its SHA when the relevant code and checks are unchanged, rerun only what a change invalidates, and run long checks in the background while working on.
- **Cut measured cost at its cause.** When a profile shows repeated setup dominating, remove the repetition (for example, cache module erasure in a test helper) rather than merging failure domains.

## Lean working memory

Use two pads: one compact active entry in the execution record and one temporary checklist/log index outside the repo. Persist the baseline, objectives, material findings/decisions, actual checks and next action at meaningful changes and before interruption. Commit and push coherent checkpoints on the authorized branch rather than relying on an ephemeral workspace; distinguish checkpoints from verified closure. Aim for under about 40 lines, without omitting necessary evidence.

The execution record opens with the programme scoreboard. `node tests/helpers/programme-metrics.mts` computes its indicators, and a SessionStart hook prints them with the current gate at every start, resume, clear and compaction. Before acting after any of these, reread the gate and objectives and name the objective the next action advances; a conversation summary does not replace them. Report progress to the owner as scoreboard changes tied to a SHA, not as counts of converted files. Refresh the recorded snapshot whenever a batch closes.

One owner per fact: this file owns procedure; execution record owns current state; phase register owns scope; [decisions](docs/typescript/DECISIONS.md) owns policy rationale; product docs own contracts. Link instead of repeating. Replace stale notes and use pinned Git history for detail. No routine extra plans/reports/transcripts or loading entire archives, snapshots, backlog and unrelated source. Update product docs when contracts change.

[Backlog](docs/backlog.md) is incidental-fix context, not assigned investigation. Fix an item if the current pass exposes a supported solution; otherwise leave it parked. Never hide an unresolved obligation when pruning notes.

## Repository safeguards

- Preserve unexplained user edits. Never commit/push to main, rewrite shared history, delete existing branches/tags, or open/merge PRs without authorization. Commit/push this branch within existing authorization and verify publication.
- Ask before changes outside authorized scope to tracked-file deletion, repository settings, workflows, secrets, deployment configuration, release identity or publication/deployment. Do not add approval stops for work already authorized.
- Never commit secrets, personal data/backups, dependencies, generated QA output or `dist`. Never upload private app data.
- Edit authored runtime in `source`, `portable`, `rich-text`; use build scripts for generated bundles. Tooling/tests/contracts have their own source directories. `release.config.mjs` owns release identity; `LICENSE` must match `source/legal/LICENSE.txt`.
- Follow [CONTRIBUTING](CONTRIBUTING.md) for commands and [tests/README](tests/README.md) for runner rules. Run browser tests marked `alone` in isolation; diagnose concurrency failures alone before changing code. Bug fixes need regression protection; data/storage changes need affected-layer checks.
