import {RecordCodecs,personalDataCodec} from '../current-codec-fixture.mts';
import {registeredExports,method} from '../registered-exports.mts';
import {jsonObject,jsonArray,jsonString} from './read-verification.mts';
import {bool} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import {backupCodecPort} from '../backup-codec-port.mts';
import {createHash} from 'node:crypto';
import {RUNTIME_DATA_CONTRACT} from '../../../contracts/canonical-identities.mts';
import {createProcessingEngine} from '../../../portable/processing.ts';
const testProcessing=Object.freeze({...createProcessingEngine(),scope:<T,>(operation:()=>T)=>operation()});
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {PRODUCTION_LIMITS as limits} from '../../../contracts/production-limits.mts';
import {testPendingReviewCodec} from '../pending-review-codec.mts';
import {richTextRuntimeSource} from '../rich-text-runtime.mts';

const richSandbox={console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,queueMicrotask};const scope=vm.createContext(richSandbox);vm.runInContext(richTextRuntimeSource(),scope,{filename:'generated/runtime/rich-text.js'});
const richApi:unknown=Reflect.get(scope,'StudyDirectorRichText'),freeze=Object.freeze;
const richIds=(value:unknown)=>Array.from(jsonArray(method(richApi,'assetIds')(value)),jsonString);
const BackupCodecs=registeredExports(globalThis,'backup-codec');
const MiB=1024*1024;
const dataContract=RUNTIME_DATA_CONTRACT;
const defs=freeze({dailyRecord:freeze({idField:'date',backupLimit:limits.maxImportRecords}),note:freeze({idField:'key',backupLimit:limits.maxNotes}),activeSession:freeze({idField:'id',backupLimit:1})});
const keyedRecord=freeze({create:():Record<string,unknown>=>Object.create(null) as Record<string,unknown>}),entityDefinition=(t:string)=>Object.hasOwn(defs,t)?defs[t as keyof typeof defs]:null,entityIdentity=(t:string,x:unknown)=>String(jsonObject(x)[entityDefinition(t)?.idField??'']||'');
const boundedInt=(v:unknown,{min=0,max=Number.MAX_SAFE_INTEGER,fallback=0}={})=>{const n=Number(v);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;};
const jsonByteLength=(v:unknown)=>new TextEncoder().encode(typeof v==='string'?v:JSON.stringify(v)).byteLength,isDate=(v:unknown)=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''));
const dailyRecordCodec=freeze({sanitizeCurrentDailyRecord:(x:unknown)=>x&&isDate(jsonObject(x)['date'])?freeze(jsonObject(x)):null,sanitizeCurrentNote:(x:unknown,k:string)=>{if(!x)return null;const row=jsonObject(x);return freeze({key:String(k||row['key']),text:String(row['text']||''),updatedAt:String(row['updatedAt']||'2026-09-01T00:00:00.000Z')});},isSupportedSavedDate:isDate});
const activeSessionCodec=freeze({sanitizeCurrent:()=>null});

const pendingReviewCodec=testPendingReviewCodec(RecordCodecs,{personalDataCodec});

const codec=backupCodecPort(method(BackupCodecs,'createBackupCodec')(freeze({personalDataCodec,pendingReviewCodec,processing:testProcessing,appConfig:freeze({appName:'Study Director',attribution:'Study Director'}),limits,dataContract,entityTypes:freeze(Object.keys(defs)),keyedRecord,entities:freeze({entityDefinition,entityIdentity}),helpers:freeze({boundedInt,jsonByteLength}),richText:freeze({assetIds:richIds,assetIdValid:(value:unknown)=>bool(method(richApi,'isAssetId')(value)),imageMimeTypeValid:(value:unknown)=>bool(method(richApi,'isSupportedImageType')(value))}),dailyRecordCodec,activeSessionCodec})));

const uniqueAssetCount=8,logicalAssetCount=uniqueAssetCount+1;
const assetIds=Array.from({length:logicalAssetCount},(_,i)=>`img-capacity-${String(i+1).padStart(20,'0')}`);
const imageNodes=assetIds.map((assetId,i)=>({type:'SDImage',param:{assetId,alt:`capacity-${i+1}`,widthPct:100}}));
const rich='WG1:'+JSON.stringify({version:1,doc:{type:'Doc',content:imageNodes}});
assert.deepEqual(richIds(rich),assetIds);
const area=[freeze({version:2,key:'Capacity',label:'Capacity',text:rich,updatedAt:'2026-09-01T00:00:00.000Z'})];
const uniqueBlobs=Array.from({length:uniqueAssetCount},(_,i)=>{
  const payload=new Uint8Array(8*MiB);
  for(let offset=0;offset<payload.length;offset+=4096)payload[offset]=(i*37+offset/4096)%251;
  payload[payload.length-1]=i+1;
  return new Blob([payload],{type:i%2?'image/webp':'image/png'});
});
// One logical attachment intentionally shares the first payload. Production backup assembly
// writes each checksum:size group once while descriptors preserve all logical asset IDs.
const blobs=[...uniqueBlobs,required(uniqueBlobs[0])];
const algorithm=codec.checksumAlgorithm(),descriptors=[];
for(let i=0;i<blobs.length;i++){const blob=required(blobs[i]);descriptors.push(freeze({assetId:required(assetIds[i]),mimeType:blob.type,size:blob.size,checksum:await codec.checksumBlob(blob)}));}
const physicalBlobs=[...new Map(descriptors.map((descriptor,i)=>[descriptor.checksum+':'+descriptor.size,required(blobs[i])])).values()];
assert.equal(physicalBlobs.length,uniqueAssetCount,'Fixture must mirror production checksum:size payload deduplication.');
const personalData=freeze({
  version:2,
  plans:freeze({draft:null,savedPlans:freeze([]),defaultId:null}),
  preferences:freeze({studentName:'Capacity',theme:null,presentation:null,quote:null,practiceCueMode:null,fontScale:null,practiceTargetMs:null,nudge:null})
});
const counts=codec.countShape({dailyRecord:0,note:1,activeSession:0,personalData:1,checkpointManifest:1});
const plan=freeze({studentName:'Capacity',installationId:'inst_capacity_device',exportedAt:'2026-09-01T00:00:00.000Z',sourceRevision:'2026-09-01T00:00:00.000Z',recordDates:freeze([]),savedDayDeletions:freeze([]),noteItems:area,noteDeletions:freeze([]),attachmentDeletions:freeze([]),assetItems:freeze([]),counts});
const manifest=codec.createManifest(plan,{compression:'none',algorithm});
const checkpointChunk=await codec.encodeChunk(0,'checkpointManifest',[codec.createProtectedManifest(plan,manifest.checkpoint)],algorithm),personalChunk=await codec.encodeChunk(1,'personalData',[personalData],algorithm),chunk=await codec.encodeChunk(2,'note',area,algorithm),complete=await codec.encodeCompletion(3,counts,[checkpointChunk.checksum,personalChunk.checksum,chunk.checksum],algorithm,descriptors);
const metadata=new Blob([JSON.stringify(manifest)+'\n'+checkpointChunk.line+'\n'+personalChunk.line+'\n'+chunk.line+'\n'+JSON.stringify(complete)+'\n']);
const portable=codec.createV10Container(metadata,{compression:'none',assetBlobs:physicalBlobs});
assert.ok(portable.size>64*MiB&&portable.size<128*MiB,'Fixture must exercise a backup with 64 MiB of unique attachment bytes.');
const parsed=await codec.inspectCurrent(portable,{filename:'capacity.sdbackup'});
assert.equal(parsed.importedAssets.length,logicalAssetCount);assert.equal(parsed.assetDescriptors.length,logicalAssetCount);
for(let i=0;i<logicalAssetCount;i++){const item=required(parsed.importedAssets[i]);assert.equal(item.assetId,assetIds[i]);assert.equal(item.blob.size,8*MiB);assert.equal(createHash('sha256').update(new Uint8Array(await item.blob.arrayBuffer())).digest('hex'),required(descriptors[i]).checksum,'every logical restored payload matches the original digest');}
assert.equal(parsed.assetBytes,64*MiB,'Reader must count each checksum:size payload once.');
assert.ok(typeof parsed.uncompressedBytes==='number'&&parsed.uncompressedBytes>=64*MiB);
console.log(JSON.stringify({status:'PASS',suite:'binary-backup-capacity',engine:'wordgard',logicalAssets:logicalAssetCount,uniquePayloads:uniqueAssetCount,bytesPerAsset:8*MiB,uniqueAssetMiB:64,containerMiB:Number((portable.size/MiB).toFixed(2))},null,2));
