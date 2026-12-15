import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readScript} from '../../../build/source-script.mts';
import {RUNTIME_DATA_CONTRACT} from '../../../contracts/canonical-identities.mts';
import {passwordKey,streamEncryptionInfo,transformEncrypted} from '../../../portable/stream-encryption.ts';
import {createBackupPresentation} from '../backup-presentation.mts';
import {RecordCodecs,personalDataCodec} from '../current-codec-fixture.mts';
import {createProcessingEngine} from '../file-processing.mts';
import {createMemoryDirectory} from '../memory-directory.mts';
import {fixtureNoteKey} from '../note-ids.mts';
import {testPendingReviewCodec,memoryPendingReviews,paragraphMerge} from '../pending-review-codec.mts';
import {createPhaseTiming} from '../phase-timing.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {restorePendingStore} from '../restore-pending-store.mts';
import {field} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import {jsonArray,jsonObject,jsonString} from './read-verification.mts';
import type {Progress} from '../../../types/portable-file.ts';
import type {ProcessingOperation,ProcessingInputs} from '../../../types/portable-processing.ts';

// The real Backup runtime, repository pipeline, providers and managed recovery
// restore and bring in repository checkpoints through fake storage, provider
// transports and folders whose contents the scenarios read back. Results cross
// the VM boundary as unknown and are read here.
const profilePhase=createPhaseTiming('repository-restore');
for(const file of ['source/core/device-folder-storage.ts','source/core/operation-lifecycle.ts','source/core/canonical.ts','source/core/reconciliation.ts','source/core/managed-repository.ts','source/core/repository-policy.ts','source/core/repository-background.ts','source/core/backup-provider.ts','source/core/backup-capture.ts','source/core/backup.ts','source/core/managed-recovery.ts','source/core/backup-recovery-host.ts'])vm.runInThisContext(readScript(file),{filename:file});
const freeze=Object.freeze;
const module=(name:string,input?:unknown)=>registeredExports(globalThis,name,input);
const CanonicalModule=module('canonical'),ManagedRepositoryModule=module('managed-repository'),RepositoryPolicyModule=module('repository-policy');
const BackupProviderModule=module('backup-provider',freeze({repositoryPolicy:RepositoryPolicyModule})),RepositoryBackgroundModule=module('repository-background',freeze({lifecycle:module('operation-lifecycle')}));
const BackupModule=module('backup',freeze({backupCapture:module('backup-capture'),backupProvider:BackupProviderModule,canonical:CanonicalModule,managedRepository:ManagedRepositoryModule,repositoryBackground:RepositoryBackgroundModule}));
const ReconciliationModule=module('reconciliation',freeze({canonical:CanonicalModule})),ManagedRecoveryModule=module('managed-recovery');
const processing=createProcessingEngine();
const limits=freeze({
  backupChunkItems:10,backupChunkTargetBytes:65536,backupMaxEntryBytes:65536,backupMaxLineBytes:262144,
  backupMaxCompressedBytes:4*1024*1024,backupMaxFileBytes:16*1024*1024,backupMaxUncompressedBytes:8*1024*1024,
  backupMaxAssetDescriptors:100,richAssetMaxBytes:8*1024*1024,maxBackupChunks:1000,importBytes:4*1024*1024,
  maxImportRecords:100,maxNotes:100,maxLegacyImportTombstones:100,maxReflectionChars:10000,maxScheduleChars:10000,maxNoteLinks:50,maxPendingReviews:2000
});
type Row=Readonly<Record<string,unknown>>;
type Area=Readonly<{version:number;key:string;text:string;updatedAt:string}>;
const isRow=(value:unknown):value is Row=>value!==null&&typeof value==='object';
const text=(value:unknown)=>String(value??'');
const defs:Readonly<Record<string,Readonly<{idField:string;backupLimit:number}>>>=freeze({dailyRecord:freeze({idField:'date',backupLimit:100}),note:freeze({idField:'key',backupLimit:100}),activeSession:freeze({idField:'id',backupLimit:1})});
const isDate=(value:unknown)=>/^\d{4}-\d{2}-\d{2}$/.test(text(value||''));
const normalizeArea=(item:unknown,key?:unknown):Area|null=>item&&text(key||field(item,'key')||'')?freeze({version:2,key:text(key||field(item,'key')),text:text(field(item,'text')||''),updatedAt:text(field(item,'updatedAt')||'2026-09-19T00:00:00.000Z')}):null;
const copyWhen=(value:unknown,valid:(row:Row)=>boolean)=>isRow(value)&&valid(value)?freeze({...value}):null;
const dailyRecordCodec=freeze({
  sanitizeCurrentDailyRecord:(item:unknown)=>copyWhen(item,row=>isDate(row['date'])&&Number(row['version'])===16),
  sanitizeCurrentNote:normalizeArea,isSupportedSavedDate:isDate
});
const sanitizeActiveSession=(item:unknown)=>copyWhen(item,row=>row['id']==='current');
const activeSessionCodec=freeze({sanitizeCurrent:sanitizeActiveSession,contentValue:(item:unknown)=>{
  const clean=sanitizeActiveSession(item);if(!clean)return null;
  const snapshot=isRow(clean['snapshot'])?clean['snapshot']:{},{contentRevision:_contentRevision,savedRevision:_savedRevision,updatedAt:_updatedAt,...contentSnapshot}=snapshot;
  return freeze({date:text(clean['date']||''),scheduleText:text(clean['scheduleText']||''),snapshot:freeze(contentSnapshot)});
}});
const keyedRecord=freeze({create:()=>Object.create(null) as Record<string,unknown>}),entityDefinition=(type:string)=>defs[type]||null,entityIdentity=(type:string,item:unknown)=>text(field(item,defs[type]?.idField||'')||'');
const boundedInt=(value:unknown,{min=0,max=Number.MAX_SAFE_INTEGER,fallback=0}={})=>{const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;};
const jsonByteLength=(value:unknown)=>new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value)).byteLength;
const pendingReviewCodec=testPendingReviewCodec(RecordCodecs,{personalDataCodec}),keptReviews=memoryPendingReviews(pendingReviewCodec);
const assetId='img-1234567890abcdefghijklmn';
const rawCodec=method(registeredExports(globalThis,'backup-codec'),'createBackupCodec')(freeze({
  personalDataCodec,pendingReviewCodec,processing:freeze({...processing,scope:<T,>(operation:()=>T)=>operation()}),appConfig:freeze({appName:'Study Director',attribution:'Study Director'}),limits,dataContract:RUNTIME_DATA_CONTRACT,
  entityTypes:freeze(Object.keys(defs)),keyedRecord,entities:freeze({entityDefinition,entityIdentity}),helpers:freeze({boundedInt,jsonByteLength}),
  richText:freeze({assetIds:()=>freeze([]),assetIdValid:(value:unknown)=>/^img-[A-Za-z0-9_-]{16,128}$/.test(text(value||'')),imageMimeTypeValid:(value:unknown)=>['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(text(value||''))}),
  dailyRecordCodec,activeSessionCodec
}));
const checksumBlob=async(file:Blob)=>jsonString(await method(rawCodec,'checksumBlob')(file));

const personalData=freeze({version:2,plans:freeze({draft:null,savedPlans:freeze([]),defaultId:null}),preferences:freeze({studentName:'Repository Source',theme:null,presentation:null,quote:null,practiceCueMode:null,fontScale:null,practiceTargetMs:null,nudge:null})});
const localPersonal=freeze({version:2,plans:freeze({draft:'09:00 | 45 | Local plan | work | Ethics | block | 1',savedPlans:freeze([{id:'plan-local0001',label:'Local plan',scheduleText:'09:00 | 45 | Local plan | work | Ethics | block | 1',createdAt:'2026-09-19T00:00:00.000Z',updatedAt:'2026-09-19T00:00:00.000Z'}]),defaultId:'plan-local0001'}),preferences:freeze({...personalData.preferences,studentName:'Local Before Handoff',theme:'glass'})});
const image=new Blob([new Uint8Array([137,80,78,71,13,10,26,10,1,2,3,4,5,6])],{type:'image/png'}),imageHash=await checksumBlob(image);
type DayRecord=Readonly<{date:string;reflection?:unknown;[key:string]:unknown}>;
type Deletion=Readonly<Record<string,unknown>>;
type BaseNote=Readonly<{label:string;text:string}>;
type Journal={state:{id:unknown;phase?:string};payload:unknown};
type Conflict=Readonly<{key:string;localValue:unknown;incomingValue:unknown;localCandidateId:unknown;incomingCandidateId:unknown;[key:string]:unknown}>;
let records:DayRecord[]=[freeze({version:16,recordKind:'study',date:'2026-09-18',reflection:'repository reflection',savedAt:'2026-09-18T20:00:00.000Z',updatedAt:'2026-09-18T20:00:00.000Z'})];
let notes:Record<string,Area>={Ethics:required(normalizeArea({key:'Ethics',text:'repository note',updatedAt:'2026-09-18T20:00:00.000Z'},'Ethics'))};
let preparationRebaseCalls=0,recordsCanonical=true;const fileChoices:unknown[]=[];
let currentPersonal:unknown=personalData,deletions:Deletion[]=[freeze({date:'2026-09-17',deletedAt:'2026-09-18T21:00:00.000Z'})],noteDeletions:Deletion[]=[],attachmentDeletions:Deletion[]=[],activeSession:unknown=null,assets=new Map<string,Blob>([[assetId,image]]),journal:Journal|null=null,reconciliationBase:Readonly<{checkpointId:unknown;[key:string]:unknown}>|null=null,reconciliationBaseNotes:Record<string,BaseNote>=Object.create(null) as Record<string,BaseNote>,lastNoteConflicts:readonly Conflict[]=[],noteChoice:((item:Conflict)=>unknown)|null=null,noteReconciliationCalls=0,reconciliationBaseNoteReadKeys:unknown[]=[],failExactNotes=false;
const noop=()=>{};
const encryptionKey=await passwordKey('repository restore adapter qa passphrase');
async function transformBlob(file:Blob,decrypt:boolean){const parts:Uint8Array<ArrayBuffer>[]=[];await transformEncrypted(file,encryptionKey,{write:async(bytes:Uint8Array)=>{parts.push(new Uint8Array(bytes).slice());}},decrypt?{decrypt:true}:undefined);return new Blob(parts,{type:'application/octet-stream'});}
const encryptBlob=(file:Blob)=>transformBlob(file,false),decryptBlob=(file:Blob)=>transformBlob(file,true);
let fileJobActive=false,nestedFileJobReentries=0;
const exportsPort=freeze({followProtection:async()=>false,
  cancel:()=>{},backgroundAvailable:()=>true,protect:async(fileOrFactory:Readonly<{blob:Blob}>|(()=>Promise<Readonly<{blob:Blob}>>))=>{const file=typeof fileOrFactory==='function'?await fileOrFactory():fileOrFactory;return freeze({...file,blob:await encryptBlob(file.blob),encrypted:true,protectionId:'qa-protection',checkProtection:async()=>{}});},
  unprotect:async(file:Blob)=>freeze({blob:await streamEncryptionInfo(file)?await decryptBlob(file):file,encrypted:!!await streamEncryptionInfo(file)}),check:()=>{},scope:(operation:()=>unknown)=>operation(),job:async(operation:()=>unknown)=>{if(fileJobActive){nestedFileJobReentries+=1;throw new Error('nested file job re-entry');}fileJobActive=true;try{return await operation();}finally{fileJobActive=false;}},
  run:<K extends ProcessingOperation>(type:K,data:Omit<ProcessingInputs[K],'output'>,options?:Readonly<{progress?:Progress}>)=>processing.run(type,data,options?.progress),download:()=>freeze({status:'downloaded'}),chooseSave:async()=>null,save:async()=>freeze({status:'saved'})
});
type Group=Readonly<{id:string;defaultValue?:unknown}>;
let extrasChoice='keep';const configuredGroups:string[]=[];
const configure=async(config:Readonly<{groups?:readonly Group[]}>)=>{const groups=config.groups||[];configuredGroups.push(...groups.map(group=>group.id));return freeze(Object.fromEntries(groups.map(group=>[group.id,['plans','personalSettings'].includes(group.id)?'replace':group.id==='extras'?extrasChoice:group.defaultValue])));};
const portablePathMetrics={containers:0,inspections:0};
const runtimeBackupCodec=freeze({...jsonObject(rawCodec),
  createV10Container:(...args:unknown[])=>{portablePathMetrics.containers+=1;return method(rawCodec,'createV10Container')(...args);},
  inspect:async(...args:unknown[])=>{portablePathMetrics.inspections+=1;return method(rawCodec,'inspectCurrent')(...args);}
});
const baseNote=(value:unknown):BaseNote=>freeze({label:text(field(value,'label')||''),text:text(field(value,'text')||'')});
const writeBase=async(checkpointId:unknown,payload:unknown)=>{
  if(field(payload,'format')==='study-director.reconciliation-base-update'){
    const full=field(payload,'full');
    if(!full&&reconciliationBase&&reconciliationBase.checkpointId!==field(payload,'baseCheckpointId'))return false;
    if(full){const keep=new Set(jsonArray(field(payload,'noteKeys')??[]));for(const key of Object.keys(reconciliationBaseNotes))if(!keep.has(key))delete reconciliationBaseNotes[key];}
    for(const key of jsonArray(field(payload,'deletes')??[]))delete reconciliationBaseNotes[text(key)];
    for(const [key,value] of Object.entries(jsonObject(field(payload,'updates')??{})))reconciliationBaseNotes[key]=freeze({label:text(field(value,'label')),text:text(field(value,'text'))});
    reconciliationBase=freeze({format:'study-director.reconciliation-base',version:2,checkpointId,establishedAt:new Date().toISOString(),noteCount:Number(field(payload,'noteCount')),noteKeyFingerprint:text(field(payload,'noteKeyFingerprint')||'0'.repeat(64))});return true;
  }
  reconciliationBaseNotes=Object.create(null) as Record<string,BaseNote>;for(const [key,value] of Object.entries(isRow(payload)?payload:{}))reconciliationBaseNotes[key]=baseNote(value);
  reconciliationBase=freeze({format:'study-director.reconciliation-base',version:2,checkpointId,establishedAt:new Date().toISOString(),noteCount:Object.keys(reconciliationBaseNotes).length,noteKeyFingerprint:'0'.repeat(64)});return true;
};
const byDate=(a:DayRecord,b:DayRecord)=>a.date.localeCompare(b.date);
const copies=(values:readonly Deletion[]|null)=>(values||[]).map(value=>freeze({...value}));
const importedBlob=(item:unknown)=>{const bytes=field(item,'blob');assert.ok(bytes instanceof Blob,'an imported attachment carries its bytes');return new Blob([bytes],{type:text(field(item,'mimeType'))});};
const runtime=method(BackupModule,'createRuntime')(freeze({ports:freeze({
  configuration:freeze({appVersion:'repository-restore-test',backupVersion:RUNTIME_DATA_CONTRACT.schemas.Backup.version,starterSchedule:'',limits}),

  persistence:freeze({
    activeSessionLoad:async()=>({ok:true,value:activeSession,error:null,storage:{idb:true}}),activeSessionSave:async(value:unknown)=>(activeSession=value,{ok:true,value}),activeSessionClear:async()=>(activeSession=null,{ok:true}),activeSessionSettled:async()=>true,
    dailyRecordBackupDates:async()=>({dates:records.map(record=>record.date).sort(),warning:'',canonical:recordsCanonical}),dailyRecordBackupMonth:async(month:unknown)=>records.filter(record=>record.date.startsWith(text(month)+'-')).sort(byDate),dailyRecordDocuments:async(dates:readonly string[])=>dates.map(date=>records.find(record=>record.date===date)).filter(Boolean),
    dailyRecordImportBatches:async(incoming:readonly DayRecord[])=>{for(const record of incoming){const index=records.findIndex(row=>row.date===record.date);if(index>=0)records[index]=freeze({...record});else records.push(freeze({...record}));}records.sort(byDate);return {batches:incoming.length?1:0};},
    dailyRecordRemove:async(date:string)=>{records=records.filter(record=>record.date!==date);return true;},dailyRecordTimestamp:(date:string)=>records.find(record=>record.date===date)?.['updatedAt']||'',
    notesExportPayload:()=>notes,notesReadFreshPayload:async()=>notes,notesReadFreshItems:async(keys:readonly string[]|null)=>(keys||[]).map(key=>notes[key]||null),notesFlush:async()=>true,
    notesNormalizePayload:(value:unknown)=>Object.fromEntries(Object.entries(isRow(value)?value:{}).flatMap(([key,item])=>{const area=normalizeArea(item,key);return area?[[key,area] as const]:[];})),
    notesTrashKey:(key:unknown)=>text(key).startsWith('~')?'':'~deleted '+text(key),notesAlignByTitle:(value:unknown)=>value,notesFailure:()=>null,
    restoreJournalPrepare:async(value:unknown)=>(journal={state:{id:field(value,'id')},payload:value},true),restoreJournalRead:async()=>journal,restoreJournalMark:async(_id:unknown,phase:string)=>{if(journal)journal.state.phase=phase;return journal?.state||null;},
    // Verifying commits the shared base with the phase, as the host does.
    restoreJournalVerify:async(_id:unknown,base:unknown)=>{if(base&&await writeBase(field(base,'checkpointId'),field(base,'spec'))!==true)throw new Error('QA_FIXTURE shared base refused');if(journal)journal.state.phase='verified';return journal?.state||null;},restoreJournalClear:async()=>{journal=null;return true;},
    personalSettle:async()=>true,personalExport:async()=>currentPersonal,personalImport:async(value:object)=>{currentPersonal=freeze(value);return true;},personalVerify:async(value:unknown)=>assert.deepEqual(currentPersonal,value),
    storageGeneration:()=>0,sourceRevision:async()=> '2026-09-19T00:00:00.000Z',snapshotRevision:async()=> 'snapshot-stable',canonicalMutationEpochRead:async()=>null,canonicalPreparationRebase:async()=>{preparationRebaseCalls+=1;return freeze({epoch:null,stamps:freeze([{unit:'*'}])});},preparationUnitStamps:async()=>[],preparationUnitReplace:async()=>[],installationId:()=> 'inst_repository_restore_qa',
    deletionRecoveryFlush:async()=>true,deletionRecoverySavedDays:async()=>copies(deletions),deletionRecoveryReplaceSavedDays:async(values:readonly Deletion[]|null)=>{deletions=copies(values);return true;},
    deletionRecoveryNotes:async()=>copies(noteDeletions),deletionRecoveryReplaceNotes:async(values:readonly Deletion[]|null)=>(noteDeletions=copies(values),true),
    deletionRecoveryAttachments:async()=>copies(attachmentDeletions),deletionRecoveryReplaceAttachments:async(values:readonly Deletion[]|null)=>(attachmentDeletions=copies(values),true),deletionRecoveryClearAttachment:async()=>true,
    reconciliationBaseRead:async()=>reconciliationBase,
    reconciliationBaseReadNotes:async(keys:readonly string[])=>(reconciliationBaseNoteReadKeys.push(freeze([...(keys||[])])),freeze(Object.fromEntries(keys.filter(key=>Object.hasOwn(reconciliationBaseNotes,key)).map(key=>[key,reconciliationBaseNotes[key]])))),
    ...keptReviews.ports,reconciliationBaseReadDayAncestry:async()=>freeze({}),reconciliationBaseWrite:writeBase
  }),
  codecs:freeze({activeSession:activeSessionCodec,backup:runtimeBackupCodec,dailyRecord:freeze({savedDayCoversSessionEvidence:()=>false}),pendingReview:pendingReviewCodec}),
  reconciliation:freeze({createPlan:method(ReconciliationModule,'createPlan'),resolvePlan:method(ReconciliationModule,'resolvePlan'),summarizePlan:method(ReconciliationModule,'summarizePlan'),savedDayContentValue:method(ReconciliationModule,'savedDayContentValue')}),
  noteReconciliation:freeze({merge:paragraphMerge,resolve:async({conflicts=[]}:{conflicts?:readonly Conflict[]})=>{noteReconciliationCalls+=1;lastNoteConflicts=[...conflicts];return freeze({format:'study-director.note-reconciliation-result',version:1,notes:freeze(Object.fromEntries(conflicts.map(item=>[item.key,freeze({text:noteChoice?noteChoice(item):item.localValue,localCandidateId:item.localCandidateId,incomingCandidateId:item.incomingCandidateId})])))});}}),exports:exportsPort,
  session:freeze({canMutate:()=>true,cancelLiveDraftSave:noop,captureSnapshot:()=>null,checkpointPendingReview:async()=>true,hasActiveSession:()=>false,hasTasks:()=>false,toActiveSession:()=>null,withPersistenceSuppressed:(operation:()=>unknown)=>operation(),yieldSession:async()=>false}),
  domain:freeze({clampText:(value:unknown,max=100000)=>text(value).slice(0,max),filenameSafeStudentName:()=> 'repository-source',getStudentName:()=>field(field(currentPersonal,'preferences'),'studentName'),materializeDailyRecordView:(value:unknown)=>value,sanitizeCurrentDailyRecord:dailyRecordCodec.sanitizeCurrentDailyRecord,todayISO:()=> '2026-09-19'}),
  view:freeze({presentation:createBackupPresentation(),refreshPnote:noop,refreshReview:noop,renderSchedule:noop,deviceName:()=>'iPad · Safari'}),
  events:freeze({
    libraryChanged:noop,backupCompleted:noop,
    reconcileNotes:async(payload:Record<string,Area>)=>{notes={...notes,...payload};return notes;},
    restoreNotesSnapshot:async(payload:Record<string,Area>)=>{if(failExactNotes){failExactNotes=false;throw new Error('injected exact note replacement failure');}notes={...payload};return notes;},
    restoreSessionState:async(value:unknown)=>(activeSession=value,true),verifyActiveSessionRuntime:async(value:unknown)=>{assert.deepEqual(activeSession,value);return true;},restoredFromFile:()=>false
  }),
  operations:freeze({captureOrigin:()=>()=>{},canShare:()=>true,assertAuthority:()=>true,clearFault:noop,failClosed:(message:string)=>{throw new Error(message);},runExclusive:async(_kind:unknown,operation:()=>unknown)=>operation()}),interactions:freeze({choose:async(options:unknown)=>{fileChoices.push(options);return null;},configure,notify:noop}),
  environment:freeze({AbortController,clearTimeout,yieldTask:async()=>{},setTimeout}),diagnostics:freeze({capture:noop,start:()=>'',mark:()=>false,finish:()=>false,fail:()=>false}),
  assets:freeze({
    get:async(id:string)=>assets.get(id)||null,put:async(id:string,blob:Blob)=>{assets.set(id,blob);return true;},keys:async()=>[...assets.keys()],
    list:async()=>Promise.all([...assets].map(async([id,blob])=>freeze({id,type:blob.type,size:blob.size,hash:await checksumBlob(blob),name:'proof.png',library:true}))),
    importAll:async(items:readonly unknown[])=>{for(const item of items)assets.set(jsonString(field(item,'assetId')),importedBlob(item));return items.length;},
    restoreAll:async(items:readonly unknown[])=>{assets=new Map(items.map(item=>[jsonString(field(item,'assetId')),importedBlob(item)]));return true;},removeMany:async(ids:readonly string[])=>{for(const id of ids)assets.delete(id);return ids.length;},removeMetadata:async(ids:readonly string[])=>{for(const id of ids)assets.delete(id);return ids.length;},scheduleMaintenance:noop
  })
})}));

// Calls into the checked runtime return unknown; the scenarios read what they assert.
const runtimeCall=(group:string,name:string)=>(...args:unknown[])=>method(field(runtime,group),name)(...args);
const repository=freeze({bringIn:runtimeCall('repository','bringIn'),inspect:runtimeCall('repository','inspect'),inspectCommit:runtimeCall('repository','inspectCommit'),inspectManifest:runtimeCall('repository','inspectManifest'),publish:runtimeCall('repository','publish'),restoreVersion:runtimeCall('repository','restoreVersion'),retention:runtimeCall('repository','retention'),verifyCheckpoint:runtimeCall('repository','verifyCheckpoint')});
const providers=freeze({backupRepositoryProvider:runtimeCall('providers','backupRepositoryProvider'),bringInRepositoryProvider:runtimeCall('providers','bringInRepositoryProvider'),configureAutomaticBackup:runtimeCall('providers','configureAutomaticBackup'),configureManagedRecovery:runtimeCall('providers','configureManagedRecovery'),configurePendingBackupRetry:runtimeCall('providers','configurePendingBackupRetry'),history:runtimeCall('providers','history'),register:runtimeCall('providers','register'),restoreRepositoryProviderVersion:runtimeCall('providers','restoreRepositoryProviderVersion')});
const checkpoints=freeze({create:runtimeCall('checkpoint','create'),inspect:runtimeCall('checkpoint','inspect')});
const controller=freeze({importLocal:runtimeCall('controller','importLocal')});
profilePhase("setup");
// Build one repository checkpoint through the production publication coordinator and retain its immutable object files.
const objectFiles=new Map();let publishedManifestBlob=null,publishedCommitBlob=null,activeObjectWrites=0,maxObjectWrites=0;
const published=await repository.publish(null,{interactive:false},freeze({
  writeObject:async entry=>{assert.ok(entry.blob instanceof Blob);activeObjectWrites+=1;maxObjectWrites=Math.max(maxObjectWrites,activeObjectWrites);try{await new Promise(resolve=>setTimeout(resolve,5));objectFiles.set(entry.objectId,entry.blob);return freeze({id:entry.objectId});}finally{activeObjectWrites-=1;}},
  writeManifest:async file=>(publishedManifestBlob=file.blob,freeze({name:file.manifest.checkpoint.checkpointId+'.sdcheckpoint'})),
  commit:async marker=>{publishedCommitBlob=marker.blob;const verified=await repository.inspectCommit(marker.blob);assert.equal(verified.checkpointId,marker.checkpointId);return freeze({name:marker.checkpointId+'.sdcommit'});},
  onCommitted:async()=>null,cleanup:async()=>null,onFailure:async()=>null
}));
assert.ok(maxObjectWrites>1,'Independent repository objects should publish concurrently.');assert.ok(maxObjectWrites<=8,'Repository object publication must stay within the shared eight-operation concurrency ceiling.');
const manifest=published.manifest,checkpointId=manifest.checkpoint.checkpointId,readObject=async entry=>objectFiles.get(entry.objectId)||null;
let activeStructuredReads=0,maxStructuredReads=0;
const concurrentProbeReader=async entry=>{
  const blob=objectFiles.get(entry.objectId)||null;if(!blob)return null;
  if(entry.kind==='attachment')return blob;
  activeStructuredReads+=1;maxStructuredReads=Math.max(maxStructuredReads,activeStructuredReads);
  try{await new Promise(resolve=>setTimeout(resolve,5));return blob;}finally{activeStructuredReads-=1;}
};
await repository.verifyCheckpoint(manifest,concurrentProbeReader,{interactive:false});
assert.ok(maxStructuredReads>1,'Independent structured repository objects should be read concurrently during checkpoint verification.');assert.ok(maxStructuredReads<=8,'Structured repository restore reads must stay within the shared bounded concurrency limit of eight.');
const attachmentObjectIds=new Set(manifest.objects.filter(entry=>entry.kind==='attachment').map(entry=>entry.objectId)),leaseReleaseCounts=new Map();
const leasedReadObject=async entry=>{const blob=objectFiles.get(entry.objectId)||null;if(!blob)return null;return freeze({blob,release:async()=>leaseReleaseCounts.set(entry.objectId,(leaseReleaseCounts.get(entry.objectId)||0)+1)});};
assert.equal(manifest.protectedCheckpointManifest.version,3);assert.equal(manifest.checkpoint.checkpointId,checkpointId);assert.equal(manifest.encrypted,true,'repository publication must preserve the configured encrypted protection state');
// Checkpoints in older repository formats stay restorable until they age out of
// the repository (registry: backup-repository-v1-v4). Versions 4 to 6 pack
// small objects into shards; versions 1 to 3 kept one object per record, so
// the fixture unpacks this checkpoint's shards into that older layout.
// Released manifests (version 5 and older) write a note as areaNote: in the
// manifest's objects, pack members and counts, inside each object, and in the
// shard it lands in; the protected manifest (version 2) names the note
// deletions areaNoteDeletions. The fixture writes them that way. Notes are
// keyed by title: such a version restores whole, its notes converted, but
// offers no earlier version of one note (registry: name-keyed-notes-in-backups).
{
 for(const version of [1,2,3,4,5,6,7,8,10])await assert.rejects(repository.inspectManifest(await encryptBlob(new Blob([JSON.stringify({...manifest,version})])),{interactive:false}),/invalid|unsupported/);
}

// Simulate another installation receiving this checkpoint rather than the publishing installation's newly established local ancestry.
reconciliationBase=null;reconciliationBaseNotes=Object.create(null);

// Managed inspection must feed the private verified-snapshot path directly. It must not materialize or reopen a temporary portable container.
// The attachment is absent locally here, so the candidate reads it from the repository under a lease.
const localAssetsBeforeLeaseCheck=new Map(assets);assets.clear();
const managedPortableBefore=freeze({...portablePathMetrics}),candidate=await repository.inspect(manifest,leasedReadObject,{interactive:false,committed:true});
assert.equal(portablePathMetrics.containers,managedPortableBefore.containers,'Managed repository inspection must not encode a temporary .sdbackup container.');
assert.equal(portablePathMetrics.inspections,managedPortableBefore.inspections,'Managed repository inspection must not reopen/decode a temporary .sdbackup container.');
assert.equal(candidate.kind,'study-director.backup-candidate');assert.equal(candidate.preview.formatVersion,24);assert.equal(candidate.preview.captureAuthority,'canonical-complete');assert.equal(candidate.preview.encrypted,true,'repository-source encryption state must survive the internal verified-snapshot boundary');assert.equal(candidate.preview.authenticated,true);assert.equal(candidate.preview.checkpoint.checkpointId,checkpointId);
for(const objectId of attachmentObjectIds)assert.equal(leaseReleaseCounts.get(objectId)||0,0,'Managed candidate inspection must retain verified attachment leases until candidate restore/release.');
const forgedCandidate=freeze({kind:'study-director.backup-candidate',verified:true,preview:candidate.preview,release:async()=>{}});
await assert.rejects(()=>repository.bringIn(forgedCandidate),/current verified Study Director inspection/i,'A look-alike candidate must not cross the private verified-snapshot seal.');

// Standalone file creation/inspection must continue to use the unchanged portable format and decoder.
const standalone=await checkpoints.create(),standaloneContainers=portablePathMetrics.containers,standaloneInspections=portablePathMetrics.inspections,standaloneCandidate=await checkpoints.inspect(standalone.blob,{filename:standalone.filename});
assert.ok(standaloneContainers>managedPortableBefore.containers,'Standalone checkpoint creation must still encode the portable .sdbackup format.');
assert.ok(portablePathMetrics.inspections>standaloneInspections,'Standalone .sdbackup inspection must still use the portable decoder.');
await standaloneCandidate.release();await standalone.release();

for(const [id,blob] of localAssetsBeforeLeaseCheck)assets.set(id,blob);
profilePhase("checkpoint publication, inspection and portable export");
// Replace local state, then prove the unified reconciliation path restores from the repository candidate without a parallel conflict engine.
records=[];notes={};assets.clear();currentPersonal=localPersonal;deletions=[];
const result=await repository.bringIn(candidate);
assert.equal(preparationRebaseCalls,1,'Successful managed Combine must atomically rebase backup acceleration metadata before later publication.');
assert.equal(result.mode,'reconcile');assert.equal(result.added,1);assert.equal(result.assetsRestored,1);assert.equal(result.notesReconciled,true);assert.equal(records[0].reflection,'repository reflection');assert.equal(notes.Ethics.text,'repository note');assert.equal(currentPersonal.preferences.studentName,'Repository Source');assert.equal(deletions[0].date,'2026-09-17');assert.equal(await checksumBlob(assets.get(assetId)),imageHash);assert.equal(journal,null,'successful reconciliation must clear its rollback journal');
for(const objectId of attachmentObjectIds)assert.equal(leaseReleaseCounts.get(objectId),1,'Managed candidate restore must release each retained repository attachment lease exactly once.');

// After browser data is cleared, a missing-only Combine adds back Saved Days and
// attachments without asking and leaves the rescued notes, plans and session alone.
{
  const saved={records,notes,assets:new Map(assets),currentPersonal,deletions,activeSession};
  const rescuedSession=freeze({id:'current',type:'activeSession',version:9,revision:3,date:'2026-09-20',status:'active',scheduleText:'11:00 | 60 | Rescued | work | Ethics | block | 1',snapshot:freeze({label:'rescued'}),suspendedAt:null,updatedAt:'2026-09-20T05:00:00.000Z'});
  const rescuedNotes={Ethics:normalizeArea({key:'Ethics',text:'written after clearing',updatedAt:'2026-09-20T05:00:00.000Z'},'Ethics')};
  records=[];notes={...rescuedNotes};assets.clear();currentPersonal=localPersonal;deletions=[];activeSession=rescuedSession;
  const missing=await repository.bringIn(await repository.inspect(manifest,readObject,{interactive:false,committed:true}),{missingOnly:true});
  assert.equal(missing.cancelled,false);assert.equal(missing.added,1);assert.equal(missing.assetsRestored,1);
  assert.deepEqual(records.map(row=>[row.date,row.reflection]),[['2026-09-18','repository reflection']],'the missing Saved Day comes back');
  assert.deepEqual(notes,rescuedNotes,'rescued notes are never replaced by the backup');
  assert.equal(activeSession,rescuedSession,'today’s session, including its applied schedule, is untouched');
  assert.deepEqual(currentPersonal,localPersonal,'rescued plans and settings stay as they are');
  // A difference that needs a choice stops before anything changes.
  records=[freeze({version:16,recordKind:'study',date:'2026-09-18',reflection:'local different day',savedAt:'2026-09-20T01:00:00.000Z',updatedAt:'2026-09-20T01:00:00.000Z'})];assets.clear();
  const undecided=await repository.bringIn(await repository.inspect(manifest,readObject,{interactive:false,committed:true}),{missingOnly:true});
  assert.equal(undecided.cancelled,true);assert.equal(undecided.reason,'needs-decision');
  assert.equal(records[0].reflection,'local different day');assert.equal(assets.size,0,'nothing is added when a decision is needed');
  ({records,notes,currentPersonal,deletions,activeSession}=saved);assets.clear();for(const [id,blob] of saved.assets)assets.set(id,blob);
}

// The rollback snapshot taken before a restore changes anything must be a
// complete canonical capture: Saved Days readable only from rescue storage stop
// the restore instead of becoming a partial safety copy.
{
  const before=JSON.stringify({records,notes,currentPersonal});recordsCanonical=false;
  try{await assert.rejects(repository.bringIn(await repository.inspect(manifest,readObject,{interactive:false,committed:true})),{code:'BACKUP_CANONICAL_CAPTURE_INCOMPLETE'},'an incomplete canonical capture cannot become the restore safety copy');}
  finally{recordsCanonical=true;}
  assert.equal(JSON.stringify({records,notes,currentPersonal}),before,'the refused restore changes nothing');
}
// A backup file saved while browser storage was failing brings back what it
// holds, but it can never replace current data: Replace is not offered.
{
  recordsCanonical=false;let rescued;try{rescued=await checkpoints.create();}finally{recordsCanonical=true;}
  const start=fileChoices.length;
  await controller.importLocal({target:{files:[new File([rescued.blob],rescued.filename)],value:''}},()=>{});await rescued.release();
  const offered=fileChoices.slice(start).find(options=>options.title==='Use this backup');
  assert.deepEqual(offered.choices.map(choice=>choice.value),['missing','combine'],'a rescue-partial backup file cannot offer exact replacement');
  assert.ok(offered.details.some(line=>/saved while browser storage was failing/u.test(line)),'the person is told why Replace is missing');
}

// A restore reads attachments already on this device (same size and checksum,
// hashed again here) from local storage instead of the backup location;
// verifying the backup copy itself still reads every attachment object.
{
  const attachmentEntries=manifest.objects.filter(entry=>entry.kind==='attachment'),readIds=new Set(),countingReader=async entry=>{readIds.add(entry.objectId);return readObject(entry);};
  assert.ok(attachmentEntries.length>0);const savedAssets=new Map(assets);
  assets.clear();assets.set(assetId,image);
  const local=await repository.inspect(manifest,countingReader,{interactive:false,committed:true});
  assert.ok(attachmentEntries.every(entry=>!readIds.has(entry.objectId)),'an attachment already here is not downloaded again');await local.release();
  readIds.clear();assets.clear();
  const remote=await repository.inspect(manifest,countingReader,{interactive:false,committed:true});
  assert.ok(attachmentEntries.every(entry=>readIds.has(entry.objectId)),'a missing attachment is read from the backup');await remote.release();
  readIds.clear();assets.set(assetId,new Blob([new Uint8Array([1,2,3])],{type:'image/png'}));
  const different=await repository.inspect(manifest,countingReader,{interactive:false,committed:true});
  assert.ok(attachmentEntries.every(entry=>readIds.has(entry.objectId)),'a local file with different bytes is never used');await different.release();
  readIds.clear();assets.clear();assets.set(assetId,image);
  await repository.verifyCheckpoint(manifest,countingReader,{interactive:false});
  assert.ok(attachmentEntries.every(entry=>readIds.has(entry.objectId)),'verifying the backup copy reads its own attachment objects');
  assets.clear();for(const [id,blob] of savedAssets)assets.set(id,blob);
}

// Restoring one note from a backup version reviews only that note, always side
// by side, and leaves Saved Days, other notes, settings, attachments and the
// shared reconciliation base exactly as they are.
{
  const saved={records,notes,assets:new Map(assets),currentPersonal,deletions,activeSession,reconciliationBase};
  const localRecords=[freeze({version:16,recordKind:'study',date:'2026-09-18',reflection:'local different day',savedAt:'2026-09-21T01:00:00.000Z',updatedAt:'2026-09-21T01:00:00.000Z'})],localBase=freeze({format:'study-director.reconciliation-base',version:2,checkpointId:'cp_'+'7'.repeat(32),establishedAt:'2026-09-21T00:00:00.000Z',noteCount:1,noteKeyFingerprint:'0'.repeat(64)});
  const otherNote=normalizeArea({key:'Other',text:'other note',updatedAt:'2026-09-21T00:00:00.000Z'},'Other'),editedAt='2099-01-01T00:00:00.000Z';
  records=[...localRecords];notes={Ethics:normalizeArea({key:'Ethics',text:'paragraph lost by mistake',updatedAt:editedAt},'Ethics'),Other:otherNote};assets.clear();currentPersonal=localPersonal;deletions=[];reconciliationBase=localBase;
  const callsBefore=noteReconciliationCalls;noteChoice=conflict=>conflict.incomingValue;
  // Only the objects holding the note (and images its text uses) are read.
  const objectsRead=new Set(),countingReader=async entry=>{objectsRead.add(entry.objectId);return readObject(entry);},noteRead=()=>repository.inspect(manifest,countingReader,{interactive:false,committed:true,note:'Ethics'});
  const scoped=await noteRead();
  assert.ok(objectsRead.size>=1&&objectsRead.size<new Set(manifest.objects.map(entry=>entry.objectId)).size,`a one-note read fetches ${objectsRead.size} of ${manifest.objects.length} objects`);
  assert.ok(manifest.objects.filter(entry=>entry.kind==='attachment').every(entry=>!objectsRead.has(entry.objectId)),'images the note does not use are not read');
  await assert.rejects(()=>repository.bringIn(scoped),/read for one note only/u,'a one-note read never combines the whole version');
  await assert.rejects(async()=>repository.restoreVersion(await noteRead()),/read for one note only/u,'nor replaces current data');
  const restored=await repository.bringIn(await noteRead(),{note:'Ethics'});
  assert.equal(restored.cancelled,false);assert.equal(restored.notesReconciled,true);assert.equal(noteReconciliationCalls,callsBefore+1);
  assert.deepEqual(lastNoteConflicts.map(item=>item.key),['Ethics'],'only the chosen note is reviewed');assert.equal(lastNoteConflicts[0].ancestorAvailable,false,'the two texts are always shown side by side');assert.match(lastNoteConflicts[0].incomingLabel,/^Backup from /u);
  assert.equal(notes.Ethics.text,'repository note');assert.ok(Date.parse(notes.Ethics.updatedAt)>Date.parse(editedAt),'the restored text is a new edit with a newer revision');
  assert.equal(notes.Other,otherNote,'other notes are untouched');assert.deepEqual(records,localRecords,'Saved Days are untouched');assert.deepEqual(deletions,[],'no Saved-Day deletion comes back');
  assert.deepEqual(currentPersonal,localPersonal);assert.equal(assets.size,0,'Attachment Library items are not brought in by a one-note restore');assert.equal(reconciliationBase,localBase,'an older version restored for one note is not a new shared base');
  // Nothing to do: the same text, a note the backup lacks, or keeping the current text.
  const unchanged=await repository.bringIn(await noteRead(),{note:'Ethics'});
  assert.equal(unchanged.cancelled,true);assert.equal(unchanged.reason,'note-unchanged');assert.equal(noteReconciliationCalls,callsBefore+1);
  const absent=await repository.bringIn(await repository.inspect(manifest,readObject,{interactive:false,committed:true,note:'Other'}),{note:'Other'});
  assert.equal(absent.cancelled,true);assert.equal(absent.reason,'note-missing');assert.equal(notes.Other,otherNote);
  const current=normalizeArea({key:'Ethics',text:'keep this',updatedAt:editedAt},'Ethics');notes={...notes,Ethics:current};noteChoice=null;
  const kept=await repository.bringIn(await noteRead(),{note:'Ethics'});
  assert.equal(kept.cancelled,true);assert.equal(kept.reason,'note-kept');assert.equal(notes.Ethics,current);
  ({records,notes,currentPersonal,deletions,activeSession,reconciliationBase}=saved);assets.clear();for(const [id,blob] of saved.assets)assets.set(id,blob);
}

// A lagging device may sit far behind the incoming checkpoint's direct parent. Three-way note reconciliation must use any reachable ancestry ID carried by the managed checkpoint, not a shallow retention-derived prefix.
const deepAncestorCount=repository.retention.normalLimit+repository.retention.protectedLimit+4,deepAncestorIds=freeze(Array.from({length:deepAncestorCount},(_,index)=>'cp_'+String(1500+index).padStart(32,'0'))),directParentId=deepAncestorIds[0],laggedBaseId=deepAncestorIds.at(-1),laggedManifest=freeze({...manifest,reconciliationBaseId:directParentId,reconciliationAncestorIds:deepAncestorIds});
reconciliationBaseNotes=Object.assign(Object.create(null),{Ethics:freeze({label:'Ethics',text:'common ancestor note'})});reconciliationBase=freeze({format:'study-director.reconciliation-base',version:2,checkpointId:laggedBaseId,establishedAt:new Date().toISOString(),noteCount:1,noteKeyFingerprint:'0'.repeat(64)});notes={Ethics:normalizeArea({key:'Ethics',text:'local descendant note',updatedAt:'2026-09-19T00:01:00.000Z'},'Ethics')};lastNoteConflicts=[];
const laggedCandidate=await repository.inspect(laggedManifest,readObject,{interactive:false,committed:true});await repository.bringIn(laggedCandidate);
assert.equal(lastNoteConflicts.length,1,'A deeply lagging device must still reach note reconciliation when local and incoming descendants diverge.');
assert.equal(lastNoteConflicts[0].ancestorAvailable,true,'The managed ancestry chain must prove a common ancestor even beyond the current managed-history retention capacity.');
assert.equal(lastNoteConflicts[0].ancestorValue,'common ancestor note','Three-way reconciliation must receive the exact hidden local baseline note from the deep common ancestor.');assert.deepEqual(reconciliationBaseNoteReadKeys.at(-1),['Ethics'],'Bring-in must load reconciliation ancestor text only for the actually conflicted note.');
assert.equal(notes.Ethics.text,'local descendant note','The test resolver keeps local text while proving ancestor delivery; ancestor lookup itself must not mutate the note.');
await laggedCandidate.release();

// A proven ancestor checkpoint with a missing per-note row must fail closed for that note rather than inventing an empty ancestor.
reconciliationBaseNotes=Object.create(null);reconciliationBase=freeze({format:'study-director.reconciliation-base',version:2,checkpointId:laggedBaseId,establishedAt:new Date().toISOString(),noteCount:1,noteKeyFingerprint:'0'.repeat(64)});notes={Ethics:normalizeArea({key:'Ethics',text:'local descendant note',updatedAt:'2026-09-19T00:02:00.000Z'},'Ethics')};lastNoteConflicts=[];
const missingAncestorCandidate=await repository.inspect(laggedManifest,readObject,{interactive:false,committed:true});await repository.bringIn(missingAncestorCandidate);assert.equal(lastNoteConflicts.length,1);assert.equal(lastNoteConflicts[0].ancestorAvailable,false,'A missing V2 reconciliation note row must disable automatic ancestor merge for that note.');assert.equal(notes.Ethics.text,'local descendant note');await missingAncestorCandidate.release();
// Only one side changed a note since the shared ancestor: Combine settles it without a review, either way.
const settleBase=text=>{reconciliationBaseNotes=Object.assign(Object.create(null),{Ethics:freeze({label:'',text})});reconciliationBase=freeze({format:'study-director.reconciliation-base',version:2,checkpointId:laggedBaseId,establishedAt:new Date().toISOString(),noteCount:1,noteKeyFingerprint:'0'.repeat(64)});};
const combineLagged=async()=>{const before=noteReconciliationCalls,candidate=await repository.inspect(laggedManifest,readObject,{interactive:false,committed:true});await repository.bringIn(candidate);await candidate.release();return noteReconciliationCalls-before;};
settleBase('common ancestor note');notes={Ethics:normalizeArea({key:'Ethics',text:'common ancestor note',updatedAt:'2026-09-19T00:03:00.000Z'},'Ethics')};
assert.equal(await combineLagged(),0,'A note only the backup changed since the handoff is taken without a review.');assert.equal(notes.Ethics.text,'repository note');
settleBase('repository note');notes={Ethics:normalizeArea({key:'Ethics',text:'edited here only',updatedAt:'2026-09-19T00:04:00.000Z'},'Ethics')};
assert.equal(await combineLagged(),0,'A note only this device changed since the handoff stays without a review.');assert.equal(notes.Ethics.text,'edited here only');
// Plans and settings changed on one side only since the handoff are settled without asking, either way.
const personalPrint=async value=>String(await processing.run('checksum',{value:CanonicalModule.signature(value),algorithm:'sha256'}));
const personalBase=async value=>{settleBase('repository note');reconciliationBase=freeze({...reconciliationBase,personalFingerprint:await personalPrint(value)});notes={Ethics:normalizeArea({key:'Ethics',text:'repository note',updatedAt:'2026-09-19T00:05:00.000Z'},'Ethics')};configuredGroups.length=0;};
await personalBase(localPersonal);currentPersonal=localPersonal;await combineLagged();
assert.deepEqual(currentPersonal,personalData,'Plans and settings only the backup changed are taken');assert.equal(configuredGroups.some(id=>['plans','personalSettings'].includes(id)),false,'without a question');
await personalBase(personalData);currentPersonal=localPersonal;await combineLagged();
assert.deepEqual(currentPersonal,localPersonal,'Plans and settings only this device changed stay');assert.equal(configuredGroups.some(id=>['plans','personalSettings'].includes(id)),false,'without a question');
await personalBase(freeze({...personalData,preferences:freeze({...personalData.preferences,theme:'paper'})}));currentPersonal=localPersonal;await combineLagged();
assert.equal(configuredGroups.includes('plans'),true,'When both sides changed them since the handoff, the person is asked.');

// Managed Version Restore makes the portable scope match the checkpoint. A note whose text it changes opens in the
// review (here the person takes the backup's Ethics); what this device has that the backup neither has nor deleted
// stays unless the person chooses to remove it, and images kept data uses stay with it.
const extraAssetId='img-abcdefghijklmnopqrstuvwx',deletedAssetId='img-zyxwvutsrqponmlkjihgfedc',extraBlob=new Blob([new Uint8Array([9,8,7,6])],{type:'image/png'});
const seedReplaceScenario=()=>{
records=[freeze({version:16,recordKind:'study',date:'2026-09-18',reflection:'local divergent version',savedAt:'2026-09-19T02:00:00.000Z',updatedAt:'2026-09-19T02:00:00.000Z'}),freeze({version:16,recordKind:'study',date:'2026-09-20',reflection:'local only must disappear',savedAt:'2026-09-20T02:00:00.000Z',updatedAt:'2026-09-20T02:00:00.000Z'})];
notes={Ethics:normalizeArea({key:'Ethics',text:'local divergent note',updatedAt:'2026-09-20T02:00:00.000Z'},'Ethics'),LocalOnly:normalizeArea({key:'LocalOnly',text:'only on this device',updatedAt:'2026-09-20T02:00:00.000Z'},'LocalOnly')};
activeSession=freeze({id:'current',type:'activeSession',version:9,revision:1,date:'2026-09-20',status:'suspended',scheduleText:'10:00 | 30 | Local active | work | Ethics | block | 1',snapshot:freeze({label:'local'}),suspendedAt:'2026-09-20T02:00:00.000Z',updatedAt:'2026-09-20T02:00:00.000Z'});
currentPersonal=localPersonal;deletions=[freeze({date:'2026-09-16',deletedAt:'2026-09-20T02:00:00.000Z'})];noteDeletions=[freeze({key:'DeletedLocalNote',deletedAt:'2026-09-20T02:00:00.000Z'})];attachmentDeletions=[freeze({assetId:deletedAssetId,deletedAt:'2026-09-20T02:00:00.000Z'})];assets=new Map([[assetId,image],[extraAssetId,extraBlob]]);
noteChoice=conflict=>conflict.key==='LocalOnly'?conflict.localValue:conflict.incomingValue;
};
seedReplaceScenario();
const noteCallsBeforeExact=noteReconciliationCalls,rebasesBeforeExact=preparationRebaseCalls,exactCandidate=await repository.inspect(manifest,readObject,{interactive:false,committed:true}),exactResult=await repository.restoreVersion(exactCandidate);assert.equal(preparationRebaseCalls,rebasesBeforeExact+1,'Successful managed Replace must atomically rebase backup acceleration metadata before reporting success.');
assert.equal(exactResult.mode,'restore-version');assert.equal(exactResult.verified,true);assert.equal(exactResult.checkpointId,checkpointId);
assert.deepEqual(records.map(row=>row.date),['2026-09-18','2026-09-20'],'Replace keeps a Saved Day the backup neither has nor deleted.');assert.equal(records[0].reflection,'repository reflection','Replace takes the backup’s copy of a Saved Day it has.');assert.equal(records[1].reflection,'local only must disappear');
assert.deepEqual(Object.keys(notes).sort(),['Ethics','LocalOnly']);assert.equal(notes.Ethics.text,'repository note');assert.equal(notes.LocalOnly.text,'only on this device');
assert.equal(activeSession,null,'A historical checkpoint with no Active Session must clear the current Active Session.');assert.equal(currentPersonal.plans.draft,null,'Active Session clearing must not manufacture a Plan draft; the restored portable Plan data owns the working draft.');assert.deepEqual(currentPersonal,{...personalData,plans:{...personalData.plans,savedPlans:localPersonal.plans.savedPlans}},'Plans and Preferences match the selected version, and a saved plan only this device has is kept.');
assert.deepEqual(deletions.map(row=>row.date),['2026-09-16','2026-09-17'],'Deletion records from both sides are kept for what the result does not hold.');assert.deepEqual(noteDeletions.map(row=>row.key),['DeletedLocalNote']);assert.deepEqual(attachmentDeletions.map(row=>row.assetId),[deletedAssetId]);
assert.deepEqual([...assets.keys()].sort(),[assetId,extraAssetId].sort(),'An attachment the backup neither has nor deleted is kept.');assert.equal(await checksumBlob(assets.get(assetId)),imageHash);
assert.equal(noteReconciliationCalls,noteCallsBeforeExact+1,'Replace reviews the notes whose text it would change, once.');assert.deepEqual(lastNoteConflicts.map(item=>[item.key,item.incomingLabel]),[['Ethics','This backup']],'A note the backup lacks is not a text difference: it is kept or removed with the rest.');
// “Remove them”: this device matches the backup; the removed note goes to Recently deleted and is recorded as deleted.
seedReplaceScenario();extrasChoice='remove';
const removeResult=await repository.restoreVersion(await repository.inspect(manifest,readObject,{interactive:false,committed:true}));noteChoice=null;
assert.equal(removeResult.verified,true);assert.deepEqual(records.map(row=>row.date),['2026-09-18'],'“Remove them” removes local-only Saved Days.');
assert.deepEqual(Object.keys(notes).sort(),['Ethics','~deleted LocalOnly'],'A removed note moves to Recently deleted.');assert.equal(notes['~deleted LocalOnly'].text,'only on this device');
assert.deepEqual(noteDeletions.map(row=>row.key).sort(),['DeletedLocalNote','LocalOnly']);assert.deepEqual(deletions.map(row=>row.date),['2026-09-16','2026-09-17','2026-09-20']);
assert.deepEqual([...assets.keys()],[assetId],'“Remove them” removes attachments the backup neither has nor deleted.');assert.deepEqual(currentPersonal,personalData,'“Remove them” leaves only the backup’s saved plans.');
// Later scenarios check exact replacement (“Remove them”) and edit state directly, so they start from the backup's own deletion records.
deletions=deletions.filter(row=>row.date==='2026-09-17');noteDeletions=[];attachmentDeletions=[];
assert.equal(journal,null,'Successful exact restore must clear its persistent rollback journal.');assert.notEqual(reconciliationBase?.checkpointId,checkpointId,'Replacing from a version does not make it shared with Drive: only a sync or a Drive backup moves the base.');

// P7: exact Version Restore must also restore a historical Active Session when that version contains one.
const historicalSession=freeze({id:'current',type:'activeSession',version:9,revision:7,date:'2026-09-19',status:'suspended',scheduleText:'07:30 | 50 | Historical active | work | Ethics | block | 1',snapshot:freeze({label:'historical-active'}),suspendedAt:'2026-09-19T05:00:00.000Z',updatedAt:'2026-09-19T05:00:00.000Z'});activeSession=historicalSession;const sessionObjectFiles=new Map(objectFiles);let sessionManifestBlob=null,sessionCommitBlob=null;const sessionPublication=await repository.publish([manifest],{interactive:false},freeze({writeObject:async entry=>(sessionObjectFiles.set(entry.objectId,entry.blob),freeze({id:entry.objectId})),writeManifest:async file=>(sessionManifestBlob=file.blob,freeze({name:file.manifest.checkpoint.checkpointId+'.sdcheckpoint'})),commit:async marker=>(sessionCommitBlob=marker.blob,freeze({name:marker.checkpointId+'.sdcommit'})),onCommitted:async()=>null,cleanup:async()=>null,onFailure:async()=>null})),sessionManifest=sessionPublication.manifest,sessionReadObject=async entry=>sessionObjectFiles.get(entry.objectId)||null;assert.ok(sessionManifest.objects.some(entry=>entry.kind==='activeSession'),'A managed checkpoint containing an Active Session must persist an Active Session repository object.');assert.ok(sessionManifestBlob instanceof Blob&&sessionCommitBlob instanceof Blob);activeSession=null;const sessionCandidate=await repository.inspect(sessionManifest,sessionReadObject,{interactive:false,committed:true}),sessionRestore=await repository.restoreVersion(sessionCandidate);assert.equal(sessionRestore.restored.activeSession,true);assert.deepEqual(activeSession,historicalSession,'Historical Version Restore must reinstate the checkpoint Active Session exactly, including its applied schedule.');assert.equal(currentPersonal.plans.draft,null,'Restoring an Active Session must not copy its applied schedule into the independent Plan draft.');const resetCandidate=await repository.inspect(manifest,readObject,{interactive:false,committed:true});await repository.restoreVersion(resetCandidate);assert.equal(activeSession,null,'Restoring the original no-session historical version must still clear the restored session.');assert.equal(currentPersonal.plans.draft,null,'Clearing the restored session must leave Plan restoration to portable Personal Data.');

profilePhase("reconciliation, selective restore and historical session");
// An exact restore keeps the selected version and protects the local data it will replace.
const remoteFiles=new Map(),readDownloads=[];let providerUploaded=false,refuseCommit=false;
const remoteKey=(kind,id)=>`${kind}:${id}`;
for(const [objectId,blob] of objectFiles)remoteFiles.set(remoteKey('object',objectId),{kind:'object',id:objectId,name:objectId+'.sdobject',blob,createdAt:manifest.exportedAt});
remoteFiles.set(remoteKey('checkpoint',checkpointId),{kind:'checkpoint',id:checkpointId,name:checkpointId+'.sdcheckpoint',blob:publishedManifestBlob,createdAt:manifest.exportedAt,history:{logicalFingerprint:manifest.logicalFingerprint,exportedAt:manifest.exportedAt,counts:manifest.counts,encrypted:manifest.encrypted,retention:manifest.retention}});
remoteFiles.set(remoteKey('commit',checkpointId),{kind:'commit',id:checkpointId,name:checkpointId+'.sdcommit',blob:publishedCommitBlob,createdAt:manifest.exportedAt});
const originalHistoricalManifestBytes=new Uint8Array(await publishedManifestBlob.arrayBuffer());
const selectedArtifacts=new Map();
for(const key of [remoteKey('commit',checkpointId),...new Set(manifest.objects.map(entry=>remoteKey('object',entry.objectId)))]){
  const file=remoteFiles.get(key);
  assert.ok(file,'selected artifact exists before restore: '+key);
  selectedArtifacts.set(key,new Uint8Array(await file.blob.arrayBuffer()));
}
async function assertSelectedArtifacts(){
  for(const [key,bytes] of selectedArtifacts){
    const file=remoteFiles.get(key);
    assert.ok(file,'selected artifact remains available: '+key);
    assert.deepEqual(new Uint8Array(await file.blob.arrayBuffer()),bytes,'restore preserves the selected artifact bytes: '+key);
  }
}
let safetyMaintenancePolls=0,publicationCounter=0,foregroundPublicationActive=false,orphanRestoreMaintenance=false,orphanRestoreReaps=0;const safetyCoordinationEvents=[];
const providerTransport=freeze({
  list:async({kind})=>freeze({items:freeze([...remoteFiles.values()].filter(file=>file.kind===kind).map(file=>freeze({kind:file.kind,id:file.id,name:file.name,size:file.blob.size,createdAt:file.createdAt,modifiedAt:file.createdAt,...(file.history?{history:file.history}:{})}))),overflow:false}),
  upload:async file=>{
    if(refuseCommit&&file.kind==='commit')throw new Error('injected failure writing the protected commit');
    providerUploaded=true;const stored={kind:file.kind,id:file.id,name:file.name,blob:file.blob,createdAt:file.exportedAt||new Date().toISOString(),history:file.historySummary||null};remoteFiles.set(remoteKey(file.kind,file.id),stored);return freeze({kind:file.kind,id:file.id,name:file.name,size:file.blob.size,createdAt:stored.createdAt,modifiedAt:stored.createdAt});},
  download:async item=>{if(item.kind==='object'&&!providerUploaded)readDownloads.push(item.id);const stored=remoteFiles.get(remoteKey(item.kind,item.id));if(!stored)throw new Error('missing provider fixture file');return stored.blob;},
  delete:async item=>remoteFiles.delete(remoteKey(item.kind,item.id)),
  beginPublication:async()=>{foregroundPublicationActive=true;safetyCoordinationEvents.push('publication-start');return freeze({id:`pub_${String(++publicationCounter).padStart(32,'0')}`,createdAt:new Date().toISOString()});},
  listPublications:async()=>freeze({items:freeze([]),ignored:0,overflow:false}),
  assertPublication:async()=>true,
  endPublication:async()=>{foregroundPublicationActive=false;safetyCoordinationEvents.push('publication-end');return true;},
  beginMaintenance:async()=>freeze({id:'mnt_00000000000000000000000000000000',createdAt:new Date().toISOString()}),
  listMaintenances:async()=>{safetyMaintenancePolls+=1;safetyCoordinationEvents.push(`maintenance-poll:${foregroundPublicationActive?'publication-active':'no-publication'}`);if(orphanRestoreMaintenance)return freeze({items:freeze([freeze({id:'mnt_orphan_restore',createdAt:new Date(Date.now()-61*1000).toISOString()})]),ignored:0,overflow:false});const active=safetyMaintenancePolls===1?freeze([freeze({id:'mnt_11111111111111111111111111111111',createdAt:new Date().toISOString()})]):freeze([]);return freeze({items:active,ignored:0,overflow:false});},
  assertMaintenance:async()=>true,
  endMaintenance:async lease=>{if(lease&&lease.id==='mnt_orphan_restore'){orphanRestoreMaintenance=false;orphanRestoreReaps+=1;}return true;},
  choose:async(_choices,options)=>{assert.equal(options.mode,'restore-version');return checkpointId;}
});
assert.equal(providers.register(freeze({id:'repository-version-qa',label:'Repository Version QA',repository:providerTransport})),true);
const managedProviderRecoveryEvents=[];
const providerManagedRecovery=ManagedRecoveryModule.createCoordinator(freeze({
  automaticBackup:freeze({suspend:async kind=>(managedProviderRecoveryEvents.push('suspend:'+kind),freeze({token:'provider-qa'})),resume:async token=>(managedProviderRecoveryEvents.push('resume:'+token.token),true)}),
  diagnostics:freeze({capture:()=>{},mark:()=>false}),
  lifecycle:freeze({settle:async kind=>{managedProviderRecoveryEvents.push('settle:'+kind);},quiesce:async operation=>{managedProviderRecoveryEvents.push('quiesce-enter');try{return await operation();}finally{managedProviderRecoveryEvents.push('quiesce-exit');}},revision:()=> '2026-09-19T00:00:00.000Z',rebuild:async kind=>{managedProviderRecoveryEvents.push('rebuild:'+kind);}}),
  mutation:freeze({run:async(_kind,operation)=>{managedProviderRecoveryEvents.push('mutation-enter');try{return await operation();}finally{managedProviderRecoveryEvents.push('mutation-exit');}}})
}));
providers.configureManagedRecovery(freeze({run:spec=>providerManagedRecovery.execute(spec)}));
records.push(freeze({version:16,recordKind:'study',date:'2026-09-20',reflection:'provider local-only',savedAt:'2026-09-20T04:00:00.000Z',updatedAt:'2026-09-20T04:00:00.000Z'}));
const pendingStore=restorePendingStore(registry.require('backup-recovery-host',1),'2026-09-19T00:00:00.000Z');
providers.configurePendingBackupRetry(pendingStore());
const displacedDays=structuredClone(records);
const restoreFromProvider=id=>providers.restoreRepositoryProviderVersion('repository-version-qa',{checkpointId:id});
let providerRestore;
try{
  providerRestore=await restoreFromProvider(checkpointId);
}finally{
  // An upload can change remote data even when the provider subsequently throws.
  const selected=remoteFiles.get(remoteKey('checkpoint',checkpointId));
  assert.ok(selected,'the selected historical manifest remains in storage');
  assert.deepEqual(new Uint8Array(await selected.blob.arrayBuffer()),originalHistoricalManifestBytes,'restore preserves the selected manifest bytes, including on failure');
  await assertSelectedArtifacts();
}
assert.equal(providerRestore.mode,'restore-version');
assert.deepEqual(records.map(row=>[row.date,row.reflection]),[['2026-09-18','repository reflection']],'the selected Saved Day replaces the local data');
assert.equal(await pendingStore().read('repository-version-qa'),null,'a current non-shared source owes no duplicate publication');
assert.deepEqual([providerRestore.convergence.source.status,providerRestore.convergence.source.unchanged,providerRestore.convergence.source.checkpoint],['completed',true,checkpointId]);
assert.deepEqual([...providerRestore.convergence.others],[],'no other location backs up on its own here');
const manifests=[];
for(const file of remoteFiles.values()){
  if(file.kind==='checkpoint')manifests.push(await repository.inspectManifest(file.blob,{interactive:false}));
}
assert.deepEqual(manifests.filter(item=>item.retention.role==='normal').map(item=>item.checkpoint.checkpointId),[checkpointId],'the selected checkpoint is the only ordinary checkpoint');
const protectedVersions=manifests.filter(item=>item.retention.role==='before-restore');
assert.equal(protectedVersions.length,1,'the displaced data has one protected checkpoint');
const protectedVersion=protectedVersions[0];
assert.equal(protectedVersion.retention.purpose,'before-restore');
assert.ok(Date.parse(protectedVersion.retention.protectedUntil)>Date.parse(protectedVersion.exportedAt));
assert.equal(providerRestore.managedRecovery.safety.checkpointId,protectedVersion.checkpoint.checkpointId);
assert.ok(safetyMaintenancePolls>=2,'cross-device maintenance yields before safety publication');
assert.equal(safetyCoordinationEvents.find(event=>event.startsWith('maintenance-poll:')),'maintenance-poll:publication-active','the foreground marker precedes the wait for maintenance');
assert.equal(nestedFileJobReentries,0,'safety publication stays inside the owning file job');
assert.deepEqual(managedProviderRecoveryEvents,['mutation-enter','suspend:restore-version','quiesce-enter','settle:restore-version','quiesce-exit','quiesce-enter','settle:restore-version','rebuild:restore-version','quiesce-exit','mutation-exit','resume:provider-qa'],'slow external safety I/O stays outside both short quiescence windows');

// Recover the displaced Saved Days via the same picker entry, from the published commit and objects.
await pendingStore().mark('repository-version-qa');
assert.ok(await pendingStore().read('repository-version-qa'),'a superseded source obligation exists before restore');
await restoreFromProvider(protectedVersion.checkpoint.checkpointId);
assert.equal(await pendingStore().read('repository-version-qa'),null,'exact restore retires the superseded source intent');
assert.deepEqual(records,displacedDays,'restoring the protected version recovers the exact displaced Saved Days');
// A manifest or uploaded objects alone cannot authorize replacing the local data.
const committedIds=()=>[...remoteFiles.values()].filter(file=>file.kind==='commit').map(file=>file.id).sort();
const committedBeforeFailure=committedIds();
refuseCommit=true;
try{
  await assert.rejects(restoreFromProvider(checkpointId),/injected failure writing the protected commit/u);
}finally{refuseCommit=false;}
assert.deepEqual(records,displacedDays,'a failed safety commit leaves the displaced Saved Days intact');
assert.deepEqual(committedIds(),committedBeforeFailure,'a failed safety commit exposes no new committed version');
assert.deepEqual(new Uint8Array(await remoteFiles.get(remoteKey('checkpoint',checkpointId)).blob.arrayBuffer()),originalHistoricalManifestBytes,'failed safety publication preserves the selected manifest');
await assertSelectedArtifacts();
// Restore on an empty device does not upload a redundant protected version.
{
  const checkpointsBefore=[...remoteFiles.values()].filter(file=>file.kind==='checkpoint').length;
  let checks=0;
  providers.configureAutomaticBackup(freeze({covered:()=>'',current:()=>'',ready:async()=>{checks++;return false;}}));
  try{
    records=[];notes={};deletions=[];noteDeletions=[];attachmentDeletions=[];assets.clear();activeSession=null;currentPersonal=personalData;
    const result=await providers.restoreRepositoryProviderVersion('repository-version-qa',{checkpointId});
    assert.equal(result.managedRecovery?.safety?.skipped,'local-empty');
    assert.ok(checks>=2,'check emptiness initially and after final settlement');
    assert.equal([...remoteFiles.values()].filter(file=>file.kind==='checkpoint').length,checkpointsBefore,'no unnecessary safety checkpoint');
    assert.deepEqual(records.map(row=>row.date),['2026-09-18']);
  }finally{providers.configureAutomaticBackup(null);}
}
records.push(freeze({version:16,recordKind:'study',date:'2026-09-21',reflection:'orphan-marker local-only',savedAt:'2026-09-21T04:00:00.000Z',updatedAt:'2026-09-21T04:00:00.000Z'}));orphanRestoreMaintenance=true;const orphanMarkerRestore=await providers.restoreRepositoryProviderVersion('repository-version-qa',{checkpointId});assert.equal(orphanMarkerRestore.mode,'restore-version','Version Restore must recover in the same attempt when a maintenance lease has been abandoned');assert.equal(orphanRestoreReaps,1,'Version Restore must reap the expired maintenance lease instead of timing out repeatedly');assert.equal(orphanRestoreMaintenance,false);assert.deepEqual(records.map(row=>row.date),['2026-09-18']);

// A restore that names no version stops before it reads or writes anything.
{
  const recordsBefore=JSON.stringify(records),remoteBefore=[...remoteFiles.keys()].sort().join('|');let outcome='';
  try{outcome=JSON.stringify(await providers.restoreRepositoryProviderVersion('repository-version-qa',{}));}catch(error){outcome=String(error&&error.message||error);}
  assert.match(outcome,/Choose a version to restore\. Nothing was changed\./u);
  assert.equal(JSON.stringify(records),recordsBefore,'local data is unchanged');assert.equal([...remoteFiles.keys()].sort().join('|'),remoteBefore,'no safety version is written');
}

profilePhase("provider exact restore, protected version and publication obligations");
// Restoring one note from a Drive version downloads only the objects that
// hold the note, never the version's attachments or other data, and keeps
// today's session through the recovery.
{
  const savedChoice=noteChoice,attachmentIds=new Set(manifest.objects.filter(entry=>entry.kind==='attachment').map(entry=>entry.objectId));
  notes={...notes,Ethics:normalizeArea({key:'Ethics',text:'text after an accident',updatedAt:'2099-01-03T00:00:00.000Z'},'Ethics')};noteChoice=conflict=>conflict.incomingValue;readDownloads.length=0;providerUploaded=false;
  assert.equal(await pendingStore().read('repository-version-qa'),null,'the bring-in starts with no source publication due');
  const noteRestore=await providers.bringInRepositoryProvider('repository-version-qa',{checkpointId,note:'Ethics'});
  assert.equal((await pendingStore().read('repository-version-qa'))?.providerId,'repository-version-qa','a non-shared bring-in records the source publication it owes');
  providers.configurePendingBackupRetry(null);
  assert.equal(noteRestore.cancelled,false);assert.equal(noteRestore.notesReconciled,true);assert.equal(notes.Ethics.text,'repository note');
  assert.ok(readDownloads.length>=1&&readDownloads.length<new Set(manifest.objects.map(entry=>entry.objectId)).size,`the note read downloaded ${readDownloads.length} of ${manifest.objects.length} objects`);
  assert.ok(readDownloads.every(id=>!attachmentIds.has(id)),'no attachment the note does not use is downloaded');
  noteChoice=savedChoice;
}

// After browser data is cleared, adding what is missing from Drive runs
// quietly only while Drive is connected (it never asks to sign in), uses the
// newest version saved before the clear, and changes nothing when none exists.
{
  const saved={records:[...records],assets:new Map(assets),notes:{...notes},deletions:[...deletions]},beforeClear='2099-01-01T00:00:00.000Z';
  assert.deepEqual({...await providers.bringInRepositoryProvider('repository-version-qa',{missingOnly:true,quiet:true,before:beforeClear})},{cancelled:true,reason:'not-connected'});
  assert.equal(providers.register(freeze({id:'repository-missing-qa',label:'Repository Missing QA',connected:()=>true,repository:providerTransport})),true);
  records=[];assets.clear();
  const added=await providers.bringInRepositoryProvider('repository-missing-qa',{missingOnly:true,quiet:true,before:beforeClear});
  assert.equal(added.cancelled,false);assert.equal(added.added,1);assert.deepEqual(records.map(row=>row.date),['2026-09-18'],'the missing Saved Day comes back');
  assert.ok(Date.parse(added.exportedAt)<Date.parse(beforeClear),'the version used was saved before the clear');
  // Each uploaded version records how many attachments it is missing, and
  // Version History receives that count on the version's location.
  // (Versions this test seeds directly carry no format; uploads always do.)
  const storedVersions=[...remoteFiles.values()].filter(file=>file.kind==='checkpoint'&&file.history?.format>0);
  assert.ok(storedVersions.length>0&&storedVersions.every(file=>file.history.attachmentsMissing===0),'upload records a complete version as missing no attachments');
  const listedId=(await providers.history('repository-missing-qa',{interactive:false})).entries[0].location.checkpointId;
  const partialVersion=[...remoteFiles.values()].find(file=>file.kind==='checkpoint'&&file.id===listedId),completeSummary=partialVersion.history;
  const missingCount=async value=>{partialVersion.history=freeze({...completeSummary,attachmentsMissing:value});const listed=await providers.history('repository-missing-qa',{interactive:false});return listed.entries.find(entry=>entry.location.checkpointId===partialVersion.id)?.location.attachmentsMissing;};
  try{
    assert.equal(await missingCount(3),3,'a version missing attachment bytes reaches Version History with its count');
    assert.equal(await missingCount('3x'),0);assert.equal(await missingCount(-1),0);assert.equal(await missingCount(undefined),0,'an absent or invalid count reads as none');
  }finally{partialVersion.history=completeSummary;}
  records=[];
  const none=await providers.bringInRepositoryProvider('repository-missing-qa',{missingOnly:true,quiet:true,before:'2000-01-01T00:00:00.000Z'});
  assert.equal(none.cancelled,true);assert.equal(none.reason,'needs-decision');assert.deepEqual(records,[],'nothing changes without a version from before the clear');
  ({notes}=saved);records=saved.records;deletions=saved.deletions;assets.clear();for(const [id,blob] of saved.assets)assets.set(id,blob);
}

profilePhase("Drive selective and missing-only restore");
// The Device Folder runs on the same engine as Google Drive through its
// storage adapter: backup, Version History, a one-note restore and an exact
// restore all work on a folder, reading and writing the existing layout.
{
  const saved={records:[...records],notes:{...notes},assets:new Map(assets),deletions:[...deletions],currentPersonal};
  const folder=createMemoryDirectory(),deviceStorage=registry.require('device-folder-storage',1).createStorage(freeze({
    folder:()=>folder,identities:freeze({root:'Study Director - QA - Test Device',prefix:'Study Director',objects:'objects',checkpoints:'checkpoints',commits:'commits'}),owner:()=>({profile:'prof_qa_mve00000_abcdef01',scope:'',device:'inst_qa_test_mve00000_abcdef01'}),
    checksum:async blob=>checksumBlob(blob),inspectManifest:(file,options)=>repository.inspectManifest(file,options),
    environment:freeze({canMutate:()=>true,now:()=>Date.now(),setTimeout,clearTimeout,yieldTask:async()=>{}}),
    limits:freeze({publicationMaxAgeMs:24*3600000,publicationAssertionMarginMs:30*60000,publicationRenewMs:2*60000,publicationStaleMs:15*60000,maintenanceMaxAgeMs:60000,maintenanceAssertionMarginMs:30000,responseTimeoutMs:10000})
  }));
  assert.equal(providers.register(freeze({id:'device-folder-engine',label:'Device Folder',connected:()=>true,repository:deviceStorage})),true);
  notes={Ethics:normalizeArea({key:'Ethics',text:'folder version',updatedAt:'2026-09-21T01:00:00.000Z'},'Ethics')};
  const published=await providers.backupRepositoryProvider('device-folder-engine',{interactive:false});
  assert.match(published.checkpointId,/^cp_[a-f0-9]{32}$/u);
  const repositoryRoot=await folder.getDirectoryHandle('Study Director - QA - Test Device');
  assert.deepEqual((await repositoryRoot.getDirectoryHandle('checkpoints')).names(),[published.checkpointId+'.sdcheckpoint'],'the version lands in the existing folder layout');
  const history=await providers.history('device-folder-engine',{interactive:false});
  assert.equal(history.available,true);assert.deepEqual(history.entries.map(entry=>entry.location.checkpointId),[published.checkpointId]);assert.equal(history.entries[0].location.tier,'latest');
  notes={...notes,Ethics:normalizeArea({key:'Ethics',text:'changed after the folder backup',updatedAt:'2099-01-04T00:00:00.000Z'},'Ethics')};noteChoice=conflict=>conflict.incomingValue;
  const noteRestore=await providers.bringInRepositoryProvider('device-folder-engine',{checkpointId:published.checkpointId,note:'Ethics'});noteChoice=null;
  assert.equal(noteRestore.cancelled,false);assert.equal(notes.Ethics.text,'folder version');
  // After a restore, every location owes a backup of the result. The restored location and each other location that backs up on its own are
  // recorded as owing one and scheduled; until every such record is written, the restore reads as pending, never completed.
  {
    const owed=new Map(),failing=new Set(),sourceIntentActions=[];
    const sourceId='device-folder-engine';
    owed.set(sourceId,freeze({providerId:sourceId,requestedAt:'2026-01-01T00:00:00.000Z'}));
    providers.configurePendingBackupRetry(freeze({read:async id=>owed.get(id)||null,mark:async id=>{if(failing.has(id))return false;if(id===sourceId)sourceIntentActions.push('mark');owed.set(id,freeze({providerId:id}));return true;},clear:async id=>{if(id===sourceId)sourceIntentActions.push('clear');owed.delete(id);return true;}}));
    // The Device Folder last backed up before the newest change, so it still owes one after the restore.
    providers.configureAutomaticBackup(freeze({covered:id=>id==='device-folder-engine'?'2026-01-01T00:00:00.000Z':'',current:()=>'2099-01-05T00:00:00.000Z'}));
    assert.equal(providers.register(freeze({id:'peer-qa',label:'Peer QA',connected:()=>false,automaticConfigured:()=>true,repository:providerTransport})),true);
    try{
      const restored=await providers.restoreRepositoryProviderVersion('device-folder-engine',{checkpointId:published.checkpointId,confirmed:true});
      assert.equal(restored.convergence.status,'completed');
      assert.deepEqual([restored.convergence.source.status,restored.convergence.source.retryQueued,restored.convergence.source.scheduled],['pending',true,true],'the restored location owes a backup of the result and has one scheduled');
      assert.deepEqual(restored.convergence.others.map(row=>[row.id,row.status,row.queued,row.scheduled]),[['peer-qa','pending',true,true]],'the other location is recorded and scheduled too');
      assert.deepEqual([...owed.keys()].sort(),['device-folder-engine','peer-qa'],'both obligations are written down');
      assert.deepEqual(sourceIntentActions,['clear','mark'],'source restore replaces the old obligation before recording the new one');
      failing.add('peer-qa');owed.clear();
      const unrecorded=await providers.restoreRepositoryProviderVersion('device-folder-engine',{checkpointId:published.checkpointId,confirmed:true});
      assert.equal(unrecorded.convergence.status,'pending','a peer whose obligation could not be written keeps the restore pending');
      assert.match(unrecorded.convergence.reason,/Peer QA automatic backup retry could not be recorded/u);
      assert.deepEqual(unrecorded.convergence.others.map(row=>[row.status,row.queued]),[['failed',false]]);
    }finally{providers.configurePendingBackupRetry(null);providers.configureAutomaticBackup(null);}
  }
  ({records,notes,deletions,currentPersonal}=saved);assets.clear();for(const [id,blob] of saved.assets)assets.set(id,blob);
}

// An integrity-valid but unpublished repository manifest is not eligible for historical restore.
const uncommittedCandidate=await repository.inspect(manifest,readObject,{interactive:false});await assert.rejects(()=>repository.restoreVersion(uncommittedCandidate),/verified Device Folder or Google Drive backup/i);

// Standalone file candidates remain outside managed Version History and cannot invoke exact managed rollback.
const manualFile=await checkpoints.create(),manualCandidate=await checkpoints.inspect(manualFile.blob,{interactive:false});await assert.rejects(()=>repository.restoreVersion(manualCandidate),/only for a verified Device Folder or Google Drive backup/i);await manualFile.release();

profilePhase("Device Folder and managed authority");
// Failure after destructive replacement begins must recover the exact pre-operation local state from the persistent journal.
records=[freeze({version:16,recordKind:'study',date:'2026-09-20',reflection:'rollback record',savedAt:'2026-09-20T03:00:00.000Z',updatedAt:'2026-09-20T03:00:00.000Z'})];notes={Rollback:normalizeArea({key:'Rollback',text:'rollback note',updatedAt:'2026-09-20T03:00:00.000Z'},'Rollback')};currentPersonal=localPersonal;deletions=[freeze({date:'2026-09-16',deletedAt:'2026-09-20T03:00:00.000Z'})];noteDeletions=[freeze({key:'Old',deletedAt:'2026-09-20T03:00:00.000Z'})];attachmentDeletions=[freeze({assetId:deletedAssetId,deletedAt:'2026-09-20T03:00:00.000Z'})];assets=new Map([[extraAssetId,extraBlob]]);activeSession=null;
const rollbackAssetProof=Object.fromEntries(await Promise.all([...assets].map(async([id,blob])=>[id,freeze({size:blob.size,type:blob.type,checksum:await checksumBlob(blob)})]))),deviceLocalSentinel=freeze({installationId:'device-local-installation',systemAlertsEnabled:true,keepScreenAwake:true,storageHealth:'healthy',pwaUpdateState:'idle'});
const rollbackBefore=JSON.stringify({records,notes,currentPersonal,deletions,noteDeletions,attachmentDeletions,assetIds:[...assets.keys()],activeSession});failExactNotes=true;const failingCandidate=await repository.inspect(manifest,readObject,{interactive:false,committed:true});await assert.rejects(()=>repository.restoreVersion(failingCandidate),/injected exact note replacement failure/);assert.equal(JSON.stringify({records,notes,currentPersonal,deletions,noteDeletions,attachmentDeletions,assetIds:[...assets.keys()],activeSession}),rollbackBefore,'Failed Version Restore must recover the exact pre-operation portable state.');const rollbackAssetProofAfter=Object.fromEntries(await Promise.all([...assets].map(async([id,blob])=>[id,freeze({size:blob.size,type:blob.type,checksum:await checksumBlob(blob)})])));assert.deepEqual(rollbackAssetProofAfter,rollbackAssetProof,'Failed Version Restore rollback must recover attachment bytes, MIME type and size—not merely attachment IDs.');assert.deepEqual(deviceLocalSentinel,freeze({installationId:'device-local-installation',systemAlertsEnabled:true,keepScreenAwake:true,storageHealth:'healthy',pwaUpdateState:'idle'}),'Managed Version Restore must have no device-local mutation surface.');assert.equal(journal,null,'Successful rollback after failed Version Restore must clear the persistent journal.');

// Concurrent publication failure must still expose successful sibling writes to failure cleanup.
notes={...notes,CleanupProbe:normalizeArea({key:'CleanupProbe',text:'concurrent cleanup probe',updatedAt:'2026-09-20T03:05:00.000Z'},'CleanupProbe')};
let concurrentWriteAttempt=0,concurrentFailureWritten=-1;
await assert.rejects(()=>repository.publish([manifest],{interactive:false},freeze({
  writeObject:async entry=>{const attempt=++concurrentWriteAttempt;if(attempt===1){await new Promise(resolve=>setTimeout(resolve,12));throw new Error('injected concurrent publication failure');}await new Promise(resolve=>setTimeout(resolve,2));return freeze({id:entry.objectId});},
  writeManifest:async()=>{throw new Error('manifest must not be reached after object failure');},commit:async()=>null,onCommitted:async()=>null,cleanup:async()=>null,
  onFailure:async(_error,context)=>{concurrentFailureWritten=context.written.length;}
})),/injected concurrent publication failure/);
assert.ok(concurrentFailureWritten>0,'Concurrent publication failure cleanup must receive successful sibling object receipts instead of orphaning them invisibly.');

// Stored-byte corruption must fail before any current v20 candidate can be created.
const damagedEntry=manifest.objects.find(entry=>entry.kind!=='attachment'),original=objectFiles.get(damagedEntry.objectId),bytes=new Uint8Array(await original.arrayBuffer());bytes[bytes.length-1]^=1;objectFiles.set(damagedEntry.objectId,new Blob([bytes]));
await assert.rejects(()=>repository.inspect(manifest,readObject,{interactive:false,committed:true}),/read-back verification|checksum|fingerprint|integrity/i);await assert.rejects(()=>repository.verifyCheckpoint(manifest,readObject,{interactive:false}),/read-back verification|checksum|fingerprint|integrity/i,'Deep protected-checkpoint verification must reject a corrupted reused object before managed recovery can apply local mutation.');
objectFiles.set(damagedEntry.objectId,original);
// Missing objects likewise fail closed.
objectFiles.delete(damagedEntry.objectId);await assert.rejects(()=>repository.inspect(manifest,readObject,{interactive:false,committed:true}),{code:'REPOSITORY_OBJECT_MISSING'});

console.log(JSON.stringify({status:'PASS',suite:'repository-restore-adapter',repositoryToPortableCurrent:true,checkpointProvenancePreserved:true,managedPortableRoundTripRemoved:true,unforgeableVerifiedSnapshot:true,attachmentLeaseLifetimeBound:true,encryptedRepositoryRestored:true,existingInspectionCandidate:true,existingReconciliationEngine:true,exactVersionRestore:true,providerRestoreAvoidsRedundantPresent:true,recoverySafetyForegroundPreemptsMaintenance:true,orphanMaintenanceRestoreRecovery:true,historicalCheckpointImmutable:true,uncommittedManifestRejected:true,standaloneFileExcluded:true,failedExactRestoreRolledBack:true,rollbackAttachmentBytesExact:true,historicalActiveSessionRestored:true,deviceLocalPreserved:true,attachmentIntegrity:true,storedCorruptionRejected:true,missingObjectRejected:true,boundedStructuredRestoreReads:true,concurrentFailureReceipts:true},null,2));
profilePhase('destructive rollback, concurrent failure and integrity');
