import {readCoreScript} from '../core-script.mts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {createFakeClock} from '../fake-clock.mts';
for(const name of ['internal','operation-lifecycle','exports'])vm.runInThisContext(readCoreScript(name));
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import {bool,errorMessage} from '../repository-safety-ports.mts';

const owner=registeredExports(globalThis,'exports',Object.freeze({lifecycle:registeredExports(globalThis,'operation-lifecycle')}));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'sd-file-lifetimes-')),readers=new Map<string,number>(),retained=new Set<string>();let failRetentionScan=false;
type Lock={name:string};
type Reference={name:string;size:number;hash:string};
const locks={async request<T>(name:string,options:{mode?:'shared';ifAvailable?:boolean},callback:(lock:Lock|null)=>T|Promise<T>){
  if(options.mode==='shared'){readers.set(name,(readers.get(name)||0)+1);try{return await callback({name});}finally{readers.set(name,(readers.get(name)||1)-1);}}
  return callback(readers.get(name)?null:{name});
}};
const directory={async getFileHandle(name:string,{create=false}={}){const filename=path.join(root,name);if(create)fs.writeFileSync(filename,'');return {write:(bytes:string)=>fs.writeFileSync(filename,bytes),getFile:()=>fs.openAsBlob(filename)};},async *entries(){for(const name of fs.readdirSync(root))yield [name,{kind:'file'}] as const;},async removeEntry(name:string){fs.unlinkSync(path.join(root,name));}};
const storage={getDirectory:async()=>({getDirectoryHandle:async()=>directory})};
const clock=createFakeClock(),errors:unknown[]=[];
function blob(value:unknown){if(!(value instanceof Blob))throw Error('Expected scratch file Blob');return value;}
function createStore(){
 const store=method(owner,'createFileStore')({storage,locks,now:clock.now,setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout,onError:(error:unknown)=>errors.push(error),retained:async()=>{if(failRetentionScan)throw new Error('retention scan failed');return [...retained];}});
 return {
  stage:async()=>{const row=jsonObject(await method(store,'stage')()),handle=row['handle'];return {name:jsonString(row['name']),handle:{write:(bytes:string)=>method(handle,'write')(bytes),getFile:async()=>blob(await method(handle,'getFile')())}};},
  bind:(file:Blob,name:string)=>blob(method(store,'bind')(file,name)),
  read:async(ref:Reference)=>blob(await method(store,'read')(ref)),
  release:async(file:Blob)=>{await method(store,'release')(file);},
  collect:async()=>{const result=jsonObject(await method(store,'collect')());return {status:jsonString(result['status'])};},
  pin:(file:Blob)=>{const release=method(store,'pin')(file);if(typeof release!=='function')throw Error('Expected scratch pin release');return ()=>{Reflect.apply(release,undefined,[]);};},
  status:()=>({pending:bool(jsonObject(method(store,'status')())['pending'])})
 };
}
const store=createStore();
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
try{
 const stage=await store.stage();stage.handle.write('saved bytes');const original=store.bind(await stage.handle.getFile(),stage.name),ref={name:stage.name,size:11,hash:createHash('sha256').update('saved bytes').digest('hex')};
 const one=await store.read(ref),two=await store.read(ref);
 await store.release(original);await store.release(one);await store.release(one);await tick();await store.collect();assert.equal(await two.text(),'saved bytes','releasing producer/another reader must not reclaim the surviving reader');
 await store.release(two);await tick();await store.collect();assert.equal(fs.existsSync(path.join(root,ref.name)),false,'last reader permits reclamation');
 const durable=await store.stage();durable.handle.write('journal');const blob=store.bind(await durable.handle.getFile(),durable.name);retained.add(durable.name);await store.release(blob);await tick();await store.collect();assert.ok(fs.existsSync(path.join(root,durable.name)),'durable IDB reference protects bytes after tab leases disappear');
 // Reopen through an independent owner using only the retained reference.
 const fresh=createStore(),journalRef={name:durable.name,size:7,hash:createHash('sha256').update('journal').digest('hex')};
 const reopened=await fresh.read(journalRef);assert.equal(await reopened.text(),'journal');
 assert.equal(createHash('sha256').update(Buffer.from(await reopened.arrayBuffer())).digest('hex'),journalRef.hash);
 await fresh.release(reopened);await tick();await fresh.collect();
 assert.equal(fs.readFileSync(path.join(root,durable.name),'utf8'),'journal','fresh collection must retain exact durable bytes');
 retained.clear();await store.collect();assert.equal(fs.existsSync(path.join(root,durable.name)),false);
 const pinned=await store.stage();pinned.handle.write('download');const pinnedBlob=store.bind(await pinned.handle.getFile(),pinned.name),unpin=store.pin(pinnedBlob);await store.release(pinnedBlob);await store.collect();assert.equal(fs.existsSync(path.join(root,pinned.name)),true,'a browser-download pin must defer scratch reclamation after the caller releases its blob');unpin();await tick();await tick();await store.collect();assert.equal(fs.existsSync(path.join(root,pinned.name)),false,'unpinning a released browser download must complete deferred release and allow reclamation');
 const gcStage=await store.stage();gcStage.handle.write('gc');const gcBlob=store.bind(await gcStage.handle.getFile(),gcStage.name);failRetentionScan=true;await assert.doesNotReject(store.release(gcBlob),'opportunistic post-release GC must not turn an otherwise successful file operation into failure');assert.equal((await store.collect()).status,'unavailable');assert.match(errorMessage(errors.at(-1)),/retention scan failed/);assert.equal(store.status().pending,true,'failed collection retains its lifecycle and diagnostic outcome');assert.equal(fs.existsSync(path.join(root,gcStage.name)),true);assert.equal(fs.readFileSync(path.join(root,gcStage.name),'utf8'),'gc','failed retention scan preserves bytes, not merely a filename');failRetentionScan=false;await store.collect();assert.equal(fs.existsSync(path.join(root,gcStage.name)),false,'a later successful explicit collector must reclaim the orphan left by a failed opportunistic collection');
 await assert.rejects(store.read({name:'../escape',size:1,hash:'a'.repeat(64)}),/invalid/i);
 console.log(JSON.stringify({status:'PASS',suite:'file-lifetimes',independentReaders:true,idempotentRelease:true,durableRetention:true,freshOwnerReadback:true,unreferencedCleanup:true,deferredPinnedRelease:true,bestEffortAutomaticGc:true,explicitGcStillDiagnostic:true,unsafeNamesRejected:true}));
}finally{fs.rmSync(root,{recursive:true,force:true})}
