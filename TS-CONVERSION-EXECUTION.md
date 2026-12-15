# TypeScript conversion — execution record

## Current gate

**P6.2 is open; batch 1 (background) closed at `0ad01c1`, batch 2 (recovery) is next.** Baselines: application/test `66cffde8`, P6.1 code `a3d6ae22`, corrected runner `b05419ea`. [Measured baseline](docs/typescript/P6-BASELINE.md) · [P6.2 inventory](docs/typescript/P6-BASELINE.tsv) · [P6.2 handoff](docs/typescript/PHASE-6.md#p62-executor-handoff) · [check ledger](docs/typescript/P6-CHECK-LEDGER.json). Scope due before SDVC1 and what waits until after: [D-19](docs/typescript/DECISIONS.md), [PHASE-6](docs/typescript/PHASE-6.md#before-and-after-sdvc1). Working routine: [AGENTS](AGENTS.md#efficient-batch-cadence). Phase 8 parity target F36 `3dc7787c` (D-16, D-17). Detail before this compaction: [record pinned at `0ad01c1`](https://github.com/oneshubhamt/study-director/blob/0ad01c1/TS-CONVERSION-EXECUTION.md).

## Scoreboard

<!-- scoreboard:start -->
Snapshot at `0ad01c1` (batch 1 close) from `node tests/helpers/programme-metrics.mts --strength` and the batch timings; the SessionStart hook prints live values.

| Indicator | Baseline `66cffde8` | Now | Objective |
| --- | --- | --- | --- |
| P6.2 areas closed | 0 | 1 of 8 (background) | Every area closed under the definition of done |
| Source-text checks in architecture owners | 1,244 | 1,151 (storage 445) | Data-safety ones replaced by mutant-proven tests before SDVC1; the rest classified |
| …classified | 0 | 17 structural, 0 after SDVC1 | Every remaining check classified |
| …removed with recorded proof | 0 | 66 replaced (109 proofs), 18 retired | Each removal replayable with `mutation.mjs --ledger` |
| Fast-suite / browser files | 170 / 59 | 172 / 59 | Grouped only where measurement shows a clear gain |
| Permanent mutants | 14 | 79 | Each guarded fault proven through its intended assertion |
| Critical-path source anchors | 10 | 9 | Replaced by mutants |
| Converted test paths (P6.2/3/4/5) | — | 108/124, 1/58, 2/44, 0/21 | All converted strictly before SDVC1 |
| Converted assertions vs originals | — | 0 weaker; 69 unpaired, each reviewed; 84 removed with proof | 0 weaker |
| Fast-suite wall time | 111.5 s (2 jobs, 2 CPUs) | about 34 s at `5ff7241`, 36.8 s at `400dcca` (4 CPUs) | Time baseline and current on one machine at each batch close |
| Slowest files | checkpoint 40.7 s, restore 26.6 s | not re-measured | Dominant setup or wait identified before regrouping |
| D1–D7 | D2–D4 present, D7 done | unchanged | New D1, D5, D6 suites after SDVC1 (D-19) |
<!-- scoreboard:end -->

## P6.2 · Open

- **Remaining conversions (16):** integration `sync-shared-base`, `repository-checkpoint`, `repository-restore`, `backup-persistence`, `capture-safety`, `restore-assets`, `repository-incremental-preparation`; storage `repository-integrity-state`, `background-gc-reliability`; attachments `attachment-library-lifecycle`, `attachment-deletion`; browser `site-data-clear`, `storage-failure-recovery`, `restore-session-safety`, `session-plan-sync`, `pwa-device-backup`. Witnesses added to the still-JavaScript `repository-restore` and `repository-checkpoint` become strict with them.
- **Batch 2 · recovery (next).** Contracts `managed-recovery-contract` (72 checks), `backup-recovery-ux-contract` (59), `managed-version-history-contract` (7). Convert `repository-restore`, `restore-assets`, `capture-safety` and the browser `restore-session-safety` with the checks they can witness; regroup the converted `managed-recovery`, `backup-recovery-host`, `cold-start-drive-recovery` and `recovery-takeover` by measurement; replace the `post-restore-record-verification` anchor with a mutant. Later areas: ownership, repository, sync, persistence, attachments, exports.
  - **Checkpoint 1 (2026-12-15).** `backup-recovery-ux-contract` and `managed-version-history-contract` classified except two: 12 removed through the ledger (7 replaced with proofs killed by `--ledger`, 5 retired), the rest marked by rule (page text, layout, styles, handler wiring and permission-prompt timing `// after-sdvc1:`; ownership boundaries, the manifest format and the host's Clear Library safety wiring `// structural:`). New witnesses: Drive Cancel targets Google Drive (`data-maintenance`); a rescue-partial backup file offers no Replace and says why (`repository-restore`). Open: the two note-recovery quiescence permissions (`allowDuringRecoveryQuiescence` in the host runtime) matter only with a study session running during a note recovery; the mutated app still passed `sync-journeys`, so their witness goes into the `restore-session-safety` conversion. `managed-recovery-contract`: 22 of 72 marked by rule (module and host composition, ownership bans `// structural:`; diagnostics visibility, I/O concurrency and caching efficiency, backlog speed and UI opening time `// after-sdvc1:`, being outside data safety under D-19). Group 1 (recovery order and host gates): 8 replaced, 9 proofs killed; new `backup-recovery-host` witnesses for a location-started recovery going through the coordinator and quiescence stopping and resuming the timer. Next: the remaining 42 (safety publication and pre-emption, maintenance yield and leases, convergence intent, retention and ancestry), then the conversions.
- **Batch 1 · background, closed at `0ad01c1`** (base `5805e62`). All 101 `background-work-contract` checks classified: 84 removed through the ledger (66 replaced, 109 proofs; 18 retired naming their replacement), 17 structural (16 `app.html` compositions pending P6.3's built-app tests, the Device Folder's no-own-jobs rule, Drive's protocol-policy source). `repository-background`, `automatic-provider-backup`, `backup-recovery-host` converted with exact decoders at the VM boundary. Managed-sync gap closed on both sides (mutant `sync-recovery-keeps-managed-sync`). Tooling: ledger reader in `suite-governance`, `mutation.mjs --ledger [ids|--since=]`, hosted `p6-check-ledger.yml`, P6.1 tooling workflow triggered by the runners it calibrates (owner OK), intended-assertion detection past Node-internal frames, `--probe` calibration by id, memory-folder write hold, per-process erasure cache in `readCoreScript`, terser 5.51.4 (GHSA-6jpm-p5cq-9q44). Area cost 1.90 s → 1.27 s (each file alone, mean of 3, same machine); the six files stay separate (merging saves about 0.1 s each and mixes failure domains). Defensive clauses no behavior reaches are noted on their ledger rows. No runtime file changed. Evidence: locally types and typed lint exit 0, fast 172/172, permanent mutants 79/79, full `--ledger` 109/109, comparison 0 weaker; hosted, all 11 workflows pass on `0ad01c1` (for example [Repository checks 48933995348](https://github.com/oneshubhamt/study-director/actions/runs/48933995348), [P5.8 48933995392](https://github.com/oneshubhamt/study-director/actions/runs/48933995392)).
- **Closed earlier in P6.2** (each with its evidence in pinned history):
  - Product defects fixed: ZIP CRC table (`427df386`, generated worker rebuilt at `e6b3d4f`), popup expiry after a clock rollback, pending-review dedup at the wall clock, a same-timestamp link-only restore decision, ownership loss during Active Session reconciliation (`2f624198`), its missing safe-diagnostics label (`aa395a57`).
  - F36 pull-forward S5, S6, P1 (`ec26a41`, `9f73163`). Intentional differences from F36: a cancelled write's caller still gets its own rejection, and the hold keeps the typed post-checkpoint window. `finish-today-save` depends on S1 and moves to P8.3.
  - Continue Here retries once after its sync (`7c6f8b5`, D-17); the shared baseline commits with the verified restore journal (`4f39272`). Intentional change: a refused base aborts the verified mark, which retries without it.
  - Repository checks fail on stale generated bundles (`524f937`, owner-approved).
  - Assertion-strength comparison (D-17): `node tests/helpers/assertion-strength.mts <report.json>` after staging (it reads tracked files) pairs every original assertion; 0 weaker, every unpaired one reviewed.
  - Drift safeguards (D-18): scoreboard, `programme-metrics.mts`, SessionStart hook, batch definition of done.
- **Open quality items** (from the review of the first 102 owners): four divergent `field` readers; fixtures built as untyped literals where production inputs have Node-importable types; 14 fixed sleeps in browser journeys where a condition exists; 1,423 lines over 200 characters (owner style decision); real waits in `drive-security` and `indexeddb-topology-retirement` that tests/README rule 7 forbids unless time is the contract; integration owners still embedding source pins (for example `capture-safety`).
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
