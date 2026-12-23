# TypeScript conversion — execution record

## Current gate

**P6.2 is open; batch 1 (background) closed at `0ad01c1`, batch 2 (recovery) is in progress and checkpointed at `6f286f4`.** Resume at [Handoff](#handoff). Baselines: application/test `66cffde8`, P6.1 code `a3d6ae22`, corrected runner `b05419ea`. [Measured baseline](docs/typescript/P6-BASELINE.md) · [P6.2 inventory](docs/typescript/P6-BASELINE.tsv) · [P6.2 handoff](docs/typescript/PHASE-6.md#p62-executor-handoff) · [check ledger](docs/typescript/P6-CHECK-LEDGER.json). Scope due before SDVC1 and what waits until after: [D-19](docs/typescript/DECISIONS.md), [PHASE-6](docs/typescript/PHASE-6.md#before-and-after-sdvc1). Working routine: [AGENTS](AGENTS.md#efficient-batch-cadence). Phase 8 parity target F36 `3dc7787c` (D-16, D-17). Detail before this compaction: [record pinned at `0ad01c1`](https://github.com/oneshubhamt/study-director/blob/0ad01c1/TS-CONVERSION-EXECUTION.md).

## Scoreboard

<!-- scoreboard:start -->
Snapshot at `6f286f4` (batch 2 checkpoint, not a close) from `node tests/helpers/programme-metrics.mts`; timings are from batch 1. The SessionStart hook prints live values.

| Indicator | Baseline `66cffde8` | Now | Objective |
| --- | --- | --- | --- |
| P6.2 areas closed | 0 | 1 of 8 (background) | Every area closed under the definition of done |
| Source-text checks in architecture owners | 1,244 | 1,105 (storage 399) | Data-safety ones replaced by mutant-proven tests before SDVC1; the rest classified |
| …classified | 0 | 134 (41 structural, 93 after SDVC1) | Every remaining check classified |
| …removed with recorded proof | 0 | 107 replaced, 23 retired | Each removal replayable with `mutation.mjs --ledger` |
| Fast-suite / browser files | 170 / 59 | 172 / 59 | Grouped only where measurement shows a clear gain |
| Permanent mutants | 14 | 79 | Each guarded fault proven through its intended assertion |
| Critical-path source anchors | 10 | 9 | Replaced by mutants |
| Converted test paths (P6.2/3/4/5) | — | 111/124, 1/58, 2/44, 0/21 | All converted strictly before SDVC1 |
| Converted assertions vs originals | — | 0 weaker; every unpaired one reviewed | 0 weaker |
| Fast-suite wall time | 111.5 s (2 jobs, 2 CPUs) | about 34 s at `5ff7241`, 36.8 s at `400dcca` (4 CPUs) | Time baseline and current on one machine at each batch close |
| Slowest files | checkpoint 40.7 s, restore 26.6 s | not re-measured | Dominant setup or wait identified before regrouping |
| D1–D7 | D2–D4 present, D7 done | unchanged | New D1, D5, D6 suites after SDVC1 (D-19) |
<!-- scoreboard:end -->

## Handoff

Runtime, tests and docs are checkpointed at `6f286f4`; later commits are record-only unless they say otherwise. Evidence at that commit: a fresh clone passes `npm ci`, build, types and the fast suite; 79/79 permanent mutants killed locally; hosted, all 10 triggered workflows pass, including the [ledger replay](https://github.com/oneshubhamt/study-director/actions/runs/49567370470), [P5.7 browser](https://github.com/oneshubhamt/study-director/actions/runs/49567370439) and [Repository checks](https://github.com/oneshubhamt/study-director/actions/runs/49567370415). P6.1 tooling and P6.2 storage evidence were not triggered there and last passed at `cd7a099`. This is a development checkpoint: Phase 7 certification, physical devices and live Drive are untested, and `main` stays at F36.

**Finish batch 2, in this order:**
1. Two unclassified safety checks in `managed-recovery-contract`; no existing test catches either fault. Both are in `source/core/backup-provider.ts`: (a) maintenance must stop when a foreground publication appears (`assertRepositoryMaintenance`; fault: `if(publications.blocked){` → `if(false){` after `repositoryPublicationSafety(selected)`); (b) deletion must enforce its work allowance (`beginDeletion`; fault: `workBudget.start(PROVIDER_MAINTENANCE_BUDGET_MS)` → `workBudget.start(1e12)`). They need a fixture that runs real maintenance: try the overlap provider in `repository-checkpoint` or `tests/helpers/device-folder-world.mts`. Record each replacement with its proof in the ledger.
2. Convert the browser `restore-session-safety`, adding witnesses for the two `allowDuringRecoveryQuiescence` permissions in the host runtime. They matter only while a study session runs during a note recovery.
3. Replace the `post-restore-record-verification` anchor in `coverage-risk` with a permanent mutant.
4. Fill the recovery area's `tests` in the ledger, time the area before and after, decide grouping, then run the batch-close checks and close.

**Working in parallel.** One agent finishes batch 2; another takes a different area from the ledger's list. Do not split one area. Attachments (`attachment-library-lifecycle`, `attachment-deletion`) overlaps recovery least; repository and sync share `repository-checkpoint` and `backup-provider.ts` with it. Two agents must not push to `ts-exp` at once: the second uses a branch the owner names, cut from `ts-exp`, and merges back when its area closes. Expect conflicts in `P6-CHECK-LEDGER.json`, `mutation.mts`, the `tsconfig.*.json` file lists and this record; keep both sides, then rerun types, the fast suite and the affected proofs. Most targeted workflows run only on `ts-exp`; other branches get `Repository checks` alone, so the hosted ledger and browser evidence comes after the merge back.

## P6.2 · Open

- **Remaining conversions (13):** integration `sync-shared-base`, `repository-checkpoint`, `backup-persistence`, `repository-incremental-preparation`; storage `repository-integrity-state`, `background-gc-reliability`; attachments `attachment-library-lifecycle`, `attachment-deletion`; browser `site-data-clear`, `storage-failure-recovery`, `restore-session-safety`, `session-plan-sync`, `pwa-device-backup`. Witnesses added to the still-JavaScript `repository-checkpoint` become strict with it.
- **Batch 2 · recovery (in progress; base `9df14bc`, checkpoint `6f286f4`).** Contracts `managed-recovery-contract` (72 checks), `backup-recovery-ux-contract` (59), `managed-version-history-contract` (7). `repository-restore`, `restore-assets` and `capture-safety` are converted; the browser `restore-session-safety` remains; regroup the converted `managed-recovery`, `backup-recovery-host`, `cold-start-drive-recovery` and `recovery-takeover` by measurement; replace the `post-restore-record-verification` anchor with a mutant. Later areas: ownership, repository, sync, persistence, attachments, exports.
  - **Done** ([full detail pinned at `6f286f4`](https://github.com/oneshubhamt/study-director/blob/6f286f4/TS-CONVERSION-EXECUTION.md#p62--open)). `backup-recovery-ux-contract` is classified except its two note-recovery permissions, `managed-version-history-contract` fully, `managed-recovery-contract` except two maintenance-safety checks. Rule used: page text, layout, handler wiring, latency, scheduling, I/O reuse and wording are `// after-sdvc1:`; ownership boundaries and module or host composition are `// structural:`.
  - **Conversions**, 0 weaker each: `capture-safety` (31/31 cases), `restore-assets` (10/10; its never-run encrypted branch dropped), `repository-restore`. The comparison reports 5 `repository-restore` originals as unmatched; they were already restated before `30d6d93` and each survives in restated form.
  - **New restore protection:** the safety copy precedes any change; an unreadable maintenance state refuses at once; a renewed marker is waited out for the full window, then refused with local data unchanged; a bring-in whose source obligation cannot be written reports `failed`.
  - **Left:** the four steps under [Handoff](#handoff).
- **Batch 1 · background, closed at `0ad01c1`** (base `5805e62`). All 101 `background-work-contract` checks classified: 84 removed through the ledger (66 replaced, 109 proofs; 18 retired naming their replacement), 17 structural (16 `app.html` compositions pending P6.3's built-app tests, the Device Folder's no-own-jobs rule, Drive's protocol-policy source). `repository-background`, `automatic-provider-backup`, `backup-recovery-host` converted with exact decoders at the VM boundary. Managed-sync gap closed on both sides (mutant `sync-recovery-keeps-managed-sync`). Tooling: ledger reader in `suite-governance`, `mutation.mjs --ledger [ids|--since=]`, hosted `p6-check-ledger.yml`, P6.1 tooling workflow triggered by the runners it calibrates (owner OK), intended-assertion detection past Node-internal frames, `--probe` calibration by id, memory-folder write hold, per-process erasure cache in `readCoreScript`, terser 5.51.4 (GHSA-6jpm-p5cq-9q44). Area cost 1.90 s → 1.27 s (each file alone, mean of 3, same machine); the six files stay separate (merging saves about 0.1 s each and mixes failure domains). Defensive clauses no behavior reaches are noted on their ledger rows. No runtime file changed. Evidence: locally types and typed lint exit 0, fast 172/172, permanent mutants 79/79, full `--ledger` 109/109, comparison 0 weaker; hosted, all 11 workflows pass on `0ad01c1` (for example [Repository checks 48933995348](https://github.com/oneshubhamt/study-director/actions/runs/48933995348), [P5.8 48933995392](https://github.com/oneshubhamt/study-director/actions/runs/48933995392)).
- **Closed earlier in P6.2** (each with its evidence in pinned history):
  - Product defects fixed: ZIP CRC table (`427df386`, generated worker rebuilt at `e6b3d4f`), popup expiry after a clock rollback, pending-review dedup at the wall clock, a same-timestamp link-only restore decision, ownership loss during Active Session reconciliation (`2f624198`), its missing safe-diagnostics label (`aa395a57`).
  - F36 pull-forward S5, S6, P1 (`ec26a41`, `9f73163`). Intentional differences from F36: a cancelled write's caller still gets its own rejection, and the hold keeps the typed post-checkpoint window. `finish-today-save` depends on S1 and moves to P8.3.
  - Continue Here retries once after its sync (`7c6f8b5`, D-17); the shared baseline commits with the verified restore journal (`4f39272`). Intentional change: a refused base aborts the verified mark, which retries without it.
  - Repository checks fail on stale generated bundles (`524f937`, owner-approved).
  - Assertion-strength comparison (D-17): `node tests/helpers/assertion-strength.mts <report.json>` after staging (it reads tracked files) pairs every original assertion; 0 weaker, every unpaired one reviewed.
  - Drift safeguards (D-18): scoreboard, `programme-metrics.mts`, SessionStart hook, batch definition of done.
- **Open quality items** (from the review of the first 102 owners): four divergent `field` readers; fixtures built as untyped literals where production inputs have Node-importable types; 14 fixed sleeps in browser journeys where a condition exists; 1,423 lines over 200 characters (owner style decision); real waits in `drive-security` and `indexeddb-topology-retirement` that tests/README rule 7 forbids unless time is the contract.
- **Open intermittents** (none reproduced locally on the pinned Node): claim-flush "not durably committed while yielding" ([job](https://github.com/oneshubhamt/study-director/actions/runs/46207678519/job/141174017682)); hosted Chromium DevTools-port start-up ([46574467268](https://github.com/oneshubhamt/study-director/actions/runs/46574467268)); checkpoint marker renewal, a short upload making 2 markers ([P5.8 46267613235](https://github.com/oneshubhamt/study-director/actions/runs/46267613235); once locally under 4 jobs, 5/5 alone); `sync-and-profiles` first Drive upload over 60 s ([job](https://github.com/oneshubhamt/study-director/actions/runs/48930606640), test-only `0ba08d8`).
- **Notes.** Node 22 also failed `repository-checkpoint`, `suite-policy` and `exports`; none reproduces on the pinned Node 26.12.1/npm 12.2.1. Five commits `8d1c007`–`1f3d151` carry a wrong `Claude-Session` trailer; pushed history is unchanged.

## P6.1 · Closed

Executor-verified at `a3d6ae22`, corrected at `b05419ea` after independent review (mistyped generated-case family and filters on broad suite commands now rejected). All 80 assigned paths reconciled; every JavaScript implementation entry has a strict TypeScript owner behind its stable `.mjs` entry. Hermetic discovery, failure propagation and repository-clean checks; mutation evidence requires passing controls and the intended assertion; generated cases replay exactly; coverage receipts are provenance-bound and reused by the branch reporter. The rich-text bundle's ceiling is the baseline's exact 78 modules / 116,788 Brotli bytes. Hosted: [tooling 46044461815](https://github.com/oneshubhamt/study-director/actions/runs/46044461815), [correction 46087084181](https://github.com/oneshubhamt/study-director/actions/runs/46087084181). Reproduce on the pinned toolchain: `npm run check:types`, `npm run test:fast`, `npm run test:mutation -- --probe`, `npm run test:mutation`, `npm run test:coverage -- --keep-raw <dir>`, `npm run test:coverage:branches -- --from <dir>`, `npm run test:release`, `npm run test:browser -- pwa`. P6.0's seven reproduced browser failures and three intermittents stay assigned to P6.2–P6.4.

## Programme obligations

- F-001: each feature owns its host callbacks; P5.13 kept thin composition only.
- F-002: Phase 6 owns remaining test/tooling conversion and transitional-reader retirement.
- F-003: targeted/local evidence is not whole-app, hosted or device certification; full QA is Phase 7.
- D-16/D-17: Phase 8 reconciles the whole difference with F36 ([F34–F36 addendum](docs/typescript/PHASE-8-INTAKE.md#f34f36-addendum)); `main` stays at F36 until SDVC1.
- REVIEW-P5: independent final audit after P5.13 against `de4872a`; interim audits do not replace it.
- One current canonical topology with validation and recovery intact; no compatibility layers; vendored Wordgard unchanged.

## Recovery and provenance

Uncommitted work was lost in the 2026-11-12 workspace reset and rebuilt with fresh evidence; the 2026-11-16 resume lost only temporary logs. Commit and push coherent checkpoints. Earlier history: [Preparation/Phase 4](docs/typescript/HISTORY-PREPARATION-PHASE-4.md), the protected [main-intake snapshot](docs/typescript/snapshots/main-intake-2026-11-08/README.md) and pinned record history.
