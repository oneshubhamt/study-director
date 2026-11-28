import {RecordCodecs,personalDataCodec} from '../current-codec-fixture.mts';
import {registeredExports,method} from '../registered-exports.mts';
import {jsonObject,jsonArray,jsonString} from './read-verification.mts';
import {bool} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import {createHash} from 'node:crypto';
import {RUNTIME_DATA_CONTRACT} from '../../../contracts/canonical-identities.mts';
import {createProcessingEngine} from '../../../portable/processing.ts';
const testProcessing=Object.freeze({...createProcessingEngine(),scope:<T,>(operation:()=>T)=>operation()});
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {PRODUCTION_LIMITS as limits} from '../../../contracts/production-limits.mts';
import {testPendingReviewCodec} from '../pending-review-codec.mts';
import {richTextRuntimeSource} from '../rich-text-runtime.mts';

const BackupCodecs=registeredExports(globalThis,'backup-codec'),freeze=Object.freeze,MiB=1024*1024;

const richSandbox={console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,queueMicrotask};
const scope=vm.createContext(richSandbox);vm.runInContext(richTextRuntimeSource(),scope,{filename:'generated/runtime/rich-text.js'});
const rich:unknown=Reflect.get(scope,'StudyDirectorRichText');
assert.equal(limits.backupMaxEntryBytes,5*MiB);
assert.equal(limits.backupMaxLineBytes,16*MiB);
assert.equal(limits.backupMaxUncompressedBytes,512*MiB);
assert.equal(limits.maxRichTextBytes,2*MiB);
assert.equal(limits.maxRichTextWords,20000);
const dataContract=RUNTIME_DATA_CONTRACT;
const defs=freeze({
  dailyRecord:freeze({idField:'date',backupLimit:limits.maxImportRecords}),note:freeze({idField:'key',backupLimit:limits.maxNotes}),
  activeSession:freeze({idField:'id',backupLimit:1})
});
const entityDefinition=(type:string)=>Object.hasOwn(defs,type)?defs[type as keyof typeof defs]:null,entityIdentity=(type:string,item:unknown)=>String(jsonObject(item)[entityDefinition(type)?.idField??'']||'');
const boundedInt=(value:unknown,{min=0,max=Number.MAX_SAFE_INTEGER,fallback=0}={})=>{const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;};
const jsonByteLength=(value:unknown)=>new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value)).byteLength;
const pendingReviewCodec=testPendingReviewCodec(RecordCodecs,{personalDataCodec});
const codec=method(BackupCodecs,'createBackupCodec')(freeze({personalDataCodec,pendingReviewCodec,processing:testProcessing,
  appConfig:freeze({appName:'Study Director',attribution:'Study Director'}),limits,dataContract,
  entityTypes:freeze(Object.keys(defs)),keyedRecord:freeze({create:():Record<string,unknown>=>Object.create(null) as Record<string,unknown>}),entities:freeze({entityDefinition,entityIdentity}),
  helpers:freeze({boundedInt,jsonByteLength}),
  richText:freeze({assetIds:(value:unknown)=>Array.from(jsonArray(method(rich,'assetIds')(value)),jsonString),assetIdValid:(value:unknown)=>bool(method(rich,'isAssetId')(value)),imageMimeTypeValid:(value:unknown)=>bool(method(rich,'isSupportedImageType')(value))}),
  dailyRecordCodec:freeze({sanitizeCurrentDailyRecord:(value:unknown)=>value,sanitizeCurrentNote:(value:unknown)=>value,isSupportedSavedDate:()=>true}),
  activeSessionCodec:freeze({sanitizeCurrent:(value:unknown)=>value})
}));

const paragraph=(param:string)=>({type:'Paragraph',content:[{type:'Text',param}]});
const content=Array.from({length:limits.maxRichTextWords},(_,i)=>paragraph(`w${i}`));
const encode=()=>`WG1:${JSON.stringify({version:1,doc:{type:'Doc',content}})}`;
// Quote characters appended to the first word place the canonical Wordgard state just below the
// byte ceiling. Each is stored as \" and escaped again inside a backup entry, the worst case for
// how much a rich value grows there.
const targetBytes=limits.maxRichTextBytes-256;
required(required(content[0]).content[0]).param+='"'.repeat(Math.max(0,Math.floor((targetBytes-jsonByteLength(encode()))/2)));
const heavyState=encode();
const measure=jsonObject(method(rich,'measure')(heavyState)),words=measure['words'],canonicalBytes=Number(measure['bytes']);
assert.equal(method(rich,'isRichTextValue')(heavyState),true,'Boundary state must remain valid Wordgard data.');
assert.equal(words,limits.maxRichTextWords,'Adversarial state must exercise the full rich-word allowance.');
assert.ok(canonicalBytes<=limits.maxRichTextBytes&&canonicalBytes>limits.maxRichTextBytes-1024,'Fixture must sit immediately below the canonical rich-state ceiling.');

const updatedAt='2026-09-01T00:00:00.000Z';
const ongoing=freeze({key:'Portability boundary',text:heavyState,updatedAt});
const activeSession=freeze({version:9,id:'current',date:'2026-09-01',revision:1,updatedAt,snapshot:freeze({review:freeze({reflection:heavyState,studyQuality:5})})});
const oldEntryLimit=2*MiB;
const outcomes=[];
for(const [entityType,item] of ([['note',ongoing],['activeSession',activeSession]] as const)){
  const entryBytes=jsonByteLength(item);
  assert.ok(entryBytes>oldEntryLimit,`${entityType} fixture must exceed the previous 2 MiB entry limit.`);
  assert.ok(entryBytes<=limits.backupMaxEntryBytes,`${entityType} must fit the production 5 MiB entry boundary.`);
  const groups=Array.from(jsonArray(method(codec,'splitItems')([item])),jsonArray);
  assert.equal(groups.length,1);const group=required(groups[0]);assert.equal(group.length,1);assert.equal(group[0],item);
  const algorithm=method(codec,'checksumAlgorithm')();assert.equal(algorithm,'sha256');
  const chunk=jsonObject(await method(codec,'encodeChunk')(0,entityType,group,algorithm)),line=jsonString(chunk['line']);
  const lineBytes=new TextEncoder().encode(line).byteLength;
  const decoded=jsonObject(JSON.parse(line) as unknown);assert.equal(decoded['type'],'chunk');assert.equal(decoded['count'],1);assert.equal(decoded['entityType'],entityType);assert.deepEqual(decoded['items'],[item],'serialized chunk preserves the entire rich state');
  assert.equal(decoded['checksum'],createHash('sha256').update(JSON.stringify({seq:0,entityType,items:[item]})).digest('hex'),'independent SHA-256 proves the exact encoded body');
  assert.ok(lineBytes<=limits.backupMaxLineBytes,`${entityType} chunk must fit the production 16 MiB line boundary.`);
  outcomes.push({entityType,canonicalBytes,entryBytes,lineBytes});
}

console.log(JSON.stringify({status:'PASS',suite:'rich-backup-portability-boundary',engine:'wordgard',oldEntryLimitMiB:2,entryLimitMiB:limits.backupMaxEntryBytes/MiB,lineLimitMiB:limits.backupMaxLineBytes/MiB,totalUncompressedLimitMiB:limits.backupMaxUncompressedBytes/MiB,outcomes},null,2));
