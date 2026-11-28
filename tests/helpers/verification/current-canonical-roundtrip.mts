import assert from 'node:assert/strict';
import {method,registeredExports} from '../registered-exports.mts';
import {backupCodecPort} from '../backup-codec-port.mts';
import {required} from '../repository-note-ports.mts';
import {jsonObject,jsonArray,jsonString} from './read-verification.mts';
import {bool,field} from '../repository-safety-ports.mts';
import type {Bytes} from '../../../types/portable-file.ts';
import vm from 'node:vm';
import {createProcessingEngine} from '../../../portable/processing.ts';
import {passwordKey,transformEncrypted} from '../../../portable/stream-encryption.ts';
import {noteId} from '../note-ids.mts';
import {activeSessionCodec,personalDataCodec,pendingReviewCodec,freeze,boundedInt,keyedRecord,limits,dataContract,dailyRecordCodec} from '../current-codec-fixture.mts';
import {richTextRuntimeSource} from '../rich-text-runtime.mts';
const processing=freeze({...createProcessingEngine(),scope:<T,>(fn:()=>T)=>fn()}),attachments=registeredExports(globalThis,'attachments');
const defs=freeze({dailyRecord:{idField:'date',backupLimit:limits.maxImportRecords},note:{idField:'key',backupLimit:limits.maxNotes},activeSession:{idField:'id',backupLimit:1}});
const richSandbox={console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,queueMicrotask};const scope=vm.createContext(richSandbox);vm.runInContext(richTextRuntimeSource(),scope);
const rich:unknown=Reflect.get(scope,'StudyDirectorRichText');
const codecInput=freeze({limits,dataContract,processing,personalDataCodec,pendingReviewCodec,dailyRecordCodec,activeSessionCodec,
  appConfig:freeze({appName:'Study Director',attribution:'Study Director'}),entityTypes:freeze(Object.keys(defs)),keyedRecord,entities:freeze({entityDefinition:(t:string)=>Object.hasOwn(defs,t)?defs[t as keyof typeof defs]:undefined,entityIdentity:(t:string,v:unknown)=>jsonObject(v)[defs[t as keyof typeof defs]?.idField??'']}),helpers:freeze({boundedInt,jsonByteLength:(v:unknown)=>new TextEncoder().encode(typeof v==='string'?v:JSON.stringify(v)).length}),richText:freeze({assetIds:(v:unknown)=>jsonArray(jsonObject(method(rich,'scanAttachmentReferences')(v))['assetIds']).map(jsonString),assetIdValid:(v:unknown)=>bool(method(attachments,'validId')(v)),imageMimeTypeValid:(v:unknown)=>bool(method(attachments,'validType')(v))})}),rawCodec=method(registeredExports(globalThis,'backup-codec'),'createBackupCodec')(codecInput),codec=backupCodecPort(rawCodec);
const stamp='2026-09-10T20:00:00.000Z',imageId='img-1234567890abcdefghijklmn';
const text='WG1:'+JSON.stringify({version:1,doc:{type:'Doc',content:[{type:'Paragraph',content:[{type:'Text',param:'Current note'}]},{type:'SDImage',param:{assetId:imageId,alt:'retained image',widthPct:100}}]}});
const study={version:16,recordKind:'study',date:'2026-09-10',savedAt:stamp,updatedAt:stamp,sourceRevision:9,quote:'',reflection:text,studyQuality:4,realTimeSnapshot:null,schedule:[],results:{},practiceRuns:[],carryForwardDraft:''};
const diary=dailyRecordCodec.createDiaryRecord('2026-09-09','Diary-only reflection',{savedAt:stamp,updatedAt:stamp});
assert.ok(dailyRecordCodec.sanitizeCurrentDailyRecord(study));assert.ok(diary);
// A Saved Day read as its view and handed back with its reflection changed is
// saved as its stored fields (a Diary edit of a saved study day failed with
// "New daily record failed its canonical validation"). A field the view does
// not have is still refused.
for(const record of [required(dailyRecordCodec.sanitizeCurrentDailyRecord(study)),diary]){
  const later='WG1:'+JSON.stringify({version:1,doc:{type:'Doc',content:[{type:'Paragraph',content:[{type:'Text',param:'Edited later in the Diary'}]}]}});
  const view=required(dailyRecordCodec.materializeDailyRecordView(record)),edited={...view,reflection:later};
  assert.ok(Object.keys(view).length>Object.keys(record).length,'the view adds worked-out fields');
  assert.equal(dailyRecordCodec.sanitizeCurrentDailyRecord(view),null,'a view is not a stored record');
  assert.deepEqual(dailyRecordCodec.storedDailyRecordFields(edited),{...record,reflection:later});
  assert.ok(dailyRecordCodec.sanitizeCurrentDailyRecord(dailyRecordCodec.storedDailyRecordFields(edited)));
  const unknown={...edited,notAField:1};
  assert.equal(dailyRecordCodec.storedDailyRecordFields(unknown),unknown,'an unknown field is left for validation to refuse');
  assert.equal(dailyRecordCodec.storedDailyRecordFields(record),record,'a stored record is unchanged');
}
const note={version:3,key:noteId('ethics'),label:'Ethics',text,updatedAt:stamp};assert.ok(dailyRecordCodec.sanitizeCurrentNote(note));
const coercedLink={toString:()=>noteId('linked'),toJSON:()=>noteId('linked')};
assert.equal(dailyRecordCodec.sanitizeCurrentNote({...note,links:[coercedLink]}),null,'note links must contain canonical string identities, not coercible objects');
const active=activeSessionCodec.canonicalize({id:'current',type:'activeSession',version:10,revision:12,date:'2026-09-10',status:'suspended',runningOn:'inst_roundtrip_device',scheduleText:'07:00 | 60 | A | Study | Ethics | pages | 10',snapshot:{version:6,date:'2026-09-10',fingerprint:'fp',review:{reflection:'Unsaved Review',studyQuality:4},updatedAt:stamp},suspendedAt:stamp,updatedAt:stamp});assert.ok(active);assert.ok(activeSessionCodec.sanitizeCurrent(active));
{
  const later='2026-09-10T20:00:35.000Z',startMs=Date.parse(stamp)-60000,taskId='focus';
  const running=activeSessionCodec.canonicalize({...active,status:'active',suspendedAt:null,revision:13,updatedAt:stamp,snapshot:{...active.snapshot,contentRevision:7,savedRevision:7,currentTaskId:taskId,taskState:{[taskId]:{actual:{seconds:60,clock:{startedAt:'2026-09-10T19:59:00.000Z',endedAt:stamp},record:{firstStartedAt:'2026-09-10T19:59:00.000Z',lastStartedAt:'2026-09-10T19:59:00.000Z',lastEndedAt:stamp,activeSeconds:60,pausedSeconds:0,pauseCount:0,sessionCount:1,status:'in_progress',sessions:[{startedAt:'2026-09-10T19:59:00.000Z',durationSec:3600,endedAt:stamp,activeSeconds:60,pausedSeconds:0,pauseCount:0}]}}}},timerRuntime:{version:2,taskId,mode:'running',paused:false,updatedAt:stamp,timerState:{startMs,durationSec:3600,totalPausedMs:0,pausedStartedMs:null,recordedSec:60,overtimeNotified:false,lastTickMs:Date.parse(stamp),sleepPausedMs:0}},updatedAt:stamp}});
  assert.ok(running);
  const runningTask=required(running.snapshot.taskState[taskId]),runningActual=required(runningTask.actual),runningRecord=required(runningActual.record),runningTimer=required(running.snapshot.timerRuntime);
  const advanced=activeSessionCodec.canonicalize({...running,revision:14,updatedAt:later,snapshot:{...running.snapshot,contentRevision:8,savedRevision:8,updatedAt:later,taskState:{[taskId]:{...runningTask,actual:{...runningActual,seconds:95,clock:{...runningActual.clock,endedAt:later},record:{...runningRecord,lastEndedAt:later,activeSeconds:95,status:'partial',sessions:required(runningRecord.sessions).map(entry=>({...entry,endedAt:later,activeSeconds:95}))}}}},timerRuntime:{...runningTimer,updatedAt:later,timerState:{...runningTimer.timerState,recordedSec:95,lastTickMs:Date.parse(later)}}}});
  assert.ok(advanced);
  const advancedTask=required(advanced.snapshot.taskState[taskId]),advancedActual=required(advancedTask.actual),advancedRecord=required(advancedActual.record),advancedTimer=required(advanced.snapshot.timerRuntime);
  assert.deepEqual(activeSessionCodec.restoreStabilityValue(advanced),activeSessionCodec.restoreStabilityValue(running),'ordinary running-timer checkpoint advancement must not stale restore reconciliation');
  const edited=activeSessionCodec.canonicalize({...advanced,snapshot:{...advanced.snapshot,review:{...advanced.snapshot.review,reflection:'Material concurrent edit'}}});
  assert.notDeepEqual(activeSessionCodec.restoreStabilityValue(edited),activeSessionCodec.restoreStabilityValue(running),'Review edits remain material to restore reconciliation');
  const paused=activeSessionCodec.canonicalize({...advanced,snapshot:{...advanced.snapshot,timerRuntime:{...advancedTimer,mode:'paused',paused:true,timerState:{...advancedTimer.timerState,pausedStartedMs:Date.parse(later)}}}});
  assert.ok(paused);
  assert.notDeepEqual(activeSessionCodec.restoreStabilityValue(paused),activeSessionCodec.restoreStabilityValue(running),'pause/resume transitions remain material to restore reconciliation');
  const otherTask='other',otherState={actual:{seconds:30,record:{activeSeconds:30,status:'completed'}}};
  const withOther=activeSessionCodec.canonicalize({...running,snapshot:{...running.snapshot,taskState:{...running.snapshot.taskState,[otherTask]:otherState}}});
  assert.ok(withOther);
  const otherEdited=activeSessionCodec.canonicalize({...withOther,snapshot:{...withOther.snapshot,taskState:{...withOther.snapshot.taskState,[otherTask]:{actual:{seconds:31,record:{activeSeconds:31,status:'completed'}}}}}});
  assert.ok(withOther&&otherEdited);
  assert.notDeepEqual(activeSessionCodec.restoreStabilityValue(otherEdited),activeSessionCodec.restoreStabilityValue(withOther),'elapsed evidence on another task is material, not a live tick');
  const stopped=activeSessionCodec.canonicalize({...paused,snapshot:{...paused.snapshot,taskState:{[taskId]:{...required(paused.snapshot.taskState[taskId]),actual:{...required(required(paused.snapshot.taskState[taskId]).actual),seconds:96}}}}});
  assert.ok(stopped);
  assert.notDeepEqual(activeSessionCodec.restoreStabilityValue(stopped),activeSessionCodec.restoreStabilityValue(paused),'elapsed evidence while paused is material');
  const completed=activeSessionCodec.canonicalize({...advanced,snapshot:{...advanced.snapshot,taskState:{[taskId]:{...advancedTask,actual:{...advancedActual,record:{...advancedRecord,status:'completed'}}}}}});
  assert.ok(completed);
  assert.notDeepEqual(activeSessionCodec.restoreStabilityValue(completed),activeSessionCodec.restoreStabilityValue(advanced),'completed record status remains material even on the running task');
  const prior={startedAt:'2026-09-10T19:00:00.000Z',durationSec:600,endedAt:'2026-09-10T19:10:00.000Z',activeSeconds:600,pausedSeconds:0,pauseCount:0};
  const withPrior=activeSessionCodec.canonicalize({...running,snapshot:{...running.snapshot,taskState:{[taskId]:{...runningTask,actual:{...runningActual,record:{...runningRecord,sessionCount:2,sessions:[prior,...required(runningRecord.sessions)]}}}}}});
  assert.ok(withPrior);
  const priorTask=required(withPrior.snapshot.taskState[taskId]),priorActual=required(priorTask.actual),priorRecord=required(priorActual.record);
  const priorEdited=activeSessionCodec.canonicalize({...withPrior,snapshot:{...withPrior.snapshot,taskState:{[taskId]:{...priorTask,actual:{...priorActual,record:{...priorRecord,sessions:[{...prior,activeSeconds:599},...required(runningRecord.sessions)]}}}}}});
  assert.ok(withPrior&&priorEdited);
  assert.notDeepEqual(activeSessionCodec.restoreStabilityValue(priorEdited),activeSessionCodec.restoreStabilityValue(withPrior),'previous focus-session evidence on the same task remains material');
}
const personal={version:2,plans:{draft:'07:00 | 60 | A | Study | Ethics | pages | 10',savedPlans:[{id:'plan-current-qa',label:'Current plan',scheduleText:'08:00 | 60 | B | Study | Polity | pages | 10',createdAt:stamp,updatedAt:stamp}],defaultId:'plan-current-qa'},preferences:{studentName:'Current User',theme:null,presentation:null,quote:null,practiceCueMode:null,fontScale:null,practiceTargetMs:null,nudge:null,soundMode:'minimal'}};
const blobs=[new Blob(['image bytes'],{type:'image/png'}),new Blob(['%PDF-current bytes'],{type:'application/pdf'}),new Blob(['audio bytes'],{type:'audio/mpeg'})];
const ids=[imageId,'att-1234567890abcdefghijklmn','att-2234567890abcdefghijklmn','att-3234567890abcdefghijklmn'];
const descriptors:{assetId:string;mimeType:string;size:number;checksum:string;name:string;library:boolean}[]=[];
for(let i=0;i<4;i++){const blob=required(blobs[i===3?1:i]);descriptors.push({assetId:required(ids[i]),mimeType:blob.type,size:blob.size,checksum:await codec.checksumBlob(blob),name:required(['image.png','Independent PDF','Independent audio','Same PDF, different label'][i]),library:i!==0});}
const counts=codec.countShape({dailyRecord:2,note:1,activeSession:1,personalData:1,checkpointManifest:1});
const plan={installationId:'inst_current_qa',exportedAt:stamp,sourceRevision:stamp,recordDates:[study.date,diary.date],noteItems:[note],assetItems:descriptors.map(descriptor=>({descriptor})),savedDayDeletions:[{date:'2026-09-08',deletedAt:stamp}],noteDeletions:[{key:noteId('deleted note'),deletedAt:stamp}],attachmentDeletions:[{assetId:'att-4234567890abcdefghijklmn',deletedAt:stamp}],counts};
const algorithm=codec.checksumAlgorithm(),manifest=codec.createManifest(plan,{compression:'none',algorithm});
const groups:[string,unknown[]][]=[['checkpointManifest',[codec.createProtectedManifest(plan,manifest.checkpoint)]],['personalData',[personal]],['dailyRecord',[study,diary]],['note',[note]],['activeSession',[active]]];
async function assemble(values=groups,assets=descriptors){const chunks=[];for(let i=0;i<values.length;i++)chunks.push(await codec.encodeChunk(i,required(values[i])[0],required(values[i])[1],algorithm));const completion=await codec.encodeCompletion(chunks.length,counts,chunks.map(c=>c.checksum),algorithm,assets);return codec.createV10Container(new Blob([JSON.stringify(manifest)+'\n',...chunks.map(c=>c.line+'\n'),JSON.stringify(completion)+'\n']),{compression:'none',assetBlobs:blobs});}
const file=await assemble(),parsed=await codec.inspectCurrent(file);
assert.equal(parsed.formatVersion,24);assert.deepEqual(parsed.records,[dailyRecordCodec.sanitizeCurrentDailyRecord(study),diary]);assert.deepEqual(jsonObject(parsed.data['notes'])[note.key],note);assert.deepEqual(parsed.importedActiveSession,active);assert.deepEqual(parsed.importedPersonalData,personal);assert.deepEqual(parsed.assetDescriptors,descriptors);assert.equal(parsed.assetBytes,blobs.reduce((n,b)=>n+b.size,0));
for(let i=0;i<4;i++)assert.equal(await required(parsed.importedAssets[i]).blob.text(),await required(blobs[i===3?1:i]).text());
for(const key of ['savedDayDeletions','noteDeletions','attachmentDeletions'] as const)assert.deepEqual(parsed.protectedCheckpointManifest[key],plan[key]);
const key=await passwordKey('Current format test passphrase'),sealed:Bytes[]=[],opened:Bytes[]=[];
await transformEncrypted(file,key,{write:async b=>{sealed.push(b.slice());}});await transformEncrypted(new Blob(sealed),key,{write:async b=>{opened.push(b.slice());}},{decrypt:true});assert.deepEqual(new Uint8Array(await new Blob(opened).arrayBuffer()),new Uint8Array(await file.arrayBuffer()));
const invalid=structuredClone(groups);required(invalid[2])[1][0]={...jsonObject(required(invalid[2])[1][0]),unexpectedField:true};await assert.rejects(codec.inspectCurrent(await assemble(invalid)),/noncanonical dailyRecord/);
assert.equal(method(rawCodec,'normalizeRecord')({...study,version:17}),null,'future data must fail closed');
const corrupted=new Uint8Array(await file.arrayBuffer());corrupted[corrupted.length-1]=required(corrupted[corrupted.length-1])^1;await assert.rejects(codec.inspectCurrent(new Blob([corrupted])),/integrity/);
await assert.rejects(codec.inspectCurrent(file.slice(0,-1)),/truncated/);

// Current readers reject unsupported envelopes without modifying their bytes.
for(const raw of ['[]',JSON.stringify({version:1,records:[]}),JSON.stringify({version:20,records:[]})]){
 const unsupported=new Blob([raw]);await assert.rejects(codec.inspectCurrent(unsupported),/retired|unsupported/);assert.equal(await unsupported.text(),raw);
}
assert.equal(field(rawCodec,'inspectLegacy'),undefined);
console.log(JSON.stringify({status:'PASS',suite:'current-canonical-roundtrip',historicalFormatsRejected:true}));

for(const version of [1,7,10,20,21,22,dataContract.schemas.Backup.version+1]){
 const unsupported=await codec.createV10Container(new Blob([JSON.stringify({...parsed.manifest,version})+'\n']),{compression:'none',assetBlobs:[]});
 await assert.rejects(codec.inspectCurrent(unsupported),/unsupported|current canonical|newer/,'binary framing alone must not make an unsupported metadata version current');
}

// The baseline comparison imports the same checked owner used by the normal test.
export {file,parsed,codec,groups,assemble,key};
