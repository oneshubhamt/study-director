import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readScript} from '../../../build/source-script.mts';
import {RUNTIME_DATA_CONTRACT} from '../../../contracts/canonical-identities.mts';
import {createBackupPresentation} from '../backup-presentation.mts';
import {backupCodecPort} from '../backup-codec-port.mts';
import {RecordCodecs,personalDataCodec} from '../current-codec-fixture.mts';
import {createProcessingEngine} from '../file-processing.mts';
import {testPendingReviewCodec,memoryPendingReviews,paragraphMerge} from '../pending-review-codec.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {field} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import {jsonObject,jsonString} from './read-verification.mts';

// The real Backup runtime restores a checkpoint file into fake storage whose
// contents the scenarios read back: which attachments publish, in what order,
// and that every failure rolls the visible state back.
for(const file of ['source/core/operation-lifecycle.ts','source/core/canonical.ts','source/core/reconciliation.ts','source/core/managed-repository.ts','source/core/repository-policy.ts','source/core/repository-background.ts','source/core/backup-provider.ts','source/core/backup-capture.ts','source/core/backup.ts'])vm.runInThisContext(readScript(file),{filename:file});
const freeze=Object.freeze;
const module=(name:string,input?:unknown)=>registeredExports(globalThis,name,input);
const CanonicalModule=module('canonical'),ManagedRepositoryModule=module('managed-repository'),RepositoryPolicyModule=module('repository-policy');
const RepositoryBackgroundModule=module('repository-background',freeze({lifecycle:module('operation-lifecycle')})),BackupProviderModule=module('backup-provider',freeze({repositoryPolicy:RepositoryPolicyModule}));
const BackupModule=module('backup',freeze({backupCapture:module('backup-capture'),backupProvider:BackupProviderModule,canonical:CanonicalModule,managedRepository:ManagedRepositoryModule,repositoryBackground:RepositoryBackgroundModule}));
const ReconciliationModule=module('reconciliation',freeze({canonical:CanonicalModule}));
const testProcessing=freeze({...createProcessingEngine(),scope:<T,>(operation:()=>T)=>operation()});

type Row=Readonly<Record<string,unknown>>;
type Area=Readonly<{key:string;text:string;updatedAt:string}>;
type AssetMeta=Readonly<{name?:unknown;library?:unknown}>;
type DeletedDay=Readonly<{date:string;deletedAt:string}>;
type DeletedAsset=Readonly<{assetId:string;deletedAt:string}>;
type Journal={state:{id:unknown;phase?:string};payload:unknown};
type Conflict=Readonly<{key:string;localValue:unknown;incomingValue:unknown;localCandidateId:unknown;incomingCandidateId:unknown}>;
const text=(value:unknown)=>String(value??'');
const limits=freeze({backupChunkItems:10,backupChunkTargetBytes:65536,backupMaxEntryBytes:65536,backupMaxLineBytes:262144,backupMaxCompressedBytes:4*1024*1024,backupMaxFileBytes:16*1024*1024,backupMaxUncompressedBytes:8*1024*1024,backupMaxAssetDescriptors:100,richAssetMaxBytes:8*1024*1024,maxBackupChunks:1000,importBytes:4*1024*1024,maxImportRecords:100,maxNotes:100,maxLegacyImportTombstones:100,maxReflectionChars:10000,maxBackupFilenameChars:160,maxScheduleChars:10000});
const defs:Readonly<Record<string,Readonly<{idField:string;backupLimit:number}>>>=freeze({dailyRecord:freeze({idField:'date',backupLimit:100}),note:freeze({idField:'key',backupLimit:100}),activeSession:freeze({idField:'id',backupLimit:1})});
const isDate=(value:unknown)=>/^\d{4}-\d{2}-\d{2}$/.test(text(value));
const normalizeArea=(item:unknown,key?:unknown):Area|null=>item&&text(key||field(item,'key'))?freeze({key:text(key||field(item,'key')),text:text(field(item,'text')),updatedAt:text(field(item,'updatedAt')||'2026-08-31T00:00:00.000Z')}):null;
const isRow=(value:unknown):value is Row=>value!==null&&typeof value==='object';
const copyWhen=(value:unknown,valid:(row:Row)=>boolean,extra:Row={})=>isRow(value)&&valid(value)?freeze({...value,...extra}):null;
const dailyRecordCodec=freeze({
  sanitizeHistoricalDailyRecord:(value:unknown)=>copyWhen(value,row=>isDate(row['date'])),canonicalizeHistoricalDailyRecord:(value:unknown)=>copyWhen(value,row=>isDate(row['date']),{version:15}),
  sanitizeCurrentDailyRecord:(value:unknown)=>copyWhen(value,row=>isDate(row['date'])&&Number(row['version'])===15),sanitizeImportedNote:normalizeArea,sanitizeCurrentNote:normalizeArea,isSupportedSavedDate:isDate
});
const sanitizeActiveSession=(value:unknown)=>copyWhen(value,row=>row['id']==='current');
const activeSessionCodec=freeze({sanitizeCurrent:sanitizeActiveSession,contentValue:(value:unknown)=>{
  const clean=sanitizeActiveSession(value);if(!clean)return null;
  const snapshot=isRow(clean['snapshot'])?clean['snapshot']:{},{contentRevision:_contentRevision,savedRevision:_savedRevision,updatedAt:_updatedAt,...contentSnapshot}=snapshot;
  return freeze({date:text(clean['date']),scheduleText:text(clean['scheduleText']),snapshot:freeze(contentSnapshot)});
}});
const keyedRecord=freeze({create:()=>Object.create(null) as Record<string,unknown>}),entityDefinition=(type:string)=>defs[type]||null,entityIdentity=(type:string,value:unknown)=>text(field(value,defs[type]?.idField||''));
const boundedInt=(value:unknown,{min=0,max=Number.MAX_SAFE_INTEGER,fallback=0}={})=>{const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;},jsonByteLength=(value:unknown)=>new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value)).byteLength;
const pendingReviewCodec=testPendingReviewCodec(RecordCodecs,{personalDataCodec}),keptReviews=memoryPendingReviews(pendingReviewCodec);
const rawCodec=method(registeredExports(globalThis,'backup-codec'),'createBackupCodec')(freeze({personalDataCodec,pendingReviewCodec,processing:testProcessing,appConfig:freeze({appName:'Study Director',attribution:'Study Director'}),limits,dataContract:RUNTIME_DATA_CONTRACT,entityTypes:freeze(Object.keys(defs)),keyedRecord,entities:freeze({entityDefinition,entityIdentity}),helpers:freeze({boundedInt,jsonByteLength}),
  richText:freeze({assetIds:(value:unknown)=>text(value).includes('img-restoreabcdefghijklmnop')?freeze(['img-restoreabcdefghijklmnop']):freeze([]),assetIdValid:(value:unknown)=>/^img-[A-Za-z0-9_-]{16,128}$/.test(text(value)),imageMimeTypeValid:(value:unknown)=>['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(text(value))}),dailyRecordCodec,activeSessionCodec}));
const codec=backupCodecPort(rawCodec);

const assetId='img-restoreabcdefghijklmnop',unusedAssetId='img-unusedabcdefghijklmnop',libraryAssetId='img-libraryabcdefghijklmnop';
const image=new Blob([new Uint8Array([1,2,3,4,5,6])],{type:'image/png'}),unusedImage=new Blob([new Uint8Array([7,8,9])],{type:'image/png'}),libraryImage=new Blob([new Uint8Array([10,11,12])],{type:'image/png'});
const rich=`WG1:${JSON.stringify({version:1,doc:{type:'Doc',content:[{type:'SDImage',param:{assetId,alt:'proof',widthPct:100}}]}})}`;
const personalData=freeze({
  version:2,
  plans:freeze({draft:null,savedPlans:freeze([]),defaultId:null}),
  preferences:freeze({studentName:'Student',theme:null,presentation:null,quote:null,practiceCueMode:null,fontScale:null,practiceTargetMs:null,nudge:null})
});
const importedNote=freeze({version:2,key:'Ethics',text:rich,updatedAt:'2026-08-31T12:00:00.000Z'}),counts=codec.countShape({dailyRecord:0,note:1,activeSession:0,personalData:1,checkpointManifest:1});
const algorithm=codec.checksumAlgorithm(),descriptors=freeze([
  freeze({assetId,mimeType:'image/png',size:image.size,checksum:await codec.checksumBlob(image),name:'referenced.png',library:false}),
  freeze({assetId:unusedAssetId,mimeType:'image/png',size:unusedImage.size,checksum:await codec.checksumBlob(unusedImage),name:'unused.png',library:false}),
  freeze({assetId:libraryAssetId,mimeType:'image/png',size:libraryImage.size,checksum:await codec.checksumBlob(libraryImage),name:'library.png',library:true})
]),plan=freeze({studentName:'Student',installationId:'inst_device_b',exportedAt:'2026-08-31T12:00:00.000Z',sourceRevision:'2026-08-31T12:00:00.000Z',recordDates:freeze([]),savedDayDeletions:freeze([]),counts});
const manifest=codec.createManifest(plan,{compression:'none',algorithm}),checkpointChunk=await codec.encodeChunk(0,'checkpointManifest',[codec.createProtectedManifest(plan,manifest.checkpoint)],algorithm),personalChunk=await codec.encodeChunk(1,'personalData',[personalData],algorithm),chunk=await codec.encodeChunk(2,'note',[importedNote],algorithm),complete=await codec.encodeCompletion(3,counts,[checkpointChunk.checksum,personalChunk.checksum,chunk.checksum],algorithm,descriptors);
const importBlob=codec.createV10Container(new Blob([JSON.stringify(manifest)+'\n'+checkpointChunk.line+'\n'+personalChunk.line+'\n'+chunk.line+'\n'+JSON.stringify(complete)+'\n']),{compression:'none',assetBlobs:[image,unusedImage,libraryImage]});

const originalDeletionLedger:readonly DeletedDay[]=freeze([freeze({date:'2026-08-30',deletedAt:'2026-08-31T00:30:00.000Z'})]);
const originalAttachmentDeletionLedger:readonly DeletedAsset[]=freeze([freeze({assetId:'img-deletedhistoryabcdefghijkl',deletedAt:'2026-08-31T00:45:00.000Z'})]);
let notes:Record<string,Area>={Local:freeze({key:'Local',text:'local before restore',updatedAt:'2026-08-31T01:00:00.000Z'})},assets=new Map<string,Blob>(),assetMeta=new Map<string,AssetMeta>(),journal:Journal|null=null,failAtPhase='',verificationFault='';
let deletionLedger:DeletedDay[]=[...originalDeletionLedger],attachmentDeletionLedger:DeletedAsset[]=[...originalAttachmentDeletionLedger],noteChoice:((item:Conflict)=>unknown)|null=null;
const events:string[]=[];let configureResult:Row=freeze({});const fn=()=>false,clampText=(value:unknown,max=100000)=>text(value).slice(0,max);
const openJournal=()=>required(journal);
const storedAsset=(item:unknown)=>{const blob=field(item,'blob');assert.ok(blob instanceof Blob,'an imported attachment carries its bytes');return blob;};
const runtime=method(BackupModule,'createRuntime')(freeze({ports:freeze({
  configuration:freeze({appVersion:'QA_FIXTURE',backupVersion:RUNTIME_DATA_CONTRACT.schemas.Backup.version,starterSchedule:'',limits:freeze({backupChunkItems:10,backupMaxCompressedBytes:limits.backupMaxCompressedBytes,backupMaxFileBytes:limits.backupMaxFileBytes,backupMaxAssetDescriptors:limits.backupMaxAssetDescriptors,maxImportRecords:limits.maxImportRecords,maxNoteLinks:50,maxNotes:limits.maxNotes,maxPendingReviews:2000})}),

  persistence:freeze({activeSessionLoad:async()=>({ok:true,value:null,error:null,storage:{idb:true}}),activeSessionSave:async(value:unknown)=>({ok:true,value}),activeSessionClear:async()=>({ok:true}),activeSessionSettled:async()=>true,
    dailyRecordBackupDates:async()=>({dates:[],warning:''}),dailyRecordBackupMonth:async()=>[],dailyRecordDocuments:async()=>[],dailyRecordImportBatches:async()=>({batches:0}),dailyRecordRemove:async()=>true,dailyRecordTimestamp:()=>0,
    notesExportPayload:()=>notes,notesReadFreshPayload:async()=>notes,notesReadFreshItems:async(keys:readonly string[]|null)=>(keys||[]).map(key=>notes[key]||null),notesFlush:async()=>true,
    notesNormalizePayload:(value:unknown)=>Object.fromEntries(Object.entries(isRow(value)?value:{}).flatMap(([key,item])=>{const area=normalizeArea(item,key);return area?[[key,area] as const]:[];})),
    notesTrashKey:(key:unknown)=>text(key).startsWith('~')?'':'~deleted '+text(key),notesAlignByTitle:(value:unknown)=>value,notesFailure:()=>({failed:false}),
    restoreJournalPrepare:async(value:unknown)=>(journal={state:{id:field(value,'id')},payload:value}),restoreJournalRead:async()=>journal,
    restoreJournalMark:async(_id:unknown,phase:string)=>{const current=openJournal();current.state.phase=phase;if(failAtPhase===phase){failAtPhase='';throw new Error(`injected ${phase} restore failure`);}return current.state;},
    restoreJournalVerify:async()=>{const current=openJournal();current.state.phase='verified';return current.state;},restoreJournalClear:async()=>{journal=null;return true;},
    personalSettle:async()=>true,personalExport:async()=>personalData,personalImport:async()=>true,personalVerify:async()=>true,storageGeneration:()=>0,sourceRevision:async()=> '2026-09-15T12:00:00.000Z',snapshotRevision:async()=>'stable',
    canonicalMutationEpochRead:async()=>null,canonicalPreparationRebase:async()=>freeze({epoch:null,stamps:freeze([])}),preparationUnitStamps:async()=>[],preparationUnitReplace:async()=>[],installationId:()=> 'inst_device_local',
    deletionRecoveryFlush:async()=>true,deletionRecoverySavedDays:async()=>deletionLedger.map(value=>({...value})),deletionRecoveryReplaceSavedDays:async(values:readonly DeletedDay[]|null)=>{deletionLedger=(values||[]).map(value=>({...value}));return true;},
    deletionRecoveryNotes:async()=>[],deletionRecoveryReplaceNotes:async()=>true,deletionRecoveryAttachments:async()=>attachmentDeletionLedger.map(value=>({...value})),
    deletionRecoveryReplaceAttachments:async(values:readonly DeletedAsset[]|null)=>{attachmentDeletionLedger=(values||[]).map(value=>({...value}));return true;},
    deletionRecoveryClearAttachment:async(assetIdValue:unknown)=>{attachmentDeletionLedger=attachmentDeletionLedger.filter(item=>item.assetId!==assetIdValue);return true;},
    reconciliationBaseRead:async()=>null,reconciliationBaseReadNotes:async()=>freeze({}),...keptReviews.ports,reconciliationBaseReadDayAncestry:async()=>freeze({}),reconciliationBaseWrite:async()=>true}),
  assets:freeze({
    list:async()=>{if(verificationFault==='attachments'&&journal?.state.phase==='verifying')throw new Error('QA_FIXTURE attachment verification failure');return Promise.all([...assets].map(async([id,blob])=>{const meta=assetMeta.get(id)||{};return {id,hash:await codec.checksumBlob(blob),type:blob.type,size:blob.size,name:text(meta.name),library:meta.library===true};}));},
    importAll:async(items:readonly unknown[])=>{for(const item of items){const id=jsonString(field(item,'assetId'));events.push('asset-put');assets.set(id,storedAsset(item));assetMeta.set(id,{name:field(item,'name'),library:field(item,'library')});}return items.length;},
    restoreAll:async(items:readonly unknown[])=>{assets=new Map(items.map(item=>[jsonString(field(item,'assetId')),storedAsset(item)]));assetMeta=new Map(items.map(item=>[jsonString(field(item,'assetId')),{name:field(item,'name'),library:field(item,'library')}]));},
    get:async(id:string)=>assets.get(id)||null,put:async(id:string,blob:Blob)=>{events.push('asset-put');assets.set(id,blob);},keys:async()=>[...assets.keys()],
    removeMany:async(ids:readonly string[])=>{events.push('asset-remove');for(const id of ids)assets.delete(id);return ids.length;},removeMetadata:async(ids:readonly string[])=>{for(const id of ids){assets.delete(id);assetMeta.delete(id);}return freeze({status:'completed',removed:ids.length});},
    scheduleMaintenance:()=>{events.push('asset-maintenance');return true;}}),
  exports:freeze({...testProcessing,cancel:()=>{},followProtection:async()=>false,backgroundAvailable:()=>true,protect:async(file:Blob|(()=>Promise<Blob>))=>(typeof file==='function'?await file():file),unprotect:async(blob:unknown)=>({blob,encrypted:false}),check:()=>{},job:(operation:()=>unknown)=>operation(),download:()=>({status:'downloaded'}),chooseSave:async()=>null,save:async()=>({status:'downloaded'})}),
  codecs:freeze({activeSession:activeSessionCodec,backup:freeze({...jsonObject(rawCodec),inspect:method(rawCodec,'inspectCurrent')}),dailyRecord:freeze({savedDayCoversSessionEvidence:()=>false}),pendingReview:pendingReviewCodec}),
  reconciliation:freeze({createPlan:method(ReconciliationModule,'createPlan'),resolvePlan:method(ReconciliationModule,'resolvePlan'),summarizePlan:method(ReconciliationModule,'summarizePlan'),savedDayContentValue:method(ReconciliationModule,'savedDayContentValue')}),
  noteReconciliation:freeze({merge:paragraphMerge,resolve:async({conflicts=[]}:{conflicts?:readonly Conflict[]})=>freeze({format:'study-director.note-reconciliation-result',version:1,notes:freeze(Object.fromEntries(conflicts.map(item=>[item.key,freeze({text:noteChoice?noteChoice(item):item.localValue,localCandidateId:item.localCandidateId,incomingCandidateId:item.incomingCandidateId})])))})}),
  session:freeze({canMutate:()=>true,cancelLiveDraftSave:fn,captureSnapshot:()=>null,checkpointPendingReview:async()=>true,hasActiveSession:()=>false,hasTasks:()=>false,toActiveSession:()=>null,withPersistenceSuppressed:async(operation:()=>unknown)=>operation(),yieldSession:async()=>false}),
  domain:freeze({clampText,filenameSafeStudentName:()=> 'student',getStudentName:()=> 'Student',materializeDailyRecordView:(value:unknown)=>value,sanitizeCurrentDailyRecord:dailyRecordCodec.sanitizeCurrentDailyRecord,todayISO:()=> '2026-08-31'}),
  view:freeze({presentation:createBackupPresentation(),refreshPnote:fn,refreshReview:fn,renderSchedule:fn,deviceName:()=>'iPad · Safari'}),
  events:freeze({libraryChanged:fn,backupCompleted:fn,reconcileNotes:async(payload:Record<string,Area>)=>{events.push('reconcile-notes');notes={...notes,...payload};return notes;},restoreNotesSnapshot:async(payload:Record<string,Area>)=>{notes={...payload};return notes;},restoreSessionState:async()=>true,verifyActiveSessionRuntime:async()=>true,restoredFromFile:()=>false}),
  operations:freeze({captureOrigin:()=>()=>{},canShare:()=>true,assertAuthority:()=>true,clearFault:fn,failClosed:fn,runExclusive:async(_kind:unknown,operation:()=>unknown)=>operation()}),interactions:freeze({choose:async()=>null,configure:async()=>configureResult,notify:fn}),
  environment:freeze({AbortController,clearTimeout,yieldTask:async()=>{},setTimeout:(callback:()=>void)=>{callback();return 1;}}),diagnostics:freeze({capture:fn,start:()=>'',mark:()=>false,finish:()=>false,fail:()=>false})
})}));
const controller=field(runtime,'controller');
const inspect=async(file:Blob,filename:string)=>method(controller,'inspect')(file,{filename});
const restore=async(candidate:unknown,options?:Row)=>method(controller,'restore')(candidate,options);
const failureOf=async(candidate:unknown)=>{const failure:unknown=await restore(candidate).then(()=>null,(error:unknown)=>error);assert.ok(failure instanceof Error,'the restore is refused');return failure;};
const note=(key:string)=>required(notes[key]);
const resetLocal=(localText:string,{attachments=originalAttachmentDeletionLedger}:{attachments?:readonly DeletedAsset[]}={})=>{
  notes={Local:freeze({key:'Local',text:localText,updatedAt:'2026-08-31T01:00:00.000Z'})};assets=new Map();assetMeta=new Map();deletionLedger=originalDeletionLedger.map(value=>({...value}));attachmentDeletionLedger=attachments.map(value=>({...value}));events.length=0;journal=null;
};

const result=await restore(await inspect(importBlob,'incoming.sdbackup'));
assert.equal(field(result,'assetsRestored'),2,'only referenced or independently retained incoming attachments should publish');
assert.equal(assets.has(assetId),true,'resolved note attachment must publish');
assert.equal(assets.has(libraryAssetId),true,'independently retained checkpoint attachment must publish');
assert.equal(assets.has(unusedAssetId),false,'unreferenced non-library checkpoint attachment must never enter canonical storage');
assert.equal(note('Ethics').text,rich);assert.ok(events.indexOf('asset-put')<events.indexOf('reconcile-notes'),'selected asset bytes must commit before rich strings');
assert.equal(events.filter(event=>event==='asset-put').length,2,'only selected attachments may be published');
assert.ok(events.includes('asset-maintenance'),'post-commit maintenance must be scheduled');

// Changed-only verification must still enter the attachment family when a real
// attachment mutation committed. The generic shared-base fixture has no bytes.
{
  resetLocal('local before attachment verification fault');verificationFault='attachments';
  const verificationCandidate=await inspect(importBlob,'attachment-verification-fault.sdbackup');
  const failure=await restore(verificationCandidate).then(()=>null,(error:unknown)=>error);verificationFault='';
  assert.ok(failure instanceof Error,'attachment verification fault must reject the restore');
  assert.equal(field(failure,'backupStage'),'restore-verification-attachments');assert.equal(field(failure,'code'),'RESTORE_VERIFICATION_MISMATCH');
  assert.equal(assets.size,0,'attachment verification failure must roll back newly imported bytes');
  assert.deepEqual(Object.keys(notes),['Local'],'attachment verification failure must restore local notes');
  assert.equal(journal,null,'attachment verification failure must retire its rollback journal after rollback');
}


// A standalone Attachment Library identity that was explicitly deleted locally
// must not be resurrected by an older incoming checkpoint. Local deletion is
// the default conflict choice.
{
  resetLocal('local before deleted-library restore',{attachments:[{assetId:libraryAssetId,deletedAt:'2026-09-01T00:00:00.000Z'}]});
  const deletedLibraryResult=await restore(await inspect(importBlob,'deleted-library.sdbackup'));
  assert.equal(assets.has(libraryAssetId),false,'older library-only attachment must not resurrect across a local explicit deletion.');
  assert.ok(attachmentDeletionLedger.some(item=>item.assetId===libraryAssetId),'local Attachment Library deletion marker must remain canonical.');
  assert.equal(Number(field(deletedLibraryResult,'attachmentDeletionsApplied'))>=0,true);
}

// A final resolved rich-text reference is stronger than standalone library
// deletion intent: the attachment must be restored and the stale deletion
// marker cleared rather than breaking the surviving note.
{
  resetLocal('local before referenced revival',{attachments:[{assetId,deletedAt:'2026-09-01T00:00:00.000Z'}]});
  await restore(await inspect(importBlob,'referenced-revival.sdbackup'));
  assert.equal(assets.has(assetId),true,'resolved rich-text reference must retain/revive its required attachment.');
  assert.equal(attachmentDeletionLedger.some(item=>item.assetId===assetId),false,'required attachment reference must clear conflicting standalone deletion intent.');
}


// Restoring one note brings back the image its restored text uses, whether
// the image was cleaned up or recorded as deleted, and nothing else: a
// library-only attachment stays away and unrelated deletion records stay.
for(const recordedAsDeleted of [false,true]){
  const unrelated={assetId:unusedAssetId,deletedAt:'2026-09-01T00:00:00.000Z'};
  resetLocal('local note',{attachments:[unrelated,...(recordedAsDeleted?[{assetId,deletedAt:'2026-09-02T00:00:00.000Z'}]:[])]});
  notes={Ethics:freeze({key:'Ethics',text:'text after an accident',updatedAt:'2026-09-03T01:00:00.000Z'}),Local:note('Local')};noteChoice=item=>item.incomingValue;
  const noteResult=await restore(await inspect(importBlob,'note-version.sdbackup'),{note:'Ethics'});noteChoice=null;
  assert.equal(field(noteResult,'cancelled'),false);assert.equal(note('Ethics').text,rich,'the earlier text comes back');assert.equal(note('Local').text,'local note');
  assert.equal(assets.has(assetId),true,`the image the restored text uses comes back${recordedAsDeleted?' even though it was recorded as deleted':''}`);
  assert.equal(assets.has(libraryAssetId),false,'a library-only attachment is not part of a one-note restore');assert.equal(assets.has(unusedAssetId),false);
  assert.deepEqual(attachmentDeletionLedger.map(item=>item.assetId),[unusedAssetId],'only the restored image leaves the deletion records');
}

// Incoming explicit deletion versus a local standalone library identity is a
// real two-way choice: local is the default, but an explicit deletion choice
// removes the metadata and carries the deletion marker forward.
{
  const deletionCounts=codec.countShape({dailyRecord:0,note:0,activeSession:0,personalData:1,checkpointManifest:1});
  const deletionPlan=freeze({studentName:'Student',installationId:'inst_device_delete',exportedAt:'2026-09-02T12:00:00.000Z',sourceRevision:'2026-09-02T12:00:00.000Z',recordDates:freeze([]),savedDayDeletions:freeze([]),noteDeletions:freeze([]),attachmentDeletions:freeze([freeze({assetId:libraryAssetId,deletedAt:'2026-09-02T12:00:00.000Z'})]),counts:deletionCounts});
  const deletionManifest=codec.createManifest(deletionPlan,{compression:'none',algorithm});
  const deletionCheckpoint=await codec.encodeChunk(0,'checkpointManifest',[codec.createProtectedManifest(deletionPlan,deletionManifest.checkpoint)],algorithm),deletionPersonal=await codec.encodeChunk(1,'personalData',[personalData],algorithm),deletionComplete=await codec.encodeCompletion(2,deletionCounts,[deletionCheckpoint.checksum,deletionPersonal.checksum],algorithm,[]);
  const deletionBlob=codec.createV10Container(new Blob([JSON.stringify(deletionManifest)+'\n'+deletionCheckpoint.line+'\n'+deletionPersonal.line+'\n'+JSON.stringify(deletionComplete)+'\n']),{compression:'none',assetBlobs:[]});
  const localLibrary=()=>{assets=new Map([[libraryAssetId,libraryImage]]);assetMeta=new Map([[libraryAssetId,{name:'library.png',library:true}]]);attachmentDeletionLedger=[];events.length=0;journal=null;};

  notes={Local:freeze({key:'Local',text:'local before incoming deletion',updatedAt:'2026-08-31T01:00:00.000Z'})};localLibrary();configureResult=freeze({});
  await restore(await inspect(deletionBlob,'incoming-attachment-delete-default.sdbackup'));
  assert.equal(assets.has(libraryAssetId),true,'local standalone library item must win by default against incoming deletion.');
  assert.equal(attachmentDeletionLedger.some(item=>item.assetId===libraryAssetId),false,'keeping local attachment must clear incoming deletion intent.');

  localLibrary();configureResult=freeze({[`attachment__${libraryAssetId}`]:'deleted'});
  await restore(await inspect(deletionBlob,'incoming-attachment-delete-explicit.sdbackup'));
  assert.equal(assets.has(libraryAssetId),false,'explicit Attachment Library deletion choice must remove local standalone metadata.');
  assert.ok(attachmentDeletionLedger.some(item=>item.assetId===libraryAssetId),'explicit Attachment Library deletion choice must persist the portable deletion marker.');
  configureResult=freeze({});
}

// Exercise fault handling at early, middle, and late points in the real restore
// state machine. Each attempt must restore the exact pre-import visible state and
// clear the durable rollback journal before the next attempt.
const restoreFailureStages=freeze([
  freeze({name:'early',phase:'applying-saved-day-state'}),
  freeze({name:'middle',phase:'applying-notes'}),
  freeze({name:'late',phase:'verifying'})
]);
const checkedStages:string[]=[];
for(const stage of restoreFailureStages){
  resetLocal('local before restore');failAtPhase=stage.phase;
  const failure=await failureOf(await inspect(importBlob,`incoming-${stage.name}.sdbackup`));
  assert.match(failure.message,new RegExp(stage.phase));
  assert.match(jsonString(field(failure,'studyDirectorRollbackDescription')),/rolled back/u);
  assert.equal(assets.size,0,`${stage.name} rollback must remove newly imported Blobs.`);
  assert.deepEqual(Object.keys(notes),['Local'],`${stage.name} rollback retained imported notes.`);
  assert.equal(note('Local').text,'local before restore');
  assert.deepEqual(deletionLedger,originalDeletionLedger,`${stage.name} rollback must restore the pre-import Saved-Day deletion ledger.`);
  assert.deepEqual(attachmentDeletionLedger,originalAttachmentDeletionLedger,`${stage.name} rollback must restore the pre-import Attachment deletion ledger.`);
  assert.equal(journal,null,`${stage.name} rollback journal was not cleared.`);
  checkedStages.push(stage.name);
}


// Required checkpoint bytes that are explicitly missing must fail closed before
// rich text can commit, then roll back the journaled safety snapshot.
{
  const missingComplete=await codec.encodeCompletion(3,counts,[checkpointChunk.checksum,personalChunk.checksum,chunk.checksum],algorithm,[freeze({assetId,missing:true})]);
  const missingBlob=codec.createV10Container(new Blob([JSON.stringify(manifest)+'\n'+checkpointChunk.line+'\n'+personalChunk.line+'\n'+chunk.line+'\n'+JSON.stringify(missingComplete)+'\n']),{compression:'none',assetBlobs:[]});
  resetLocal('local before missing restore');
  const failure=await failureOf(await inspect(missingBlob,'missing-selected-asset.sdbackup'));
  assert.match(failure.message,/does not contain its bytes/i);
  assert.match(jsonString(field(failure,'studyDirectorRollbackDescription')),/rolled back/i);
  assert.equal(assets.size,0);assert.deepEqual(Object.keys(notes),['Local']);assert.equal(journal,null);
}

// Same attachment identity with different verified bytes remains a hard
// preflight collision and must not enter reconciliation or mutate canonical data.
{
  notes={Local:freeze({key:'Local',text:'local before collision',updatedAt:'2026-08-31T01:00:00.000Z'})};
  const collisionBlob=new Blob([new Uint8Array([99,98,97])],{type:'image/png'});assets=new Map([[assetId,collisionBlob]]);assetMeta=new Map([[assetId,{name:'local.png',library:false}]]);events.length=0;journal=null;
  const collisionCandidate=await inspect(importBlob,'collision.sdbackup');
  await assert.rejects(()=>restore(collisionCandidate),/identity collision.*local bytes differ/i);
  assert.equal(events.filter(event=>event==='asset-put').length,0);assert.equal(note('Local').text,'local before collision');assert.equal(journal,null);
}

console.log(JSON.stringify({status:'PASS',release:'QA_FIXTURE',scenarios:7+checkedStages.length,restoreFailureStages:checkedStages,attachmentAware:true},null,2));
