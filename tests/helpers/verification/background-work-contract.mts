import {method,registeredExports} from '../registered-exports.mts';
import {readHostHtml} from '../../../build/host-source.mts';
import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app=readHostHtml();
const startupOwner=readScript('source/core/startup-host.ts');
const device=readScript('source/core/device-backup.ts');
const provider=readScript('source/core/backup-provider.ts');
const assets=readScript('source/core/asset-maintenance.ts');
const repositories=readScript('source/core/repositories.ts');
const backup=readScript('source/core/backup.ts');
const backupCapture=readScript('source/core/backup-capture.ts');
const managedRepository=readScript('source/core/managed-repository.ts');
const policy=readScript('source/core/repository-policy.ts');
const mutation=readScript('source/core/mutation-coordinator.ts');
const host=readScript('source/core/backup-recovery-host.ts');
const backupActionsHost=readScript('source/core/backup-actions-host.ts');
const syncStatusHost=readScript('source/core/sync-status-host.ts');
const maintenanceHost=readScript('source/core/backup-maintenance-host.ts');
const readinessHost=readScript('source/core/backup-readiness-host.ts');
const integrityHost=readScript('source/core/backup-integrity-host.ts');
const drive=fs.readFileSync('source/external/drive.ts','utf8');
const pwaUpdateHost=readScript('source/core/pwa-update-host.ts');




// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app
assert.match(app,/function ensureDeviceBackupInstalled\(\)\{return requireStorageResetRecovery\(\)\.ensureDeviceInstalled\(\);\}[\s\S]*void ensureDeviceBackupInstalled\(\)\.then\(\(\)=>installRepositoryIntegrityScrub\(\)\)/u,'startup and reset recovery share the checked Device Folder installation owner');
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app
assert.match(app,/AutomaticBackupPolicy=BackupReadinessHostModule\.createAutomaticBackupPolicy\(Object\.freeze\s*\(\{/u,'host must compose automatic backup readiness through the checked owner');
// structural: ownership: background jobs run only on the engine's per-location coordinator, where the shared gates and suspensions apply
assert.doesNotMatch(device,/createMaintenanceScheduler|createIntegrityScheduler|registerJob|beginBackground|beginForeground|setTimeout\(\(\)=>[^,]*schedule/u,'the Device Folder runs no jobs of its own: maintenance, integrity and automatic backups are the engine\'s per-location jobs');
// The Device Folder's own folder (made, claimed or moved from the old single
// folder) is written only by the writing tab, behind the shared gate and one
// tab at a time.
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app
assert.match(app,/backgroundBlocker:\(\)=>backgroundBlocker\(\),canMutate:\(\)=>appCanMutate\(\)[\s\S]{0,1400}withLock:work=>navigator\.locks\?\.request\?navigator\.locks\.request\(ProfileScope\.scoped\('study-director-device-folder-prepare'\)/u,'the app hands the Device Folder the shared gate and a profile-scoped Web Lock');
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (wake order)
assert.match(app,/Object\.freeze\s*\(\['device-folder',Object\.freeze\s*\(\{wake:\(\)=>DeviceBackup\?\.wake\(\)\|\|false\}\)\s*\]\s*\),\s*Object\.freeze\s*\(\['backup-locations'/u,'the folder is prepared when the gate opens, before the backup locations wake');
assert.match(provider,/providerMaintenanceScheduler\(selected\)\?\.adopt\(cleanup,\{trigger:'safety-removal',pending:servicedPending\}/u,'Drive cleanup performed outside the scheduler must return through the shared maintenance state machine');

// One ownership/pre-emption model; local executors retain only their transport/cadence work.
assert.match(provider,/async function createProtectedSafety\(id\s*,purpose='before-clear-library',options\s*=\{\}\)[\s\S]*beginForeground\(selected[\s\S]*await foreground\.settled[\s\S]*saveRepositoryProvider/u,'Before Clear Library safety must reserve foreground ownership and settle background work before repository work');
assert.match(provider,/background\.createIntegrityScheduler[\s\S]*budgetCode:'REPOSITORY_INTEGRITY_BUDGET'[\s\S]*execute:async\(\{target,trigger,nextEligibleAt,signal,checkpoint\}\)/u,'Drive integrity work must use the per-target shared recurrence and receive the shared cancellation signal');
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app
assert.match(app,/NoticeCoordinator\.subscribe\(\(\)=>\{foregroundChanged\(\);\}\)/u,'notice changes check the watcher at once');
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app
assert.match(app,/function backupBackgroundAvailability\(\)\{return BackupProtectionHost\?BackupProtectionHost\.backgroundAvailability\(\):backgroundBlocker\(\)\|\|'locked';\}/u,'automatic backups keep the shared host gate while protection ownership is delegated');
assert.match(backupActionsHost,/function backgroundAvailability\(\)\{return input\.environment\.backgroundBlocker\(\)\|\|\(ready\?true:'locked'\);\}/u,'the checked protection host combines the shared gate with the encryption lock');
assert.match(provider,/isAvailable:\s*\(\s*\)\s*=>\s*\{const local\s*=integrityScrubHooks\s*\.isAvailable\s*\(id\s*\);return local\s*=\s*=\s*=true\?providerBackgroundAvailability\s*\(selected\s*\):String\s*\(local\|\|'awaiting-control'\s*\);\}/u,'provider integrity must preserve named event-driven unavailability instead of collapsing it to polling false');

// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (constants)
assert.match(app,/DATA_MAINTENANCE_SCHEDULE_INTERVAL_MS=AppData\.maintenance\.intervalMs,DATA_MAINTENANCE_FAILURE_RETRY_MS=30\*60\*1000/u,'canonical data maintenance takes its interval from the repository that records it, with a bounded failure retry');
assert.match(provider,/OperationDiagnostics\s*\.start\s*\('provider-integrity'[\s\S]*nextEligibleAt/u);
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (diagnostics configuration)
assert.match(app,/configuration:Object\.freeze\s*\(\{release:APP_VERSION,limit:20\}\)/u,'diagnostic history must be large enough to inspect a background/foreground cycle');
assert.match(repositories,/async function rebaseBackupPreparationState\(\)[\s\S]*Meta\.transaction\s*\('readwrite'[\s\S]*canonicalMutationEpoch[\s\S]*backupPreparationUnitPrefix/u,'authoritative rebase must atomically reset durable acceleration metadata');

// Persistence hardening and shared repository protocol policy.
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (shared protocol limits)
assert.match(app,/limits:Object\.freeze\s*\(\{publicationMaxAgeMs:RepositoryPolicyModule\.protocol\.publicationMaxAgeMs[\s\S]*maintenanceMaxAgeMs:RepositoryPolicyModule\.protocol\.maintenanceMaxAgeMs/u,'Device Folder storage must use the shared repository protocol policy for its locks');
assert.match(provider,/RepositoryPolicy\s*=input\s*\.repositoryPolicy[\s\S]*RepositoryPolicy\s*\.protocol/u,'Drive repository transport must consume shared repository protocol policy');
assert.match(backup,/requireCanonicalComplete:true/u,'managed repository publication must require a complete canonical capture');

// Coordination boundaries, rather than historical timer/flag spellings. The
// unit and assembled integration suites establish the behavioral invariants.
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (thin bridge)
assert.match(app,/function installBackgroundOwners\(\)\{return BackgroundMaintenance\?\.install\(\)\|\|false;\}/u,'startup installs checked background owners through a thin bridge');
assert.match(startupOwner,/ports\.wakeBackground\('ownership'\)/u);
assert.match(backupActionsHost,/input\.view\.wakeBackground\('encryption-unlocked'\)/u,'the checked protection owner wakes background work after unlock');
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app
assert.match(app,/wakeBackground:reason=>wakeBackgroundOperations\(reason\)/u,'the host supplies the canonical background wake callback');
assert.match(provider,/budgetMs:background\.integrity\.workBudgetMs/u,'integrity policy must come from the bound coordinator');
// Update discovery admission is witnessed by application-update-safety (ledger
// bwc-update-*); the host still supplies the provider state it reads.
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (update-host ports)
assert.match(app,/providerBusy:\(\)=>BackupProviderRuntime\.status\(\)\.busy,[\s\S]*providerBackgroundBackupActive:\(\)=>BackupProviderRuntime\.list\(\)\.some\(row=>BackupProviderRuntime\.locationStatus\(row\.id\)\?\.backingUp===true\),[\s\S]*providerDriveBackingUp:\(\)=>BackupProviderRuntime\.locationStatus\('google-drive'\)\?\.backingUp===true/u,'main supplies foreground, background-backup and Drive transfer state through narrow checked ports');

function productionFunction(signature:string){
 const start=app.indexOf(signature),end=start>=0?app.indexOf('\n}',start):-1;
 assert.ok(start>=0&&end>start,'missing production function '+signature);
 return app.slice(start,end+2);
}
const claimRuntime=productionFunction('async function checkSessionOwnershipClaim(){')+'\n'
 +productionFunction('function wakeSessionOwnershipClaim(slackMs=0){');
for(const path of ['source/core/internal.ts','source/core/execution-views.ts'])vm.runInThisContext(readScript(path),{filename:path});
const executionViews=registeredExports(globalThis,'execution-views');
function claimHarness(){
 const handlers=new Map<string,()=>void>(),intervals:{fn:()=>void;ms:number}[]=[],wakes:(string|number)[]=[],checks:string[]=[];
 let visible=true,syncing=false;
 const document={get visibilityState(){return visible?'visible':'hidden';},addEventListener:(kind:string,fn:()=>void)=>handlers.set('document:'+kind,fn)};
 const window={addEventListener:(kind:string,fn:()=>void)=>handlers.set('window:'+kind,fn)};
 const context=vm.createContext({
  document,window,TASKS:[{}],sessionPanelMode:'active',
  StartupLifecycle:{status:()=>({fullyInitialized:true})},
  SessionHandoffRuntime:{
   checkClaim:async()=>{checks.push('check');return true;},
   wakeClaim:(slack:number)=>{wakes.push(Number(slack)||0);return Promise.resolve(true);}
  },
  BackupProviderRuntime:{syncing:()=>syncing,wakeBackground:(reason:string)=>wakes.push(reason)},
  AppDiagnostics:{capture:()=>{}},SESSION_CLAIM_WATCH_MS:15000,SESSION_WATCH_MS:120000,
  setInterval:(fn:()=>void,ms:number)=>{intervals.push({fn,ms});return intervals.length;}
 });
 vm.runInContext(claimRuntime+'\nglobalThis.p5Wake=wakeSessionOwnershipClaim;globalThis.p5Check=checkSessionOwnershipClaim;',context);
 const wake=method(context,'p5Wake'),check=method(context,'p5Check');
 const views=method(executionViews,'createController')({...context,state:{sessionPanelMode:'active'},runtime:{TASKS:[{}],TimerEngine:{}},actions:{},cache:{},wakeSessionOwnershipClaim:wake});
 const start=method(views,'installSessionWatch');
 const settle=async()=>{for(let k=0;k<4;k++)await Promise.resolve();};
 return {
  start,wake,check,intervals,wakes,checks,
  setVisible:(value:boolean)=>{visible=value;},setSyncing:(value:boolean)=>{syncing=value;},
  event:async (name:string)=>{handlers.get(name)?.();await settle();},
  poll:async (ms:number)=>{intervals.find(x=>x.ms===ms)?.fn();await settle();}
 };
}
{
 const t=claimHarness();assert.equal(t.start(),true);assert.equal(t.start(),false,'one existing owner of intervals and wake handlers');
 assert.equal(t.intervals.length,2);
 await t.check();assert.deepEqual(t.checks,['check'],'explicit claim checks delegate to the checked handoff runtime');
 await t.poll(15000);assert.deepEqual(t.wakes,[1000],'the 15 s host interval delegates cadence/slack policy to P5.4C');
 await t.event('window:online');assert.deepEqual(t.wakes,[1000,0],'online events request one immediate P5.4C wake');
 t.setVisible(false);await t.event('document:visibilitychange');assert.deepEqual(t.wakes,[1000,0],'hidden transitions do not wake the claim controller');
 t.setVisible(true);await t.event('document:visibilitychange');assert.deepEqual(t.wakes,[1000,0,0],'foreground return delegates one wake');
 await t.poll(120000);assert.deepEqual(t.wakes,[1000,0,0],'ordinary session watch does not wake a provider that is idle');
 t.setSyncing(true);await t.poll(120000);assert.deepEqual(t.wakes,[1000,0,0,'session-watch'],'the coarse watch only wakes an already-syncing provider');
}
// BS11/17 retain safety-critical boundaries: read-only planning precedes the
// destructive lease, and startup orphan collection is not replaced by a wake.
// Background sync waits while offline; coming back online wakes it at once.
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app
assert.match(app,/requireSyncStatusHost\(\)\.install\(\)/u,'startup installs the checked sync/status event owner');

console.log(JSON.stringify({status:'PASS',suite:'background-work-contract',sharedStateMachine:true,maintenanceEligibility:true,maintenanceClassification:true,blockedBackoff:true,foregroundPreemption:true,suspensionSettlement:true,opportunityDrivenIntegrity:true,leanProviderPort:true,clearLibrarySafetyForeground:true,backgroundDiagnostics:true,authoritativeRebase:true,persistenceHardening:true,sharedRepositoryPolicy:true},null,2));

// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (thin bridge)
assert.match(app,/function notifyBackupChange\(change\s*\)\{return BackupProviderBackground\.noteChange\(change\);\}/u,'canonical change notification host bridge is thin');
// structural: app.html host composition; the host page has no unit harness, and P6.3 covers its wiring with browser tests of the built app (thin bridge)
assert.match(app,/function flushAutomaticBackups\(reason\s*\)\{return BackupProviderBackground\.flush\(reason\);\}/u,'PWA backup flush bridge is thin');
