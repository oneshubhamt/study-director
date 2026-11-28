import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const context=vm.createContext({Symbol,Object,Map,Set,Date,Promise,Error,TypeError});
for(const file of ['source/core/internal.ts','source/core/backup-readiness-host.ts'])
  vm.runInContext(readScript(file),context,{filename:file});
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import {bool} from '../repository-safety-ports.mts';

// Node/VM event boundary mirrors the canonical commit envelope, with deliberately
// small record payloads because this owner only consumes their reference fields.
type Commit={format:'study-director.canonical-commit';contractVersion:1;entityType:string;operation:'upsert'|'delete';value:unknown;committedAt:string;backupCapture:boolean};
type Change={urgent:boolean;reason:string};
type Receipt={at:string;sourceRevision:string;format:number|null};
const readiness=registeredExports(context,'backup-readiness-host');
const commits:Record<string,unknown>[]=[],notifications:Change[]=[],maintenanceDelays:number[]=[],badgeEvents:Commit[]=[];
let revision=0,reminderDate='',noticeRechecks=0;
const RichTextApi={scanAttachmentReferences:(value:string)=>({trusted:true,assetIds:[...String(value||'').matchAll(/img-[a-z0-9-]{20,80}/g)].map(match=>match[0])})};
const durableHealth=new Map<string,unknown>();
const createHealth=()=>method(readiness,'createStorageHealth')(Object.freeze({
  local:Object.freeze({getJson:(key:string,fallback:unknown)=>structuredClone(durableHealth.get(key)??fallback),setJson:(key:string,value:unknown)=>{durableHealth.set(key,structuredClone(value));return true;},lastError:null}),
  key:'health',maxStatusMessageChars:200,clampText:(value:string,max:number)=>value.slice(0,max),
  refreshWarning:()=>{},scheduleSyncStatus:()=>{},document:{getElementById:()=>null},timeLabelFromIso:()=>null,renderCapabilities:()=>{}
}));
const healthOwner=createHealth();
const handler=method(readiness,'createCanonicalCommit')(Object.freeze({
  storage:Object.freeze({updateHistory:(state:unknown)=>{commits.push(jsonObject(state));return method(healthOwner,'updateHistory')(state);},render:()=>method(healthOwner,'render')()}),
  scanAttachmentReferences:(value:string)=>RichTextApi.scanAttachmentReferences(value),
  incrementReferenceRevision:()=>{revision++;},
  syncCapability:(event:Commit)=>badgeEvents.push(event),
  notifyBackupChange:(change:Change)=>notifications.push(change),
  scheduleAssetMaintenance:()=>maintenanceDelays.push(15000),
  invalidateAttachmentLibrary:()=>{},
  fullyInitialized:()=>true,
  refreshKeptVersions:()=>false,
  reminderDate:()=>reminderDate,
  revalidateSaveReminder:()=>{noticeRechecks++;return Promise.resolve(true);},
  nowIso:()=>new Date().toISOString()
}));
const handle=(event:Pick<Commit,'entityType'|'operation'|'value'>&Partial<Pick<Commit,'committedAt'|'backupCapture'>>)=>method(handler,'handle')({
  format:'study-director.canonical-commit',contractVersion:1,committedAt:'',backupCapture:false,...event
} satisfies Commit);

handle({entityType:'activeSession',operation:'upsert',value:{snapshot:{review:{reflection:'',studyQuality:null}}},committedAt:'2026-09-23T17:00:00.000Z',backupCapture:true});
assert.equal(badgeEvents.length,1,'the capability badge observes even a backup-capture commit');
assert.equal(commits.length,1,'A backup session flush still updates local storage health.');
assert.equal(notifications.length,0,'A backup capture cannot schedule another automatic device backup.');
assert.equal(maintenanceDelays.length,0,'The first routine active-session snapshot must not manufacture attachment GC work.');
for(const entityType of ['planData','note','dailyRecord']){
  const before=notifications.length,value=entityType==='note'?{key:'BackupCaptureQA',text:''}:entityType==='dailyRecord'?{date:'2026-09-22',reflection:''}:null;
  handle({entityType,operation:'upsert',value,committedAt:'2026-09-23T17:00:30.000Z',backupCapture:true});
  assert.equal(notifications.length,before,`${entityType} flushed for backup capture must not recursively schedule another Device backup.`);
}
const backupCaptureMaintenance=maintenanceDelays.length;
handle({entityType:'activeSession',operation:'upsert',value:{snapshot:{review:{reflection:'',studyQuality:null}}},committedAt:'2026-09-23T17:01:00.000Z',backupCapture:false});
assert.equal(notifications.length,1,'A live session checkpoint still marks Device Folder state dirty.');
assert.equal(maintenanceDelays.length,backupCaptureMaintenance,'An unchanged active-session reference set must not schedule attachment maintenance.');
handle({entityType:'activeSession',operation:'upsert',value:{snapshot:{review:{reflection:'img-reference-12345678901234567890',studyQuality:null}}},committedAt:'2026-09-23T17:01:30.000Z',backupCapture:false});
assert.equal(notifications.length,2,'A changed live session checkpoint still marks Device Folder state dirty.');
assert.equal(maintenanceDelays.length,backupCaptureMaintenance+1,'A changed Active Session reflection is now authoritative unsaved Review state and must update attachment reachability.');
handle({entityType:'dailyRecord',operation:'upsert',value:{date:'2026-09-23',reflection:'plain text'},committedAt:'2026-09-23T17:02:00.000Z'});
assert.equal(notifications.length,3,'Saving a day still schedules automatic backup.');
assert.equal(notifications.at(-1)?.urgent,true);
assert.equal(maintenanceDelays.length,backupCaptureMaintenance+2,'The first Saved-Day reflection commit establishes its own verified cleanup baseline.');
handle({entityType:'dailyRecord',operation:'upsert',value:{date:'2026-09-23',reflection:'plain text changed'},committedAt:'2026-09-23T17:03:00.000Z'});
assert.equal(maintenanceDelays.length,backupCaptureMaintenance+2,'Plain-text edits with the same Saved-Day attachment-reference set must not rescan attachment GC.');
handle({entityType:'dailyRecord',operation:'upsert',value:{date:'2026-09-23',reflection:'img-reference-12345678901234567890'},committedAt:'2026-09-23T17:04:00.000Z'});
assert.equal(maintenanceDelays.length,backupCaptureMaintenance+3,'Adding an attachment reference must schedule attachment maintenance.');
assert.equal(revision,6,'Canonical reference signatures advance independently of whether backup-capture commits suppress maintenance scheduling.');

const backupBeforeReminder=notifications.length;
reminderDate='2026-09-23';
handle({entityType:'dailyRecord',operation:'upsert',value:{date:'2026-09-23',reflection:'plain text'},committedAt:'2026-09-23T17:05:00.000Z',backupCapture:true});
assert.equal(noticeRechecks,1,'a pending Save Today warning must revalidate after a canonical Day commit');
assert.equal(notifications.length,backupBeforeReminder,'reminder reconciliation must not schedule a recursive backup');
reminderDate='';
handle({entityType:'dailyRecord',operation:'upsert',value:{date:'2026-09-23',reflection:'plain text'},backupCapture:true});
assert.equal(noticeRechecks,1,'no redundant coverage read after the reminder is settled');

// A fresh readiness owner must recover the last acknowledged study-data clock
// without requiring another commit or scheduling a recursive backup.
const bytes=JSON.stringify(durableHealth.get('health'));
const reopened=jsonObject(method(createHealth(),'snapshot')());
assert.equal(reopened['lastLocalSaveAt'],commits.at(-1)?.['lastLocalSaveAt']);
assert.equal(reopened['lastStudyDataSaveAt'],commits.at(-1)?.['lastStudyDataSaveAt']);
assert.equal(JSON.stringify(durableHealth.get('health')),bytes,'storage-health reopen is read-only');
assert.equal(notifications.length,backupBeforeReminder);


{
  const DAY=24*60*60*1000,now=Date.parse('2026-11-15T12:00:00.000Z');
  const state:{version:3;file:Receipt|null;providers:Record<string,Receipt>}={version:3,file:null,providers:{}};
  let automatic=false,summaryCount=0,health={lastLocalSaveAt:'2026-11-15T10:00:00.000Z'},message='';
  const notices:{title:string;body:string;tag:string}[]=[];
  const verified=method(readiness,'createVerifiedRecovery')(Object.freeze({
    metadata:Object.freeze({read:async()=>structuredClone(state),write:async()=>{throw Error('Reminder must not write recovery receipts');}}),
    storageHealth:Object.freeze({snapshot:()=>health,updateHistory:()=>health}),
    mutationEpoch:Object.freeze({latestChangeAt:async(value:string)=>value}),backupVersion:24,
    sourceRevision:()=>health.lastLocalSaveAt,refreshProviders:()=>{},capture:()=>{},nowIso:()=>new Date(now).toISOString()
  }));
  const owner=method(readiness,'createBackupNudge')(Object.freeze({
    verified,storageHealth:Object.freeze({snapshot:()=>health}),dueMs:7*DAY,checkMs:60*60*1000,
    canMutate:()=>true,captureOrigin:()=>()=>{},now:()=>now,automaticActive:()=>automatic,dailySummaryCount:async()=>summaryCount,todayIso:()=> '2026-11-15',
    publishMessage:(value:string)=>{message=value;},notify:(title:string,body:string,tag:string)=>notices.push({title,body,tag}),capture:()=>{}
  }));
  const nudge={run:async(force:boolean)=>bool(await method(owner,'run')(force)),reset:()=>bool(method(owner,'reset')()),message:()=>jsonString(method(owner,'message')())};
  assert.equal(await nudge.run(true),false,'a new profile with fewer than seven Saved Days is not nagged before its first backup');
  summaryCount=7;assert.equal(await nudge.run(true),true,'seven Saved Days without any backup makes the first-backup reminder due');
  assert.match(message,/last backup is over a week old/i);assert.equal(notices.length,1);
  assert.equal(await nudge.run(true),true);assert.equal(notices.length,1,'forced re-evaluation does not notify twice on the same day');
  nudge.reset();assert.equal(nudge.message(),'','a verified backup completion can clear the readiness reminder immediately');

  state.providers['google-drive']={at:'2026-11-01T12:00:00.000Z',sourceRevision:'2026-11-01T11:59:00.000Z',format:24};
  summaryCount=0;health={lastLocalSaveAt:'2026-11-15T10:00:00.000Z'};
  assert.equal(await nudge.run(true),true,'an old Drive backup that does not cover newer canonical changes becomes due');
  assert.match(nudge.message(),/Google Drive/);
  automatic=true;assert.equal(await nudge.run(true),false,'an active automatic backup destination suppresses the manual backup nudge');
  assert.equal(nudge.message(),'');
  automatic=false;state.providers['google-drive']={at:'2026-11-01T12:00:00.000Z',sourceRevision:'2026-11-15T10:00:00.000Z',format:24};
  assert.equal(await nudge.run(true),false,'an old but current backup is not nagged when it already covers the latest canonical revision');
}

console.log(JSON.stringify({status:'PASS',suite:'backup-capture-notification',checkedOwner:true,referenceAwareMaintenance:true,reminderRevalidation:true,persistedHealthReopened:true}));
