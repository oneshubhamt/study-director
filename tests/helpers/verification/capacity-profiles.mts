import {RecordCodecs,personalDataCodec} from '../current-codec-fixture.mts';
import {registeredExports,method} from '../registered-exports.mts';
import {jsonObject} from './read-verification.mts';
import {backupCodecPort} from '../backup-codec-port.mts';
import {required} from '../repository-note-ports.mts';
import {createProcessingEngine} from '../../../portable/processing.ts';
const testProcessing=Object.freeze({...createProcessingEngine(),scope:<T,>(operation:()=>T)=>operation()});
import assert from 'node:assert/strict';
import {PRODUCTION_LIMITS as limits,CAPACITY_PROFILES} from '../../../contracts/production-limits.mts';
import {testPendingReviewCodec} from '../pending-review-codec.mts';

const BackupCodecs=registeredExports(globalThis,'backup-codec');
const freeze=Object.freeze;
const defs=freeze({
  dailyRecord:freeze({idField:'date',backupLimit:limits.maxImportRecords}),
  note:freeze({idField:'key',backupLimit:limits.maxNotes}),
  activeSession:freeze({idField:'id',backupLimit:1}),

});
const isDate=(value:unknown)=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''));
const pendingReviewCodec=testPendingReviewCodec(RecordCodecs,{personalDataCodec});
const codec=backupCodecPort(method(BackupCodecs,'createBackupCodec')(freeze({personalDataCodec,pendingReviewCodec,processing:testProcessing,
  appConfig:freeze({appName:'Study Director',attribution:'Study Director'}),limits,dataContract:freeze({app:'study-director.data-contract',schemas:freeze({CheckpointMetadata:freeze({format:'study-director.checkpoint-metadata',version:1}),CheckpointProtectedManifest:freeze({format:'study-director.checkpoint-protected-manifest',version:3}),Backup:freeze({format:'study-director.backup',version:23})})}),
  entityTypes:freeze(Object.keys(defs)),keyedRecord:freeze({create:():Record<string,unknown>=>Object.create(null) as Record<string,unknown>}),entities:freeze({entityDefinition:(type:string)=>Object.hasOwn(defs,type)?defs[type as keyof typeof defs]:null,entityIdentity:(type:string,item:unknown)=>String(jsonObject(item)[(Object.hasOwn(defs,type)?defs[type as keyof typeof defs].idField:'')]||'')}),
  helpers:freeze({boundedInt:(value:unknown,{min=0,max=Number.MAX_SAFE_INTEGER,fallback=0}={})=>{const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;},jsonByteLength:(value:unknown)=>new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value)).byteLength}),
  richText:freeze({assetIds:()=>freeze([]),assetIdValid:()=>false,imageMimeTypeValid:()=>false}),
  dailyRecordCodec:freeze({sanitizeCurrentDailyRecord:(item:unknown)=>{if(!item)return null;const row=jsonObject(item);return isDate(row['date'])&&Number(row['version'])===15?freeze(row):null;},isSupportedSavedDate:(value:string)=>isDate(value)&&value>=limits.minSupportedSavedDate&&value<='2026-09-02',sanitizeCurrentNote:(item:unknown,key:string)=>{if(!item)return null;const row=jsonObject(item);return Number(row['version'])===2&&String(key||row['key'])?freeze({...row,key:String(key||row['key']),text:String(row['text']||'').slice(0,limits.maxNoteChars),updatedAt:String(row['updatedAt']||'')}):null;}}),
  activeSessionCodec:freeze({sanitizeCurrent:()=>null})
})));

const dateAt=(index:number)=>{const date=new Date('2025-01-01T00:00:00.000Z');date.setUTCDate(date.getUTCDate()+index);return date.toISOString().slice(0,10);};
const text=(label:string,index:number,size:number)=>{const seed=`${label}-${index.toString(36)} evidence recall correction next-action `;return seed.repeat(Math.ceil(size/seed.length)).slice(0,size);};
const profile=CAPACITY_PROFILES.denseTextMetadata;
assert.equal(profile.assetCount,0,'The dense-text profile must not imply image-asset coverage.');
const records=Array.from({length:profile.dailyRecords},(_,index)=>freeze({version:15,date:dateAt(index),savedAt:`${dateAt(index)}T20:00:00.000Z`,updatedAt:`${dateAt(index)}T20:00:00.000Z`,sourceRevision:0,quote:'',reflection:text('reflection',index,profile.averageTextBytes),studyQuality:4,realTimeSnapshot:null,schedule:[],results:Object.freeze(Object.create(null) as Record<string,unknown>),practiceRuns:[],carryForwardDraft:''}));
const notes=Array.from({length:profile.notes},(_,index)=>freeze({version:2,key:`area-${index}`,label:`area-${index}`,text:text('note',index,profile.averageTextBytes),updatedAt:'2026-09-02T00:00:00.000Z'}));
const personalData=freeze({
  version:2,
  plans:freeze({draft:null,savedPlans:freeze([]),defaultId:null}),
  preferences:freeze({studentName:'Capacity Profile',theme:null,presentation:null,quote:null,practiceCueMode:null,fontScale:null,practiceTargetMs:null,nudge:null})
});
const counts=codec.countShape({dailyRecord:records.length,note:notes.length,activeSession:0,personalData:1,checkpointManifest:1});
const plan=freeze({studentName:'Capacity Profile',installationId:'inst_checkpoint_a',exportedAt:'2026-09-02T00:00:00.000Z',sourceRevision:'2026-09-02T00:00:00.000Z',recordDates:freeze(records.map(item=>item.date)),savedDayDeletions:freeze([]),noteItems:notes,noteDeletions:freeze([]),attachmentDeletions:freeze([]),assetItems:freeze([]),counts});
const algorithm=codec.checksumAlgorithm(),manifest=codec.createManifest(plan,{compression:'none',algorithm});
const lines=[JSON.stringify(manifest)],hashes=[];let sequence=0;
const protectedChunk=await codec.encodeChunk(sequence++,'checkpointManifest',[codec.createProtectedManifest(plan,manifest.checkpoint)],algorithm);lines.push(protectedChunk.line);hashes.push(protectedChunk.checksum);
for(const [type,items] of ([['personalData',[personalData]],['dailyRecord',records],['note',notes]] as const))for(const group of codec.splitItems(items)){const encoded=await codec.encodeChunk(sequence++,type,group,algorithm);lines.push(encoded.line);hashes.push(encoded.checksum);}
lines.push(JSON.stringify(await codec.encodeCompletion(sequence,counts,hashes,algorithm,[])));
const metadata=new Blob([lines.join('\n')+'\n']),container=codec.createV10Container(metadata,{compression:'none',assetBlobs:[]});
assert.ok(metadata.size<limits.backupMaxUncompressedBytes,'dense text metadata exceeds the production expanded limit');
assert.ok(container.size<limits.backupMaxFileBytes,'dense text container exceeds the production file limit');
const inspected=await codec.inspectCurrent(container,{filename:'qa-dense-text-metadata.sdbackup'});
assert.deepEqual(inspected.counts,counts);assert.equal(inspected.records.length,records.length);assert.equal(Object.keys(jsonObject(inspected.data['notes'])).length,notes.length);assert.equal(inspected['importedReflectionDrafts'],undefined);
const restoredNotes=jsonObject(inspected.data['notes']);for(const note of notes)assert.equal(jsonObject(restoredNotes[note.key])['text'],note.text,'dense note readback is exact');
const restoredDays=new Map(inspected.records.map(value=>{const row=jsonObject(value);return [row['date'],row['reflection']];}));for(const record of records)assert.equal(restoredDays.get(record.date),record.reflection,'dense daily reflection readback is exact');

assert.throws(()=>codec.splitItems([{key:'oversized',text:'x'.repeat(limits.backupMaxEntryBytes)}]),/entry is too large/i);
const overCounts={...counts,dailyRecord:limits.maxImportRecords+1};
const unsafePlan=freeze({...plan,counts:freeze(overCounts)});
const unsafe=codec.createManifest(unsafePlan,{compression:'none',algorithm});
const unsafeMetadata=new Blob([JSON.stringify(unsafe)+'\n']),unsafeContainer=codec.createV10Container(unsafeMetadata,{compression:'none',assetBlobs:[]});
await assert.rejects(()=>codec.inspectCurrent(unsafeContainer,{filename:'unsafe.sdbackup'}),/unsafe entity counts/i);

console.log(JSON.stringify({status:'PASS',suite:'capacity-profiles',profileName:'denseTextMetadata',profile,counts,metadataBytes:metadata.size,containerBytes:container.size,chunks:sequence,boundaries:['dense plain-text metadata inspection','oversized entry rejected','over-count manifest rejected']},null,2));
