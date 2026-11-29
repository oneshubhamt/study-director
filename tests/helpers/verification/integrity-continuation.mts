import {readCoreScript} from '../core-script.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject,jsonString,jsonArray} from './read-verification.mts';
import {bool,errorCode,errorMessage,field} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import type {IntegrityState,IntegrityPart,VerificationInput} from '../../../types/integrity-continuation.ts';
import type {FilePort,Bytes} from '../../../types/portable-file.ts';
import {integrityRequest} from '../../../portable/integrity-segments.ts';
import {processingRequest,binary} from '../../../portable/request-decoder.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
import {createDriveHarness} from '../drive-harness.mts';
import {createFakeClock} from '../fake-clock.mts';
import {outputHandle} from '../file-processing.mts';
import {Sha256} from '../../../portable/sha256.ts';
import {hashSnapshot,restoreHash} from '../../../portable/integrity-hash.ts';
import {integritySegment} from '../../../portable/integrity-segments.ts';
import {openIntegrityOutput} from '../../../portable/integrity-output.ts';
import {passwordKey,transformEncrypted} from '../../../portable/stream-encryption.ts';
import {openOutput} from '../../../portable/file-output.ts';
import {createProcessingEngine} from '../../../portable/processing.ts';
for(const file of ['internal','integrity-continuation'])vm.runInThisContext(readCoreScript(file),{filename:'source/core/'+file+'.js'});
const module=registeredExports(globalThis,'integrity-continuation'),digest=(blob:Blob)=>blob.arrayBuffer().then(bytes=>createHash('sha256').update(new Uint8Array(bytes)).digest('hex'));
const size=2*1048576+177,bytes=new Uint8Array(size);for(let i=0;i<size;i++)bytes[i]=i%251;
const source=new Blob([bytes]),fingerprint=await digest(source),objectId='obj_'+'a'.repeat(32),cases:string[]=[];
function numeric(value:unknown):number{if(typeof value!=='number'||!Number.isFinite(value))throw Error('Invalid integrity observation');return value;}
function part(value:unknown):IntegrityPart{const row=jsonObject(value),hash=row['hash'];return {name:jsonString(row['name']),offset:numeric(row['offset']),frame:numeric(row['frame']),hash:hash===null?null:hashSnapshot(restoreHash(hash))};}
function state(value:unknown):IntegrityState|null{
 if(value===null)return null;
 const row=jsonObject(value),phase=row['phase'];assert.equal(row['version'],1);
 if(phase!=='stored'&&phase!=='plain'&&phase!=='verified')throw Error('Invalid observed integrity phase');
 const result:IntegrityState={version:1,objectId:jsonString(row['objectId']),storedChecksum:jsonString(row['storedChecksum']),storedBytes:numeric(row['storedBytes']),sourceVersion:jsonString(row['sourceVersion']),phase,stored:part(row['stored']),plain:part(row['plain'])};
 assert.deepEqual(result,row,'checkpoint observation must preserve the whole durable state');return result;
}
type Result={complete:boolean;opened?:{blob:Blob;release():Promise<void>}};
function resultView(value:unknown):Result{const row=jsonObject(value),complete=bool(row['complete']),opened=row['opened'];return {complete,...opened===undefined?{}:{opened:{blob:binary(jsonObject(opened)['blob']),release:async()=>{await method(opened,'release')();}}}};}
type HarnessOptions={encrypted?:boolean;key?:CryptoKey|null;sourceBytes?:number;plainHash?:string;segments?:number};
function harness(blob=source,{encrypted=false,key=null,sourceBytes=source.size,plainHash=fingerprint,segments=1}:HarnessOptions={}){
  const handles=new Map<string,FilePort>(),reads:number[]=[],readSizes:number[]=[],held=new Set<string>();let sequence=0,version='v1',durable:IntegrityState|null=null,writeFailed=false,readFailed=false;
  const entry={objectId,kind:'attachment',storedChecksum:'',storedBytes:blob.size,sourceBytes,fingerprint:plainHash};
  const files={async stage(){const name='backup-'+(++sequence).toString(16).padStart(8,'0')+'-0000-0000-0000-000000000000',handle=await outputHandle();handles.set(name,handle);held.add(name);return {name,handle};},async resume(name:string){if(!handles.has(name))throw new Error('scratch missing');held.add(name);return {name,handle:required(handles.get(name))};},async release(name:string){held.delete(name);}};
  const engine=createProcessingEngine();const processing={scope:<T,>(operation:()=>T)=>operation(),async run(type:string,input:unknown){
    if(!type.startsWith('integrity.')){const request=processingRequest(type,input);return engine.run(request.type,request.data);}
    const data=jsonObject(input),output=data['output'];if(output)data['output']=required(handles.get(jsonString(jsonObject(output)['name'])));
    const request=integrityRequest(type,data);
    return integritySegment(request.type,request.data);
  }};
  const protection={async unprotect(){throw new Error('compatibility reader not needed');},async verifyFrame(data:unknown){if(!key)throw Object.assign(new Error('locked'),{code:'BACKUP_LOCKED'});return processing.run('integrity.decrypt',{...jsonObject(data),key});}};
  const readRange:VerificationInput['readRange']=async(_entry,{offset,length})=>{reads.push(offset);readSizes.push(length);if(readFailed)throw Object.assign(new Error('transport unavailable'),{code:'DRIVE_TIMEOUT'});return {blob:blob.slice(offset,offset+length),totalBytes:blob.size,version};};
  return {entry,reads,readSizes,held,handles,get durable(){return durable;},set durable(value:IntegrityState|null){durable=value;},set version(value:string){version=value;},set writeFailed(value:boolean){writeFailed=value;},set readFailed(value:boolean){readFailed=value;},unlock(value:CryptoKey){key=value;},async pass(options:Partial<VerificationInput>={}){
    if(!entry.storedChecksum)entry.storedChecksum=await digest(blob);
    const verifier=method(module,'create')({files,processing,protection,maxSegments:segments});
    return resultView(await method(verifier,'verify')({entry,manifest:{encrypted},readRange,checkpoint:structuredClone(durable),onCheckpoint:async(checkpoint:unknown)=>{if(writeFailed)throw new Error('metadata unavailable');durable=structuredClone(state(checkpoint));},...options}));
  }};
}
function currentState(h:ReturnType<typeof harness>):IntegrityState{return required(h.durable);}
for(const length of [0,1,63,64,65,1024]){const hash=new Sha256();hash.update(bytes.slice(0,length));const copy=restoreHash(structuredClone(hashSnapshot(hash)));copy.update(bytes.slice(length,2048));assert.equal(copy.hex(),createHash('sha256').update(bytes.slice(0,2048)).digest('hex'));}
assert.throws(()=>restoreHash({version:1,length:1,state:Array(8).fill(0),tail:[]}));cases.push('hash snapshots round-trip at block and tail boundaries');
{
 const h=harness();let result:Result|undefined;for(let i=0;i<5;i++){result=await h.pass();assert.equal(h.held.size,0);if(result.complete)break;assert.ok(required(h.durable).stored.offset>0);}
 assert.equal(required(result).complete,true);assert.deepEqual(h.reads.filter((_,i)=>required(h.readSizes[i])>64),[0,1048576,2097152]);assert.equal(required(h.durable).phase,'verified');assert.equal(await digest(await required(h.handles.get(required(h.durable).stored.name)).getFile()),fingerprint,'fresh verifier produced the exact original bytes');cases.push('object download resumes across new verifier instances without repeating its verified prefix');
}
{
 const h=harness();await h.pass();const before=structuredClone(h.durable);h.readFailed=true;await assert.rejects(h.pass(),{code:'DRIVE_TIMEOUT'});assert.deepEqual(h.durable,before);assert.equal(h.held.size,0);h.readFailed=false;
 h.version='v2';await assert.rejects(h.pass(),{code:'REPOSITORY_OBJECT_CHANGED'});assert.equal(h.durable,null);await h.pass();assert.equal(currentState(h).stored.offset,1048576);cases.push('unavailable reads preserve progress; changed source versions restart it');
}
{
 const h=harness();await h.pass();h.writeFailed=true;await assert.rejects(h.pass(),/metadata unavailable/);assert.equal(currentState(h).stored.offset,1048576);h.writeFailed=false;await h.pass();await h.pass();assert.deepEqual(h.reads.filter((_,i)=>required(h.readSizes[i])>64),[0,1048576,1048576,2097152]);assert.equal(h.held.size,0);cases.push('a failed checkpoint commit safely truncates and repeats only the uncommitted segment');
}
{
 const h=harness();await h.pass();h.handles.delete(required(h.durable).stored.name);await assert.rejects(h.pass(),/scratch missing/);assert.equal(h.durable,null);await h.pass();assert.equal(currentState(h).stored.offset,1048576);cases.push('missing scratch data clears only its continuation and retries');
}
{
 const corrupt=new Blob([new Uint8Array([255]),source.slice(1)]),h=harness(corrupt,{segments:8});h.entry.storedChecksum=fingerprint;await assert.rejects(h.pass(),{code:'REPOSITORY_INTEGRITY_CORRUPT'});assert.equal(h.held.size,0);cases.push('only a completed stored checksum mismatch proves corruption');
}
{
 const h=harness();await h.pass();const checkpoint=structuredClone(required(h.durable)),handle=required(h.handles.get(checkpoint.stored.name)),original=required(handle.createSyncAccessHandle);
 handle.createSyncAccessHandle=async()=>{const writer=await original();return {...writer,write(bytes:Bytes,options:{at:number}){writer.write(bytes.slice(0,128),options);throw new Error('scratch write failed');}};};
 await assert.rejects(h.pass(),/scratch write failed/);assert.deepEqual(h.durable,checkpoint);assert.equal(await digest(await handle.getFile()),await digest(source.slice(0,1048576)),'writer failure must preserve the committed prefix');handle.createSyncAccessHandle=original;await h.pass();await h.pass();assert.equal(required(h.durable).phase,'verified');cases.push('failed segment writes preserve the committed prefix');
}
{
 let closed=0,aborted=0;
 const sync={getFile:async()=>new Blob(),createSyncAccessHandle:async()=>({truncate(){throw new Error('initialize sync failed');},write(){throw Error('unexpected write');},flush(){throw Error('unexpected flush');},close(){closed++;}})};
 await assert.rejects(openIntegrityOutput(sync,0),/initialize sync failed/);assert.equal(closed,1);
 const asyncHandle={getFile:async()=>new Blob(),createWritable:async()=>({async truncate(){throw new Error('initialize async failed');},async seek(){throw Error('unexpected seek');},async write(){throw Error('unexpected write');},async close(){throw Error('unexpected close');},async abort(){aborted++;}})};
 await assert.rejects(openIntegrityOutput(asyncHandle,0),/initialize async failed/);assert.equal(aborted,1);
 cases.push('checkpoint initialization failures release sync handles and abort async writers');
}
{
 let committed=new Uint8Array(),failWrite=false,failClose=false,aborted=0;
 const handle={getFile:async()=>new Blob([committed]),async createWritable({keepExistingData}:{keepExistingData:boolean}){
   let staged=keepExistingData?committed.slice():new Uint8Array(),position=0;
   return {async truncate(size:number){const next=new Uint8Array(size);next.set(staged.subarray(0,size));staged=next;},async seek(offset:number){position=offset;},async write(chunk:Bytes){const next=new Uint8Array(Math.max(staged.length,position+chunk.length));next.set(staged);next.set(chunk,position);staged=next;position+=chunk.length;if(failWrite)throw new Error('async segment write failed');},async close(){if(failClose)throw new Error('async segment commit failed');committed=staged;},async abort(){aborted++;}};
 }};
 const first=await integritySegment('integrity.append',{chunk:new Blob(['prefix']),offset:0,hash:null,output:handle});
 committed=new TextEncoder().encode('prefixuncommitted');failWrite=true;
 await assert.rejects(integritySegment('integrity.append',{chunk:new Blob(['tail']),offset:6,hash:first.hash,output:handle}),/async segment write failed/);assert.equal(aborted,1);assert.equal(await handle.getFile().then(file=>file.text()),'prefixuncommitted');
 failWrite=false;failClose=true;await assert.rejects(integritySegment('integrity.append',{chunk:new Blob(['tail']),offset:6,hash:first.hash,output:handle}),/async segment commit failed/);assert.equal(aborted,2);assert.equal(await handle.getFile().then(file=>file.text()),'prefixuncommitted');
 failClose=false;const complete=await integritySegment('integrity.append',{chunk:new Blob(['tail']),offset:6,hash:first.hash,output:handle});assert.equal(await handle.getFile().then(file=>file.text()),'prefixtail');assert.equal(complete.checksum,createHash('sha256').update('prefixtail').digest('hex'));
 cases.push('async checkpoint writes commit atomically, abort failures and discard uncommitted tails on retry');
}
const key=await passwordKey('long passphrase for integrity QA'),writer=await openOutput(await outputHandle());await transformEncrypted(source,key,writer);await writer.close();const encrypted=await writer.file();
{
 const h=harness(encrypted,{encrypted:true,segments:2});await h.pass();await assert.rejects(h.pass(),{code:'BACKUP_LOCKED'});assert.equal(required(h.durable).phase,'plain');const downloaded=h.readSizes.filter(size=>size>64).length;h.unlock(key);let result:Result|undefined;
 for(let i=0;i<5;i++){result=await h.pass();if(result.complete)break;}
 assert.equal(required(result).complete,true);assert.equal(h.readSizes.filter(size=>size>64).length,downloaded);assert.equal(required(h.durable).plain.offset,source.size);assert.equal(required(h.durable).plain.frame,4);assert.equal(h.held.size,0);cases.push('locked encryption resumes at authenticated frames, including the terminal frame');
}
{
 const wrong=await passwordKey('wrong passphrase'),h=harness(encrypted,{encrypted:true,key:wrong,segments:8});await assert.rejects(h.pass(),{code:'BACKUP_AUTH_FAILED'});assert.equal(required(h.durable).phase,'plain');assert.equal(h.held.size,0);cases.push('a wrong password is unavailable verification, never confirmed corruption');
}
{
 const h=harness(source,{segments:8});h.entry.kind='note';const result=await h.pass();assert.equal(required(result).complete,true);assert.equal(await digest(required(required(result).opened).blob),fingerprint);assert.equal(h.held.size,1);await required(required(result).opened).release();assert.equal(h.held.size,0);cases.push('structured verification receives a leased file for its original semantic checks');
}
{
 const h=harness(encrypted,{encrypted:true,key,segments:2});h.entry.kind='note';let result:Result|undefined;for(let i=0;i<8;i++){result=await h.pass();if(result.complete)break;}
 assert.ok(required(result).opened);assert.equal(await digest(required(required(result).opened).blob),fingerprint);assert.equal(h.held.size,2);await required(required(result).opened).release();assert.equal(h.held.size,0);cases.push('encrypted structured staging resumes and retains both leases through semantic verification');
}
{
 const h=harness(source,{segments:8});h.entry.kind='note';const verified=await h.pass();await required(verified.opened).release();const handle=required(h.handles.get(required(h.durable).stored.name)),writer=await required(handle.createSyncAccessHandle)();writer.write(new Uint8Array([255]),{at:0});writer.flush();writer.close();
 await assert.rejects(h.pass(),(error:unknown)=>!errorCode(error)&&/scratch verification failed|staging is damaged/.test(errorMessage(error)));assert.equal(h.durable,null);cases.push('staging corruption restarts the read instead of quarantining repository data');
}
{
 const h=harness(encrypted,{encrypted:true,key,segments:3});await h.pass();assert.equal(required(h.durable).phase,'plain');h.version='v2';await assert.rejects(h.pass(),{code:'REPOSITORY_OBJECT_CHANGED'});assert.equal(h.durable,null);cases.push('plaintext continuation revalidates source version after a locked or interrupted interval');
}
for(const corruptAt of [100,encrypted.size-1]){
 const h=harness(encrypted,{encrypted:true,key,segments:3});await h.pass();const handle=required(h.handles.get(required(h.durable).stored.name)),original=new Uint8Array(await(await handle.getFile()).slice(corruptAt,corruptAt+1).arrayBuffer()),writer=await required(handle.createSyncAccessHandle)();writer.write(new Uint8Array([required(original[0])^255]),{at:corruptAt});writer.flush();writer.close();
 let failure:unknown;for(let i=0;i<5;i++){try{await h.pass();}catch(error){failure=error;break;}}assert.ok(failure&&!errorCode(failure)&&/staging is damaged/.test(errorMessage(failure)));assert.equal(h.durable,null);let result:Result|undefined;for(let i=0;i<8;i++){result=await h.pass();if(result.complete)break;}assert.equal(required(result).complete,true);cases.push('damaged cached '+(corruptAt===100?'ciphertext':'terminal tag')+' restarts with bounded range proofs');
}
{
 const bundle=fs.readFileSync('generated/runtime/export-worker.js','utf8');
 let receive:(value:unknown)=>void=()=>{};
 const handle=await outputHandle(),messages:Record<string,unknown>[]=[],context=vm.createContext({Blob,TextEncoder,TextDecoder,Uint8Array,Uint32Array,DataView,WeakMap,Map,Set,crypto:webcrypto,performance,navigator:{storage:{getDirectory:async()=>({getDirectoryHandle:async()=>({getFileHandle:async()=>handle})})}},self:{postMessage:(value:unknown)=>{messages.push(jsonObject(value));receive(value);}}});
 vm.runInContext(bundle,context,{filename:'generated/runtime/export-worker.js'});
 // Browser event dispatch ignores return values; completion is the correlated reply.
 const request=(message:{data:{id:number;type:string;data:unknown}})=>new Promise<unknown>(resolve=>{receive=value=>{const row=jsonObject(value);if(row['id']===message.data.id&&('value' in row||'error' in row))resolve(value);};method(field(context,'self'),'onmessage')(message);});
 await request({data:{id:1,type:'integrity.append',data:{chunk:new Blob(['worker segment']),offset:0,hash:null,output:{kind:'opfs',name:'backup-00000000-0000-0000-0000-000000000001',directory:'@@SD_BACKUP_FILES_OPFS_DIRECTORY@@'}}}});assert.equal(jsonObject(required(messages.at(-1))['value'])['offset'],14,JSON.stringify(required(messages.at(-1))['error']));
 await request({data:{id:2,type:'checksum',data:{value:'existing worker operation'}}});assert.equal(required(messages.at(-1))['value'],createHash('sha256').update('existing worker operation').digest('hex'));cases.push('the one worker build runs integrity segments and every other operation');
}
// Compose the real Drive range transport, continuation/hash implementation and
// shared scheduler. A slow segment exceeding the pass allowance must be saved
// before yielding, then resumed without redownloading that completed segment.
{
 const clock=createFakeClock(),drive=createDriveHarness({clock});await method(drive.provider,'prepare')();await method(drive.provider,'authorize')();
 const h=harness(),repository=field(drive.provider,'repository'),ref=await method(repository,'upload')({kind:'object',id:objectId,name:objectId+'.sdobject',blob:source,size:source.size,digest:fingerprint,exportedAt:'2026-09-01T00:00:00.000Z',appVersion:'QA_FIXTURE'});
 for(const file of ['internal','operation-lifecycle','repository-background'])vm.runInContext(readCoreScript(file),drive.context);
 const bg=method(registeredExports(drive.context,'repository-background',Object.freeze({lifecycle:registeredExports(drive.context,'operation-lifecycle')})),'createCoordinator')(Object.freeze({target:'google-drive',environment:Object.freeze({AbortController,now:clock.now,setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout})}));
 drive.state.rangeChunkDelayMs=35000;const readOffsets:number[]=[];let completed=false,passes=0,transferring=0;
 const scheduler=method(bg,'createIntegrityScheduler')(Object.freeze({budgetMs:120000,budgetCode:'TEST_BUDGET',budgetMessage:'budget',preemptCode:'TEST_PREEMPT',preemptMessage:'preempt',capture:(error:unknown)=>{throw error;},isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>({scanId:'slow-proof',partial:structuredClone(h.durable)}),writeResult:async (result:Result)=>{if(result.complete)completed=true;},yieldTask:async()=>{},execute:async({signal,checkpoint}:{signal:AbortSignal;checkpoint:(value:unknown)=>void})=>{
  try{const result=await h.pass({signal,readRange:async(_entry,range)=>{if(range.length>64)readOffsets.push(range.offset);transferring++;try{const downloaded=jsonObject(await method(repository,'download')(ref,range));return {blob:binary(downloaded['blob']),totalBytes:numeric(downloaded['totalBytes']),version:jsonString(downloaded['version'])};}finally{transferring--;}},onCheckpoint:async value=>{h.durable=structuredClone(value);checkpoint({scanId:'slow-proof',partial:value});}});return {...result,status:result.complete?'completed':'yielded'};}
  catch(error){if(errorCode(error)==='TEST_BUDGET')return {status:'yielded',reason:'budget',complete:false};throw error;}
 }}));
 for(;passes<8&&!completed;passes++){
  const pending:{outcome?:unknown}={};const before=h.durable?.stored?.offset||0;void Promise.resolve(method(scheduler,'run')()).then(value=>{pending.outcome=value;});
  // Fake time moves only while the simulated Drive download waits on it. Real
  // hashing and scratch writes finish on their own schedule, so a loaded
  // machine cannot let fake deadlines outrun them.
  for(let elapsed=0,turns=0;!pending.outcome&&elapsed<500000&&turns<1000000;turns++){await new Promise<void>(resolve=>setImmediate(resolve));if(!pending.outcome&&transferring){await clock.advance(1000);elapsed+=1000;}else await clock.advance(0);}
  assert.ok(pending.outcome);assert.ok(completed||required(h.durable).stored.offset>before,'each healthy slow pass must persist a useful segment');assert.equal(h.held.size,0);
 }
 assert.equal(completed,true);assert.ok(passes>1);assert.deepEqual(readOffsets,[0,1048576,2097152]);assert.equal(required(h.durable).phase,'verified');assert.equal(jsonArray(jsonObject(method(bg,'status')())['active']).length,0);
 await method(drive.provider,'disconnect')();cases.push('slow Drive transport persists each segment before cooperative yield and completes without repeated prefixes');
}
console.log(JSON.stringify({status:'PASS',suite:'integrity-continuation',cases},null,2));
