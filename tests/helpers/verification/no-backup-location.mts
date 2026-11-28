import {readCoreScript} from '../core-script.mts';
import {readScript} from '../../../build/source-script.mts';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createDeviceFolderWorld,MINUTE} from '../device-folder-world.mts';

for(const file of ['source/core/internal.ts','source/core/backup-maintenance-host.ts','source/core/backup-recovery-host.ts'])vm.runInThisContext(readScript(file),{filename:file});
import {method,registeredExports} from '../registered-exports.mts';
import {field,records} from '../repository-safety-ports.mts';
import {jsonObject,jsonString,jsonArray} from './read-verification.mts';
import {required} from '../repository-note-ports.mts';
const Maintenance=registeredExports(globalThis,'backup-maintenance-host'),Recovery=registeredExports(globalThis,'backup-recovery-host'),freeze=Object.freeze;

// Someone who uses neither the Device Folder nor Google Drive: every backup
// interaction across the app still works, does nothing it does not need to,
// and keeps recovery explicit after a browser-data clear.
const w=createDeviceFolderWorld({supported:false});await method(w.controller,'install')();
const runtime=w.runtime,captured:string[]=[],shown:string[]=[],storageEvents:Record<string,unknown>[]=[];
const call=(name:string,...args:unknown[])=>method(runtime,name)(...args);
const capture=(scope:string,error:unknown)=>captured.push(scope+': '+String(field(error,'message')||error));
const background=method(Maintenance,'createProviderBackgroundBridge')(freeze({provider:()=>runtime,capture:(scope:string,error:unknown)=>capture(scope,error)}));
const cases:string[]=[];

assert.equal(jsonArray(call('list',{hosted:true})).length,0,'no backup location exists');
assert.equal(method(background,'noteChange')({urgent:true,reason:'study-day-completed'}),true);await w.tick(30*MINUTE);
assert.equal(w.published.length,0);cases.push('changes and key moments are noted without any backup');
await method(background,'flush')('app-hidden');assert.equal(method(background,'waiting')(),false);cases.push('going to the background does nothing');
const started=w.clock.now();await method(background,'flush')('app-update');assert.equal(w.clock.now(),started,'an update-triggered backup flush never waits when there is no location');assert.equal(method(background,'waiting')(),false);cases.push('an update backup flush has nothing to wait for');

let health:{lastStudyDataSaveAt:string;browserDataClearedAt:string|null}={lastStudyDataSaveAt:'2026-10-06T06:00:00.000Z',browserDataClearedAt:null};
const reset=method(Recovery,'createStorageReset')(freeze({
  authority:freeze({canMutate:()=>true,captureOrigin:()=>()=>{}}),
  canonical:freeze({
    dailyRecordsList:async()=>freeze([]),notesReadFreshPayload:async()=>freeze({}),
    activeSessionLoad:async()=>freeze({ok:true,value:null,error:null,storage:freeze({idb:true})}),
    planDataRead:async()=>freeze({draft:'',savedPlans:freeze([])}),attachmentsList:async()=>freeze([]),
    pendingReviewsList:async()=>freeze([]),savedDayDeletions:async()=>freeze([]),noteDeletions:async()=>freeze([])
  }),
  writeback:freeze({
    installationKeep:()=>true,notesRecover:()=>true,planRewrite:()=>true,settingsFlush:()=>true,hasTasks:()=>false,
    writeLiveDraft:async()=>freeze({ok:true,value:null,error:null,storage:freeze({idb:true})})
  }),
  provider:freeze({
    history:(id:string,options:unknown)=>call('history',id,options),
    restoreRepositoryProviderVersion:(id:string,options:unknown)=>call('restoreRepositoryProviderVersion',id,options),
    bringInRepositoryProvider:(id:string,options:unknown)=>call('bringInRepositoryProvider',id,options),
    syncRepositoryProvider:(id:string,options:unknown)=>call('syncRepositoryProvider',id,options),
    list:()=>call('list'),locationStatus:(id:string)=>call('locationStatus',id),
    suspendBackground:(reason:string)=>call('suspendBackground',reason),connected:(id:string)=>call('connected',id)
  }),
  device:freeze({
    status:()=>method(w.controller,'status')(),connect:()=>method(w.controller,'connect')(),install:()=>method(w.controller,'install')(),
    refreshPermission:()=>method(w.controller,'refreshPermission')(),rememberAfterStorageReset:()=>method(w.controller,'rememberAfterStorageReset')()
  }),
  storage:freeze({
    health:()=>freeze({...health}),updateHealth:(patch:Partial<typeof health>)=>{health={...health,...patch};return true;},
    storedHealth:()=>freeze({...health}),indexedDbLifecycle:()=>freeze({resets:1,startedFresh:false})
  }),
  presentation:freeze({
    restoreChoices:()=>'Data & Backup',openRestore:async()=>false,confirm:async()=>false,notify:()=>{},
    emit:(event:unknown)=>{storageEvents.push(jsonObject(event));return true;},resolve:()=>true,subscribe:()=>()=>{}
  }),
  ownership:freeze({announceStorageReset:()=>true}),mutation:freeze({settled:async()=>true}),background:freeze({wake:()=>true}),
  session:freeze({hasBlocking:()=>false,suspend:async()=>true}),view:freeze({refreshAfterWriteback:()=>true}),
  readiness:freeze({reconcileStartupChangeClock:async()=>true}),diagnostics:freeze({capture:(scope:string,error:unknown)=>capture(scope,error)}),
  environment:freeze({now:w.clock.now,nowIso:()=>new Date(w.clock.now()).toISOString(),setTimeout:w.clock.setTimeout,clearTimeout:w.clock.clearTimeout})
}));
await method(reset,'handle')({detectedAt:'2026-10-06T07:00:00.000Z'});
assert.equal(method(reset,'unresolved')(),true,'without a location, a browser data clear stays unresolved for an explicit choice');
assert.equal(storageEvents.filter(event=>event['id']==='detected').length,1,'the checked recovery owner surfaces the restore/continue decision');
const decision=required(storageEvents.find(event=>event['id']==='detected'));
assert.match(jsonString(decision['message']),/can be restored from Data & Backup/u);
assert.equal(health.browserDataClearedAt,'2026-10-06T07:00:00.000Z','unresolved recovery retains the stored clear marker');
assert.equal(method(decision['secondaryAction'],'run')(),true,'the actual Continue with current data action resolves the hold');
assert.equal(method(reset,'unresolved')(),false);assert.equal(health.browserDataClearedAt,null,'explicit continuation retires the clear marker');cases.push('a browser data clear falls back to the explicit recovery decision');

const context=vm.createContext({requestAnimationFrame:(callback:()=>void)=>callback()});
for(const name of ['internal','foundation-host'])vm.runInContext(readCoreScript(name),context);
const foundation=registeredExports(context,'foundation-host');
const restore=method(foundation,'createBackupActions')({device:()=>w.controller,providers:()=>runtime,goTab:async (tab:string)=>{assert.equal(tab,'library');return true;},showData:()=>shown.push('restore:status'),document:{getElementById:()=>({parentElement:null,scrollIntoView(){}}),querySelector:()=>({open:false})},preferredScrollBehavior:()=> 'auto'});
await method(restore,'openBackupRestore')();assert.deepEqual(shown,['restore:status'],'restore opens Data & Backup with every way back in');cases.push('restore opens Data & Backup');
assert.equal(call('automaticActive'),false,'so the 7-day reminder stays available');
assert.deepEqual(jsonObject(await call('createProtectedSafety','device-folder','before-clear-library')),{verified:false,skipped:true,reason:'unavailable'},'Clear Library proceeds on its own safeguards');cases.push('Clear Library needs no backup location');
assert.equal(field(await call('history','google-drive',{interactive:false}),'available'),false);assert.equal(records(call('backgroundStatus')).length,0);cases.push('Version History and diagnostics report no location');
assert.deepEqual(w.notices,[],'no provider notice at any point');assert.deepEqual(captured,[]);assert.deepEqual(w.captures,[]);
console.log(JSON.stringify({status:'PASS',suite:'no-backup-location',productionEngine:true,productionOwners:['backup-maintenance-host','backup-recovery-host'],cases},null,2));
