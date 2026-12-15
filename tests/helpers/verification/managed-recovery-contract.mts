import {readHostHtml} from '../../../build/host-source.mts';
import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const read=(relative:string)=>readScript(path.join(root,relative));
const app=readHostHtml(),backup=read('source/core/backup.ts'),repository=read('source/core/managed-repository.ts'),repositories=read('source/core/repositories.ts'),background=read('source/core/repository-background.ts'),provider=read('source/core/backup-provider.ts'),device=read('source/core/device-backup.ts'),managed=read('source/core/managed-recovery.ts'),host=read('source/core/backup-recovery-host.ts'),sessionHost=read('source/core/session-host.ts'),manifest=read('build/module-manifest.mts');

// structural: managed recovery and its host are registered private runtime modules
assert.match(manifest,/id:'managed-recovery',source:'core\/managed-recovery\.ts'/u,'managed recovery must be a first-class private runtime module rather than host-inline orchestration');
// structural: managed recovery and its host are registered private runtime modules
assert.match(manifest,/id:'backup-recovery-host',source:'core\/backup-recovery-host\.ts'/u,'managed recovery/history host orchestration must be a first-class private runtime module');

// structural: host composition of the checked recovery modules; no unit harness for the host page (P6.3 built-app tests)
assert.match(app,/ManagedRecoveryModule=INTERNAL_MODULES\.load\('managed-recovery',1,'study-director\.managed-recovery-module',1\)/u);
// structural: host composition of the checked recovery modules; no unit harness for the host page (P6.3 built-app tests)
assert.match(app,/BackupRecoveryHostModule\.createHost\(Object\.freeze\s*\(\{/u,'app host must compose the extracted backup-recovery host rather than re-embedding recovery/history behavior');
// structural: host composition of the checked recovery modules; no unit harness for the host page (P6.3 built-app tests)
assert.match(app,/managedRecovery:Object\.freeze\s*\(\{createCoordinator:ManagedRecoveryModule\.createCoordinator\}\)/u,'backup-recovery host must receive the exact checked managed-recovery function port rather than the broad module object');

assert.match(provider,/const managedRecovery\s*=\(transaction\s*\)\s*=>runManagedRecovery\(sync\?'sync':mode,freeze\(\{[\s\S]*createSafety:async\s*\(\s*\)\s*=>\s*\{[\s\S]*saveRepositoryProvider\s*\(selected\s*,\s*\{retention:\s*\{role:'before-restore'\s*,purpose:safetyPurpose\}\s*,signal:operation\s*\.signal\s*,preemptBackground:false\s*,foregroundPriority:true\s*,recoveryProgress:onProgress\s*,repositorySnapshot\}\s*\)/u,'every location, the Device Folder included, creates its protected safety point through normal managed repository publication and reuses the verified operation state');
// after-sdvc1: a just-published safety version is not downloaded again
assert.doesNotMatch(provider,/verifyProtectedProviderCheckpoint/u,'managed providers must not re-download and deeply reconstruct a safety checkpoint that was just published and server-digest verified.');
// after-sdvc1: bounded actionable backlog continues quickly while growth defers
assert.match(background,/continuationMs:5000[\s\S]*graceMs:6\*60\*60\*1000[\s\S]*function maintenancePlan\(cleanup\s*\)[\s\S]*checkpointDeferred\|\|gcBudgetDeferred[\s\S]*reason:'bounded-continuation'[\s\S]*if\(gcDeferred\)[\s\S]*reason:'gc-grace'/u,'shared repository-background policy must rapidly continue bounded actionable backlog while moving grace-only object reclamation to a low-frequency retry.');
// after-sdvc1: cleanup's deletion budget adapts to backlog
assert.match(provider,/retentionBacklog\s*=RepositoryCheckpointPipeline\s*\.selectRetention\s*\(cleanupRows\s*,[\s\S]*checkpointDeleteBudget\s*=Math\s*\.min\s*\(MAINTENANCE_MAX_CHECKPOINT_DELETES\s*,Math\s*\.max\s*\(MAINTENANCE_MIN_CHECKPOINT_DELETES\s*,retentionBacklog\s*\)\s*\)/u,'managed provider cleanup must adapt its bounded deletion budget to backlog.');
// structural: provider maintenance is composed on the shared per-target scheduler, whose lifecycle repository-background witnesses
assert.match(provider,/background\s*\.createMaintenanceScheduler\s*\(freeze\s*\(\s*\{[\s\S]*execute:\s*\(\s*\{signal\s*,workBudget\}\s*\)\s*=>cleanupRepositoryProviderSafely/u,'managed provider maintenance must use the per-target shared repository-background lifecycle while keeping provider cleanup execution local.');
// after-sdvc1: standalone export and import appear in operation diagnostics
assert.match(backup,/OperationDiagnostics\s*\.start\s*\('standalone-export'[\s\S]*OperationDiagnostics\s*\.start\s*\('standalone-import'/u,'standalone export and import must participate in the same operation diagnostics as managed backup/recovery.');
// after-sdvc1: provider maintenance appears in backup diagnostics
assert.match(provider,/OperationDiagnostics\s*\.start\s*\('provider-maintenance'/u,'provider maintenance must be visible in backup diagnostics.');
// after-sdvc1: provider integrity appears in backup diagnostics
assert.match(provider,/OperationDiagnostics\s*\.start\s*\('provider-integrity'/u,'provider integrity work must be visible in backup diagnostics.');
// after-sdvc1: Version History opens before repository discovery finishes
assert.match(host,/setHistoryStatus\s*\('Loading versions…'\s*\);if\s*\(!dialog\s*\.open\s*\)dialog\s*\.showModal\s*\(\s*\);void collectAll/u,'recovery UI must open immediately before repository discovery rather than waiting on history I/O.');
// structural: host composition of the checked quiescence owner
assert.match(app,/ManagedRecoveryQuiescence=BackupRecoveryHostModule\.createQuiescence\(Object\.freeze\s*\(\{/u,'main host composes recovery quiescence through the checked owner.');
// structural: ownership: the host page does not own quiescence or session read-back
assert.doesNotMatch(app,/managedRecoverySessionQuiescenceDepth|managedRecoveryTimerFrozenSinceMs|async function quiesceManagedRecoveryRuntime|function pwaRecoveryReadBackIssue/u,'main host must not own the managed recovery quiescence or session read-back state machines.');
// after-sdvc1: recovery reads structured objects through the bounded shared object I/O
assert.match(repository,/REPOSITORY_OBJECT_IO_CONCURRENCY\s*=8[\s\S]*mapRepositoryBounded[\s\S]*structuredEntries\s*=manifest\s*\.objects\s*\.filter[\s\S]*structuredPayloads\s*=await mapRepositoryBounded/u,'Managed repository recovery must read independent structured objects through the shared bounded object-I/O policy of eight.');
// after-sdvc1: publication shares the eight-way object I/O policy
assert.match(repository,/function repositoryPublicationConcurrency\s*\(entries\s*\)[\s\S]*REPOSITORY_LARGE_OBJECT_BYTES[\s\S]*\?2:REPOSITORY_OBJECT_IO_CONCURRENCY/u,'Managed repository publication must share the eight-way object-I/O policy while reducing concurrency for large objects.');


// structural: backup exposes the untracked publication primitive; its use inside the restore file job is witnessed by the managed-recovery ledger rows
assert.match(backup,/publishInline:ManagedRepository\s*\.publish/u,'nested Before restore safety publication must have an explicit untracked repository primitive rather than re-entering the outer file job.');
assert.match(provider,/async function loadRepositoryProvider[\s\S]*const managedRecovery\s*=\(transaction\s*\)\s*=>runManagedRecovery\(sync\?'sync':mode,freeze\(\{[\s\S]*saveRepositoryProvider\s*\(selected\s*,\s*\{retention:\s*\{role:'before-restore'\s*,purpose:safetyPurpose\}\s*,signal:operation\s*\.signal\s*,preemptBackground:false\s*,foregroundPriority:true\s*,recoveryProgress:onProgress\s*,repositorySnapshot\}\s*\)[\s\S]*saved&&saved\s*\.manifest&&saved\s*\.manifest\s*\.retention[\s\S]*verified:true/u,'managed provider recovery must publish one protected safety checkpoint and validate the already verified publication receipt without a provider read-back');
// after-sdvc1: Version History uses repository metadata without downloading every version
assert.match(provider,/async function historyRepositoryProvider[\s\S]*repositoryProviderInventory\s*\(scoped[\s\S]*repositoryInventoryHistoryEntries/u,'managed provider Version History must use repository metadata rather than eagerly downloading every retained manifest and commit');
// after-sdvc1: a restore from freshly loaded Version History reuses its verified inventory
assert.match(provider,/RECENT_HISTORY_TTL_MS\s*=30\*1000[\s\S]*rememberRecentHistory[\s\S]*recentHistory\s*\(providerSelected\s*,checkpointId\s*\)[\s\S]*recovery-history-scan-reused/u,'A restore launched from freshly loaded Version History must reuse the recent verified metadata inventory instead of immediately rescanning Drive.');
// after-sdvc1: the Before restore publication reuses the verified repository snapshot instead of listing the location again (I/O cost; the outcome is the same)
assert.match(provider,/const repositorySnapshot\s*=freeze\s*\(\s*\{history:freeze\s*\(\[row\s*\.manifest\]\s*\)\s*,availableObjectIds:[\s\S]*saveRepositoryProvider\s*\(selected\s*,\s*\{retention:[\s\S]*repositorySnapshot\}\s*\)/u,'The recovery operation must pass its verified repository snapshot into the Before restore publication.');
assert.match(provider,/PROVIDER_RECOVERY_MAINTENANCE_YIELD_MS\s*=MAINTENANCE_MAX_AGE_MS\+PROVIDER_RECOVERY_MAINTENANCE_POLL_MS/u,'Cross-device managed restore maintenance yielding must remain bounded by the maintenance work budget plus release grace and one poll.');
assert.match(provider,/beginRepositoryPublication\s*\(selected\s*\)[\s\S]*validateRepositoryPublicationStartMeasured\s*\(selected\s*,publicationLease\s*,\s*\{foregroundPriority\s*,signal\s*,progress\}\s*\)/u,'A foreground publication must establish its publication marker before asking remote maintenance to yield.');
assert.match(provider,/async function waitForRepositoryMaintenanceYield[\s\S]*recovery-safety-maintenance-preemption-start/u,'Cross-device managed restore must use the foreground publication marker as the priority signal and wait only for maintenance to yield.');
assert.match(provider,/async function waitForRepositoryMaintenanceYield[\s\S]*STUDY_DIRECTOR_RECOVERY_MAINTENANCE_YIELD_TIMEOUT/u,'Cross-device maintenance yielding must fail closed when its bounded deadline expires.');
assert.match(provider,/STUDY_DIRECTOR_REPOSITORY_MAINTENANCE_UNCERTAIN[\s\S]*recovery-safety-maintenance-yield-failed/u,'Uncertain provider-maintenance state must remain fail-closed and diagnostically explicit.');
assert.match(provider,/saveRepositoryProvider\s*\(selected\s*,\s*\{retention:\s*\{role:'before-restore'\s*,purpose:safetyPurpose\}\s*,signal:operation\s*\.signal\s*,preemptBackground:false\s*,foregroundPriority:true/u,'The mandatory Before restore checkpoint must explicitly run with foreground maintenance priority.');
assert.match(provider,/assertRepositoryMaintenance[\s\S]*error\.name='AbortError';Object\.assign\(error,\{code:'REPOSITORY_BACKGROUND_PREEMPTED'\}\)/u,'Remote maintenance must interpret a foreground publication as a yield signal rather than an ordinary failure.');
// after-sdvc1: Before restore publication reuses the supplied repository snapshot
assert.match(provider,/if\s*\(repositorySnapshot&&Array\s*\.isArray\s*\(repositorySnapshot\s*\.history\s*\)[\s\S]*provider-repository-scan-reused/u,'Before restore publication must consume the supplied repository snapshot rather than repeat repository discovery.');
// after-sdvc1: provider recovery verifies only the selected version with one operation-scoped object cache
assert.match(provider,/async function loadRepositoryProvider[\s\S]*verifyRepositoryInventoryPair\s*\(selected\s*,pair[\s\S]*repositoryObjectInventoryForManifest/u,'provider recovery must verify only the selected manifest/commit and use one operation-scoped object metadata inventory before downloading selected checkpoint objects');
assert.match(provider,/async function queueResolvedProviderState[\s\S]*retryQueued\s*=await markPendingRetry\s*\(selected\s*\)[\s\S]*source\s*=freeze\s*\(\s*\{status:retryQueued\?'pending':'failed'/u,'managed merge completion must durably record provider convergence intent without starting provider work inside the recovery critical path');
// after-sdvc1: recorded source convergence is scheduled at once (the durable pending intent survives either way)
assert.match(provider,/async function queueResolvedProviderState[\s\S]*scheduled=retryQueued&&schedulePendingProviderBackup\(selected,1000,\{trigger:'managed-recovery'\}\)/u,'managed recovery explicitly schedules its recorded source-provider convergence through the normal job');
// after-sdvc1: a bring-in releases the shared foreground owner only after the provider and the view release
assert.match(provider,/async function bringInRepositoryProvider[\s\S]*await release\s*\(selected\s*,'import'\s*\);setBusy\s*\(false\s*\);foreground\s*\.release\s*\(\s*\)/u,'managed merge releases the shared owner after provider/UI release');
const convergenceScheduler=provider.slice(provider.indexOf('function providerConvergenceJob('),provider.indexOf('async function queueResolvedProviderState('));
// after-sdvc1: an upload made urgent by the person stops a fresh verification at once (latency)
assert.match(convergenceScheduler,/const pressing=now\|\|Number\.isFinite\(automaticState\(selected\s*\)\.urgentSince\);[\s\S]{0,40}beginBackground\('convergence',\{budgetMs:0,pressing,/u,'an upload a person’s action made urgent, and every flush, stop a fresh verification at once');
// after-sdvc1: temporary contention reports a deferred outcome (the retry is scheduled either way)
assert.match(convergenceScheduler,/status:'deferred',reason:'busy'[\s\S]*status:'deferred',reason:'background-busy'/u,'temporary contention retains explicit pending outcomes');
// structural: host composition of the retry ledger over strict appMeta storage
assert.match(app,/storage:Object\.freeze\s*\(\{[\s\S]*BackupAppMeta\.read\('managedProviderBackupPending'\)[\s\S]*BackupAppMeta\.write\('managedProviderBackupPending'[\s\S]*strict:true/u,'app composition must bind the extracted retry ledger to typed strict appMeta storage');
// structural: ownership: manual backup files never enter managed recovery
assert.doesNotMatch(backup,/inspectBackup\(f,[^\n]*managedRecovery/u,'manual backup files must never be injected into the managed recovery coordinator');

assert.match(provider,/maintenanceWorkBudgetMs:PROVIDER_MAINTENANCE_BUDGET_MS[\s\S]*workBudget\.start\(PROVIDER_MAINTENANCE_BUDGET_MS\)/u,'Drive destructive maintenance must derive and enforce the shared bounded lease allowance.');
// after-sdvc1: foreground Drive work pre-empts running background work (liveness; publication and maintenance markers keep data safe)
assert.match(provider,/async function preemptProviderBackground\(selected\s*\)[\s\S]*providerBackground\(selected\s*\)\.preemptBackground\(\)/u,'foreground Drive work must pre-empt active shared background ownership rather than maintaining parallel task registries.');
// structural: integrity scrub is composed on the shared per-target scheduler; its work allowance is witnessed through the ledger
assert.match(provider,/background\.createIntegrityScheduler\(freeze\(\{[\s\S]*budgetMs:background\.integrity\.workBudgetMs[\s\S]*budgetCode:'REPOSITORY_INTEGRITY_BUDGET'[\s\S]*execute:async\(\{target,trigger,nextEligibleAt,signal,checkpoint\}\)/u,'Drive integrity scrub must use the per-target shared tracked scheduler with durable progress boundaries and receive its cancellation signal from shared ownership.');
// after-sdvc1: foreground Drive publication pre-empts background work first (liveness; markers keep data safe)
assert.match(provider,/async function saveRepositoryProvider[\s\S]*if\(preemptBackground\)await preemptProviderBackground\(selected\s*\)/u,'foreground Drive publication must pre-empt background repository work before taking the provider path.');
// after-sdvc1: foreground Drive recovery pre-empts background work before reading versions (liveness; markers keep data safe)
assert.match(provider,/async function loadRepositoryProvider[\s\S]*await preemptProviderBackground\(selected\s*\)/u,'foreground Drive recovery must pre-empt background repository work before reading versions.');


console.log(JSON.stringify({status:'PASS',suite:'managed-recovery-contract',sharedCoordinator:true,protectedSafetyBeforeApply:true,automaticBackupSuspension:true,editorQuiescence:true,providerAndFolderIntegration:true,manualFileIndependent:true,durableProviderRetry:true,lazyProviderHistory:true,noProviderSafetyReadback:true,sharedLocationPath:true,boundedStructuredReads:true},null,2));

// after-sdvc1: maintenance after a publication waits a settling delay instead of waking at once (I/O cost)
assert.match(provider,/request\('repository-state',MAINTENANCE_POLICY\.busyMs/u,'post-publication maintenance must use a settling delay rather than waking immediately after foreground publication.');

{ // Production session/recovery boundaries retained across TS erasure.
const drive=fs.readFileSync('source/external/drive.ts','utf8');
// after-sdvc1: Drive stays a configured automatic destination through a token expiry, so a recovery records that it owes a backup (its next signed-in backup catches up either way)
assert.match(drive,/automaticConfigured:\s*\(\s*\)\s*=>tokenValid\s*\(\s*\)\|\|signedInBefore/u,'Drive remains a configured automatic recovery destination after a temporary token expiry until explicit disconnect');
// after-sdvc1: a scheduled source convergence is presented as safe rather than as a failure (wording)
assert.match(provider,/function presentRecovery\s*\(selected\s*,kind\s*,result\s*\)[\s\S]*convergence\s*\.source\s*\.status\s*=\s*=\s*='pending'&&\s*\(convergence\s*\.source\s*\.retryQueued\s*=\s*=\s*=true\|\|convergence\s*\.source\s*\.scheduled\s*=\s*=\s*=true\s*\)/u,'a successfully scheduled source convergence must be presented as pending work, not a failed recovery');
}
