import {readCoreScript,coreScriptPath} from '../core-script.mts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {Worker} from 'node:worker_threads';
import {createProcessingEngine} from '../../../portable/processing.ts';
import {nextTurn} from '../async-tools.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import {required} from '../repository-note-ports.mts';
import {field,errorMessage} from '../repository-safety-ports.mts';
import {processingRequest,binary} from '../../../portable/request-decoder.ts';

type WorkerEvent={data:unknown};
type WorkerError={message?:string;preventDefault:()=>void};
type WorkerPort={postMessage:(message:unknown)=>void;terminate:()=>void;onmessage?:(event:WorkerEvent)=>void;onerror?:(error:WorkerError)=>void};
type FakeHandle={name?:string;createWritable:()=>Promise<{write:(blob:Blob)=>Promise<unknown>;close?:()=>Promise<unknown>;abort:()=>Promise<unknown>}>;getFile:()=>Promise<Blob|null>};
type FakeWindow={URL:{createObjectURL:()=>string;revokeObjectURL:()=>void};setTimeout:(fn:()=>void)=>void;showSaveFilePicker?:()=>Promise<unknown>;showOpenFilePicker?:()=>Promise<unknown>};
function createCoordinator(options:unknown){
  const owner=method(module,'createCoordinator')(options);
  const call=(name:string,...args:unknown[])=>method(owner,name)(...args);
  return {
    status:()=>jsonObject(call('status')),
    run:async(type:string,data:unknown,options?:unknown)=>call('run',type,data,options),
    job:async(fn:()=>unknown,options?:unknown)=>call('job',fn,options),
    cancel:()=>call('cancel'),
    chooseSave:async(name:string,types:unknown)=>call('chooseSave',name,types),
    save:async(file:{blob:Blob;filename:string},handle?:unknown,options?:unknown)=>jsonObject(await call('save',file,handle,options)),
    open:async(input:unknown)=>call('open',input),
    receiveStream:async(stream:ReadableStream<unknown>,size:number,options?:unknown)=>binary(await call('receiveStream',stream,size,options))
  };
}
function gate(){let release:()=>void=()=>{throw Error('Gate not initialized');};const waiting=new Promise<void>(resolve=>{release=resolve;});return {waiting,release};}


for(const file of ['internal','operation-lifecycle','exports']){const filename=coreScriptPath(file);vm.runInThisContext(readCoreScript(file),{filename});}
const module=registeredExports(globalThis,'exports',Object.freeze({lifecycle:registeredExports(globalThis,'operation-lifecycle')}));
const workerSource=fs.readFileSync('generated/runtime/export-worker.js','utf8');
let alive=0,created=0,downloads=0,failStart=false,hold=false,lastWorker:WorkerPort|null=null;const workerTypes:string[]=[];
const fakeWindow:FakeWindow={URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{}},setTimeout:fn=>fn()};
const document={body:{appendChild:()=>{}},createElement:()=>({click:()=>{downloads++;},remove:()=>{}})};
function createWorker(){
  if(failStart)throw new Error('Worker startup unavailable');
  const native=new Worker(`const {parentPort}=require('node:worker_threads');global.self=global;self.postMessage=value=>parentPort.postMessage(value);${workerSource};parentPort.on('message',data=>self.onmessage({data}));`,{eval:true});
  alive++;created++;let stopped=false;
  const wrapper:WorkerPort={postMessage:data=>{workerTypes.push(jsonString(field(data,'type')));if(!hold)native.postMessage(data);},terminate:()=>{if(!stopped){stopped=true;alive--;void native.terminate();}}};
  native.on('message',data=>wrapper.onmessage?.({data}));native.on('error',error=>wrapper.onerror?.({message:errorMessage(error),preventDefault(){}}));lastWorker=wrapper;return wrapper;
}
function currentWorker():WorkerPort|null{return lastWorker;}
const fileStates:Record<string,unknown>[]=[];const coordinator=createCoordinator({createWorker,window:fakeWindow,document,onState:(state:unknown)=>fileStates.push(jsonObject(state))});
const engine=createProcessingEngine();
const order:string[]=[],firstGate=gate();const firstJob=coordinator.job(async()=>{order.push('first');await firstGate.waiting;});const secondJob=coordinator.job(async()=>order.push('second'),{wait:true});
assert.equal(coordinator.status()['busy'],true);assert.equal(coordinator.status()['fileBusy'],false,'managed work must not claim the standalone file controls');
firstGate.release();await Promise.all([firstJob,secondJob]);assert.deepEqual(order,['first','second']);
const fileGate=gate();const fileJob=coordinator.job(async()=>fileGate.waiting,{surface:'file'});
assert.equal(coordinator.status()['fileBusy'],true,'standalone work owns the file processing controls');fileGate.release();await fileJob;
assert.equal(coordinator.status()['fileBusy'],false,'standalone controls must clear on completion');
const png=new Blob([new Uint8Array([137,80,78,71,1,2,3])],{type:'image/png'});
const scenarios=[];
await coordinator.job(async()=>{
  const firstCreated=created;
  const checksumProgress:unknown[]=[];assert.equal(await coordinator.run('checksum',{value:png},{onProgress:(progress:unknown)=>checksumProgress.push(progress)}),await engine.run('checksum',{value:png}));assert.ok(checksumProgress.length>0&&field(checksumProgress.at(-1),'loaded')===png.size,'blob checksum verification must expose real per-call progress');
  const body={seq:0,entityType:'areaNote',items:[{key:'Ethics',text:'नमस्ते 🌱'}],algorithm:'sha256',maxLineBytes:65536};
  const chunk=jsonObject(await coordinator.run('chunk',body));assert.deepEqual(chunk,await engine.run('chunk',body));
  const writer=await coordinator.run('encode.open',{gzip:true,maxBytes:100000});
  await coordinator.run('encode.write',{id:writer,line:jsonString(chunk['line'])+'\n'});
  const blob=await coordinator.run('encode.finish',{id:writer});
  const reader=await coordinator.run('decode.open',{file:blob,gzip:true,maxBytes:100000,maxLineBytes:65536});
  const first=await coordinator.run('decode.next',{id:reader});assert.deepEqual(field(field(first,'value'),'value'),JSON.parse(jsonString(chunk['line'])));
  assert.equal(field(await coordinator.run('decode.next',{id:reader}),'done'),true);
  const markup=jsonString(await coordinator.run('markdown',{doc:{type:'Doc',content:[{type:'Paragraph',content:[{type:'Text',param:'bold',marks:{Strong:true}}]},{type:'SDImage',param:{assetId:'image',alt:'Diagram'}}]},text:'',paths:{image:'assets/a.png'}}));
  assert.equal(markup,'**bold**\n\n![Diagram](assets/a.png)\n','blocks are kept apart by a blank line');
  const zip=binary(await coordinator.run('zip',{files:[{name:'a.md',blob:new Blob([markup])},{name:'assets/a.png',blob:png}],date:'2026-09-06T00:00:00Z'}));
  assert.equal(zip.type,'application/zip');assert.equal(new DataView(await zip.slice(0,4).arrayBuffer()).getUint32(0,true),0x04034b50);
  assert.equal(created,firstCreated+1,'one worker serves a complete job');
  await assert.rejects(coordinator.job(async()=>{}),/Another file operation/);
});
assert.equal(alive,0);assert.equal(coordinator.status()['busy'],false);scenarios.push('real worker round-trip, ZIP, Markdown, Unicode, shared lifetime, exclusive jobs');

let pickerCalled=false,writes=0,closed=0,aborted=0,stored:Blob|null=null;
const handle:FakeHandle={name:'Chosen.sdbackup',createWritable:async()=>({write:async blob=>{writes++;stored=blob;},close:async()=>{closed++;},abort:async()=>{aborted++;}}),getFile:async()=>stored};
fakeWindow.showSaveFilePicker=()=>{pickerCalled=true;return Promise.resolve(handle);};
const picked=coordinator.chooseSave('test.sdbackup',{'application/octet-stream':['.sdbackup']});assert.equal(pickerCalled,true,'picker is invoked before yielding');
workerTypes.length=0;const result=await coordinator.save({blob:png,filename:'test.sdbackup'},await picked);assert.equal(result['status'],'saved');assert.equal(result['filename'],'Chosen.sdbackup');assert.equal(writes,1);assert.equal(closed,1);assert.equal(alive,0);assert.equal(workerTypes.includes('equalFiles'),true,'unknown file provenance must retain exact byte-for-byte save verification');

// Staged outputs from our own copy/encryption stream are plain scratch files.
// Save As compares the reopened destination with them byte for byte, which is
// bound by reading speed, and rejects any difference.
let proofStage=0;const proofNames=new WeakMap<Blob,string>(),proofWorkerTypes:string[]=[],proofWorkerOutputs:unknown[]=[];
const proofFiles={stage:async()=>({name:'staged-'+(++proofStage),directory:'scratch~prof_ben_mve00000_abcdef01',handle:{}}),bind:(blob:Blob,name:string)=>{proofNames.set(blob,name);return blob;},nameOf:(blob:Blob)=>proofNames.get(blob)||null,release:async()=>true,collect:async()=>true};
function createProofWorker(){let stopped=false;const wrapper:WorkerPort={terminate:()=>{stopped=true;},postMessage:message=>{const type=jsonString(field(message,'type')),data=field(message,'data'),id=field(message,'id');proofWorkerTypes.push(type);structuredClone(message);const output=field(data,'output');if(output)proofWorkerOutputs.push(output);queueMicrotask(()=>{void (async()=>{if(stopped)return;try{let value:unknown;if(type==='file.copy'){assert.equal(field(data,'proof'),undefined,'staged copies carry no hash receipt');const file=binary(field(data,'file'));value=new Blob([file],{type:file.type});}else{const request=processingRequest(type,data);value=await engine.run(request.type,request.data);}wrapper.onmessage?.({data:{id,value}});}catch(error){wrapper.onmessage?.({data:{id,error:{name:field(error,'name'),message:errorMessage(error),code:field(error,'code')}}});}})();});}};return wrapper;}
const proofCoordinator=createCoordinator({createWorker:createProofWorker,window:fakeWindow,document,files:proofFiles}),proofed=binary(await proofCoordinator.run('file.copy',{file:png}));
assert.deepEqual(proofWorkerOutputs,[{kind:'opfs',name:'staged-1',directory:'scratch~prof_ben_mve00000_abcdef01'}],'worker file operations must receive only an opaque scratch identity and the profile folder it lives in');
let proofStored:Blob|null=null;const proofHandle:FakeHandle={name:'Proof.sdbackup',async createWritable(){const parts:BlobPart[]=[];return {write:async part=>parts.push(part),close:async()=>{proofStored=new Blob(parts);},abort:async()=>{}};},getFile:async()=>proofStored};
proofWorkerTypes.length=0;const progress:unknown[]=[];const proofSaved=await proofCoordinator.save({blob:proofed,filename:'proof.sdbackup'},proofHandle,{onProgress:(value:unknown)=>progress.push(value)});assert.equal(proofSaved['status'],'saved');assert.deepEqual(proofWorkerTypes,['equalFiles'],'Save As verifies by byte comparison alone');assert.ok(progress.some(value=>field(value,'loaded')===png.size&&field(value,'total')===png.size),'writing and checking report progress');
const goodProofStored=binary(await proofHandle.getFile());assert.deepEqual(new Uint8Array(await goodProofStored.arrayBuffer()),new Uint8Array(await png.arrayBuffer()),'independent reopened bytes equal the original');proofHandle.getFile=async()=>new Blob([goodProofStored,new Uint8Array([1])]);await assert.rejects(proofCoordinator.save({blob:proofed,filename:'proof.sdbackup'},proofHandle),(error:unknown)=>field(error,'fileWritten')===true&&/did not match/.test(errorMessage(error)),'a changed reopened destination is rejected');
const flipped=new Uint8Array(await goodProofStored.arrayBuffer());flipped[flipped.length-1]=required(flipped[flipped.length-1])^1;proofHandle.getFile=async()=>new Blob([flipped]);await assert.rejects(proofCoordinator.save({blob:proofed,filename:'proof.sdbackup'},proofHandle),(error:unknown)=>field(error,'fileWritten')===true&&/did not match/.test(errorMessage(error)),'one changed byte is rejected');
proofHandle.getFile=async()=>proofStored;scenarios.push('Save As compares the saved file with the staged one and rejects any difference');
handle.getFile=async()=>new Blob([new Uint8Array(png.size)]);
await assert.rejects(coordinator.save({blob:png,filename:'test'},handle),(error:unknown)=>field(error,'fileWritten')===true&&/did not match/.test(errorMessage(error)));
handle.createWritable=async()=>({write:async()=>{throw new Error('disk full');},abort:async()=>{aborted++;}});
await assert.rejects(coordinator.save({blob:png,filename:'test'},handle),/disk full/);assert.equal(aborted,1);
handle.createWritable=async()=>({write:async()=>coordinator.cancel(),close:async()=>{throw new Error('Must not close a cancelled write');},abort:async()=>{aborted++;}});
await assert.rejects(coordinator.save({blob:png,filename:'test'},handle),(error:unknown)=>field(error,'name')==='AbortError'&&!field(error,'fileWritten'));assert.equal(aborted,2);
handle.createWritable=async()=>({write:async blob=>stored=blob,close:async()=>coordinator.cancel(),abort:async()=>{throw new Error('A closed file must not be aborted');}});handle.getFile=async()=>stored;
await assert.rejects(coordinator.save({blob:png,filename:'test'},handle),(error:unknown)=>field(error,'name')==='AbortError'&&field(error,'fileWritten')===true);
fakeWindow.showSaveFilePicker=async()=>{throw new DOMException('cancelled','AbortError');};
await assert.rejects(coordinator.chooseSave('test',{}),{name:'AbortError'});assert.equal(downloads,0);
delete fakeWindow.showSaveFilePicker;assert.equal(await coordinator.chooseSave('test',{}),null);
assert.equal((await coordinator.save({blob:png,filename:'test'}))['status'],'downloaded');assert.equal(downloads,1);
let fallbackOpened=0;assert.equal(await coordinator.open({click:()=>fallbackOpened++}),null);assert.equal(fallbackOpened,1);
fakeWindow.showOpenFilePicker=async()=>[{getFile:async()=>png}];assert.equal(await coordinator.open({}),png);
fakeWindow.showOpenFilePicker=async()=>{throw new DOMException('cancelled','AbortError');};assert.equal(await coordinator.open({}),null);
scenarios.push('picker activation, cancellation, fallback, verified save, mismatched reopen, write abort, open');

hold=true;
const running=coordinator.job(()=>coordinator.run('checksum',{value:png}),{surface:'file'});
await nextTurn();assert.equal(coordinator.status()['fileBusy'],true,'standalone cancel control must remain visible during processing');coordinator.cancel();assert.ok(fileStates.some(state=>state['fileBusy']&&state['phase']==='Cancelling standalone file…'),'cancellation must immediately show a status in the standalone section');await assert.rejects(running,{name:'AbortError'});assert.equal(coordinator.status()['fileBusy'],false,'cancelled standalone processing must clear its controls');assert.equal(alive,0);
hold=false;failStart=true;await assert.rejects(coordinator.run('checksum',{value:png}),/startup unavailable/);assert.equal(coordinator.status()['busy'],false);failStart=false;
assert.equal(typeof await coordinator.run('checksum',{value:png}),'string');assert.equal(alive,0);
hold=true;const failure=coordinator.run('checksum',{value:png});await nextTurn();required(required(currentWorker()).onerror)({preventDefault(){}});await assert.rejects(failure,/processor failed/);hold=false;assert.equal(alive,0);
await assert.rejects(coordinator.run('parseBlob',{file:new Blob(['{']),maxBytes:100}),/JSON|Expected/);
await coordinator.job(async()=>{
  const id=await coordinator.run('decode.open',{file:new Blob(['x'.repeat(256)]),maxBytes:128,maxLineBytes:64});
  await assert.rejects(coordinator.run('decode.next',{id}),/expands beyond/);
});
assert.equal(alive,0);scenarios.push('cancel, startup failure, runtime failure, retry, malformed JSON, decompression bounds, teardown');
// Own scratch resources immediately, including failure while acquiring a stream reader.
{
  let staged=0,released=0;
  const files={stage:async()=>({name:'receive-scratch-'+(++staged),handle:{}}),release:async()=>{released++;}};
  const receiver=createCoordinator({createWorker,window:fakeWindow,document,files});
  const locked=new ReadableStream();const owner=locked.getReader();
  await assert.rejects(receiver.receiveStream(locked,1),TypeError);
  assert.equal(staged,1);assert.equal(released,1,'failed reader acquisition must release staged storage');
  owner.releaseLock();assert.equal(receiver.status()['busy'],false);
}
// Native file writers accept ordinary buffer views, including slices, but reject shared backing memory.
{
  const writableChunks:Uint8Array<ArrayBuffer>[]=[];
  const handle={
    async createWritable(){return {async write(chunk:Uint8Array<ArrayBuffer>){
      assert.ok(chunk.buffer instanceof ArrayBuffer);
      writableChunks.push(chunk);
    },async close(){},async abort(){}};},
    async getFile(){return new Blob(writableChunks);}
  };
  const files={stage:async()=>({name:'receive-view',handle}),bind:(file:Blob)=>file,release:async()=>{}};
  const receiver=createCoordinator({createWorker,window:fakeWindow,document,files});
  const regular=Uint8Array.of(0,1,2,0).subarray(1,3);
  const shared=new Uint8Array(new SharedArrayBuffer(4));shared.set([0,3,4,0]);
  const stream=new ReadableStream({start(controller){controller.enqueue(regular);controller.enqueue(shared.subarray(1,3));controller.close();}});
  const received=await receiver.receiveStream(stream,4);
  assert.deepEqual([...new Uint8Array(await received.arrayBuffer())],[1,2,3,4]);
  assert.equal(required(writableChunks[0]).buffer,regular.buffer,'ordinary download chunks retain their backing storage');
}
// An abort during asynchronous staging must not start copy/encryption work afterward.
for(const type of ['file.copy','crypto.stream.encrypt']){
  const abort=new AbortController();let released=0,workerStarts=0;
  const files={stage:async()=>{abort.abort();return {name:'cancelled-stage',handle:{}};},release:async()=>{released++;},bind:(value:Blob)=>value};
  const stagedCoordinator=createCoordinator({window:fakeWindow,document,files,createWorker:()=>{workerStarts++;const wrapper:WorkerPort={terminate(){},postMessage(message){queueMicrotask(()=>required(wrapper.onmessage)({data:{id:field(message,'id'),value:png}}));}};return wrapper;}});
  await assert.rejects(stagedCoordinator.run(type,{file:png},{signal:abort.signal}),{name:'AbortError'});
  assert.equal(workerStarts,0);assert.equal(released,1);assert.equal(stagedCoordinator.status()['busy'],false);
}
for(const mode of ['success','write-failure','cancel-close']){
  const abort=new AbortController();let releases=0,writerAborts=0;const parts:BlobPart[]=[];
  const files={stage:async()=>({name:'stream-stage',handle:{
    createWritable:async()=>({write:async (part:BlobPart)=>{if(mode==='write-failure')throw new Error('disk full');parts.push(part);},close:async()=>{if(mode==='cancel-close')abort.abort();},abort:async()=>{writerAborts++;}}),
    getFile:async()=>new Blob(parts)
  }}),bind:(value:Blob)=>value,release:async()=>{releases++;}};
  const receiver=createCoordinator({createWorker,window:fakeWindow,document,files});
  const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array([1,2,3]));controller.close();}});
  if(mode==='success')assert.deepEqual(new Uint8Array(await (await receiver.receiveStream(stream,3,{signal:abort.signal})).arrayBuffer()),new Uint8Array([1,2,3]));
  else await assert.rejects(receiver.receiveStream(stream,3,{signal:abort.signal}),mode==='cancel-close'?{name:'AbortError'}:/disk full/);
  assert.equal(stream.locked,false);assert.equal(receiver.status()['busy'],false);
  assert.equal(releases,mode==='success'?0:1);assert.equal(writerAborts,mode==='write-failure'?1:0);
}
scenarios.push('failed stream-reader acquisition releases scratch; staging cancellation prevents worker dispatch');
// Small parts stored back to back are checked with one read: each digest is
// the standard SHA-256 of its part, and a changed byte shows in that part only.
{
  const parts=[new Uint8Array(1000).fill(1),new Uint8Array(0),new Uint8Array(70000).fill(7),new Uint8Array(5).fill(9)],file=new Blob(parts);let at=0;
  const ranges=parts.map(part=>{const range={start:at,end:at+part.length};at+=part.length;return range;});
  const digests=await engine.run('checksum.ranges',{file,ranges});
  assert.deepEqual(digests,await Promise.all(parts.map(part=>engine.run('checksum',{value:new Blob([part])}))));
  const changed=new Uint8Array(await file.arrayBuffer());changed[1500]=required(changed[1500])^1;const after=await engine.run('checksum.ranges',{file:new Blob([changed]),ranges});
  assert.deepEqual(after.map((digest,index)=>digest===digests[index]),[true,true,false,true]);
  for(const bad of [[],[{start:0,end:file.size+1}],[{start:10,end:5}],[{start:0,end:20},{start:10,end:30}]])await assert.rejects(engine.run('checksum.ranges',{file,ranges:bad}),/Checksum ranges are invalid/u);
  await assert.rejects(engine.run('checksum.ranges',{file:new Blob([new Uint8Array(17*1048576)]),ranges:[{start:0,end:17*1048576}]}),/Checksum ranges are invalid/u,'one read stays bounded to 16 MB');
  scenarios.push('back-to-back parts checked with one bounded read');
}
// Malformed transport requests must reject through the emitted worker and release it.
for(const [type,data,pattern] of [
 ['file.hash',{file:'not a Blob'},/file is required/],
 ['encode.write',{id:'wrong',line:'{}'},/finite number/],
 ['integrity.digest',{hash:{version:1,length:0,state:[1],tail:[]}},/checkpoint/],
 ['markdown',{doc:{content:[null]},paths:{}},/Markdown child/]
] as const){await assert.rejects(coordinator.run(type,data),pattern);assert.equal(alive,0);assert.equal(coordinator.status()['busy'],false);}
assert.equal(await coordinator.run('file.hash',{file:new Blob(['abc'])}),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
scenarios.push('malformed transport rejects through real workers; subsequent hash succeeds');
// A worker response is untrusted even when its request was valid. In particular,
// a truthy non-boolean must never certify that saved bytes match the source.
{
  let response:unknown,workers=0,releases=0;
  const files={stage:async()=>({name:'bad-reply-stage',directory:'scratch',handle:{}}),release:async()=>{releases++;},bind:(value:Blob)=>value,pin:()=>()=>{}};
  const client=createCoordinator({window:fakeWindow,document,files,createWorker:()=>{
    workers++;let stopped=false;
    const wrapper:WorkerPort={terminate(){if(!stopped){stopped=true;workers--;}},postMessage(message){queueMicrotask(()=>required(wrapper.onmessage)({data:{id:field(message,'id'),value:response}}));}};return wrapper;
  }});
  for(const [type,data,bad] of [
    ['equalFiles',{a:png,b:png},'yes'],
    ['chunk',{seq:0,entityType:'note',items:[],algorithm:'sha256',maxLineBytes:65536},{line:'{}',checksum:7}],
    ['integrity.append',{}, {offset:1,checksum:'digest',hash:{version:1,length:1,state:[0],tail:[0]}}],
    ['file.copy',{file:png},{size:png.size}]
  ] as const){
    response=bad;
    await assert.rejects(client.run(type,data),/File processor returned an invalid/);
    assert.equal(workers,0,'malformed replies must release their worker');
    assert.equal(client.status()['busy'],false);
  }
  assert.equal(releases,1,'invalid staged-file reply must release scratch storage');
  response=true;assert.equal(await client.run('equalFiles',{a:png,b:png}),true);
  assert.equal(workers,0);assert.equal(client.status()['busy'],false);
  scenarios.push('malformed worker replies reject, release staged resources, and permit a successful retry');
}
console.log(JSON.stringify({status:'PASS',scenarios,workersCreated:created,workersRemaining:alive},null,2));
