import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {drainMicrotasks,nextTurn} from '../async-tools.mjs';

import {registeredExports,method} from '../registered-exports.mts';
import {jsonObject,jsonArray} from './read-verification.mts';
import {required} from '../repository-note-ports.mts';
import {bool,field} from '../repository-safety-ports.mts';

type Progress={phase:string;loaded:number;total:number;mode?:string};
type Options={onProgress?:(progress:Progress)=>void;signal?:AbortSignal};
type WorkerMessage={data:unknown};
type Worker={terminate():void;postMessage(message:unknown):void;onmessage?:((message:WorkerMessage)=>void)|null};
const MiB=1048576;
// Real timers that do not keep the process alive: the coordinator's 2-minute idle
// and stall timers stay armed as in the app, but the test exits when its work ends.
const releasingTimers={setTimeout:(fn:()=>void,ms:number)=>{const handle=setTimeout(fn,ms);handle.unref?.();return handle;},clearTimeout};
function loadModule(files:readonly string[],name:string){
  const context={console,Blob,DOMException,AbortController,TextEncoder,TextDecoder,URL,crypto:webcrypto,Map,Set,Object,Promise,Number,String,Math,Uint8Array,Uint32Array,DataView,queueMicrotask,setTimeout,clearTimeout,Symbol};
  Reflect.set(context,'globalThis',context);vm.createContext(context);
  for(const file of files)vm.runInContext(readScript(file),context,{filename:file});
  return {context,module:registeredExports(context,name)};
}

// Coordinator: a 260 MiB attachment is admitted by quota rather than an arbitrary byte ceiling.
{
  const {module}=loadModule(['source/core/internal.ts','source/core/attachment-ingest.ts'],'attachment-ingest');
  let estimateCalls=0;const posted:Record<string,unknown>[]=[];
  const worker:Worker={terminate(){},postMessage(input){const message=jsonObject(input);posted.push(message);if(message['type']==='ingest')queueMicrotask(()=>{this.onmessage?.({data:{id:message['id'],progress:{phase:'copying',loaded:130*MiB,total:260*MiB,mode:'sync'}}});this.onmessage?.({data:{id:message['id'],value:{storageName:jsonObject(message['data'])['storageName'],hash:'a'.repeat(64),size:260*MiB,mode:'sync'}}});});}};
  const coordinator=method(module,'create')({...releasingTimers,createWorker:()=>worker,directory:'study-director-assets-v2',storage:{estimate:async()=>{estimateCalls++;return {quota:1024*MiB,usage:100*MiB};}},randomUUID:()=> '12345678-1234-1234-1234-123456789012'});
  const virtual=new Blob();Object.defineProperty(virtual,'size',{value:260*MiB});
  let progressCalls=0;
  const result=jsonObject(await method(coordinator,'ingest')(virtual,{onProgress:(progress:Progress)=>{progressCalls++;if(progress.phase==='copying')throw new Error('UI callback failure must be isolated');}}));
  assert.equal(result['size'],260*MiB);assert.equal(result['mode'],'sync');assert.equal(estimateCalls,1);assert.ok(progressCalls>=2);assert.equal(posted.filter(row=>row['type']==='ingest').length,1);assert.equal(jsonObject(required(posted[0])['data'])['file'],virtual,'admitted request carries the original Blob');
  console.log('ok - 260 MiB admission is quota-based and progress callback failures are isolated');
}

// Quota failure and pre-aborted requests stop before worker ingestion.
{
  const {module}=loadModule(['source/core/internal.ts','source/core/attachment-ingest.ts'],'attachment-ingest');
  let estimateCalls=0,workerPosts=0;
  const worker={terminate(){},postMessage(){workerPosts++;}};
  const virtual=new Blob();Object.defineProperty(virtual,'size',{value:260*MiB});
  const low=method(module,'create')({...releasingTimers,createWorker:()=>worker,directory:'study-director-assets-v2',storage:{estimate:async()=>{estimateCalls++;return {quota:300*MiB,usage:40*MiB};}},randomUUID:()=> '12345678-1234-1234-1234-123456789012'});
  await assert.rejects(async()=>method(low,'ingest')(virtual),(error:unknown)=>field(error,'name')==='QuotaExceededError');
  assert.equal(workerPosts,0,'quota rejection must happen before worker ingestion');
  const controller=new AbortController();controller.abort();estimateCalls=0;
  await assert.rejects(async()=>method(low,'ingest')(virtual,{signal:controller.signal}),(error:unknown)=>field(error,'name')==='AbortError');
  assert.equal(estimateCalls,0,'already-aborted ingestion must not even perform quota estimation');
  console.log('ok - quota and pre-abort gates fail early');
}

function element(id=''){
  const listeners=new Map<string,(event:unknown)=>unknown>();
  return {id,open:true,value:'',textContent:'',hidden:false,children:[] as unknown[],get childNodes(){return this.children;},dataset:{} as Record<string,string>,scrollTop:0,files:[] as Blob[],max:1,
    classList:{add(){},toggle(){},remove(){}},setAttribute(){},removeAttribute(name:string){if(name==='value')Reflect.deleteProperty(this,'value');},hasAttribute(){return false},
    addEventListener(type:string,fn:(event:unknown)=>unknown){listeners.set(type,fn)},emit(type:string,event:Record<string,unknown>={}){return listeners.get(type)?.({target:this,preventDefault(){},stopImmediatePropagation(){},...event})},
    append(...nodes:unknown[]){this.children.push(...nodes)},appendChild(node:unknown){this.children.push(node)},replaceChildren(...nodes:unknown[]){this.children=[...nodes]},
    querySelector(){return null},querySelectorAll(){return []},closest(){return null},focus(){},scrollIntoView(){},load(){},pause(){},click(){return this.emit('click')}
  };
}

// Library-originated ingestion bypasses the global file-job coordinator; Cancel aborts only its own signal.
{
  const {module}=loadModule(['source/core/internal.ts','source/core/attachments.ts'],'attachments');
  const ids=new Map<string,ReturnType<typeof element>>();
  for(const id of ['library-attachments','attachment-status','attachment-preview','attachment-detail','attachment-list','attachment-search','attachment-count','attachment-cancel','attachment-add','attachment-files','attachment-import','attachment-archive','attachment-export','attachment-progress','attachment-progress-bar','attachment-progress-label','attachment-progress-value'])ids.set(id,element(id));
  let jobCalls=0,cancelCalls=0,putStarted=false,putAborted=false;const lateProgress:Array<NonNullable<Options['onProgress']>>=[];
  const {module:notice}=loadModule(['source/core/internal.ts','source/core/notice-coordinator.ts'],'notice-coordinator');
  const coordinator=method(notice,'createCoordinator')(Object.freeze(releasingTimers)),port=method(coordinator,'presentation')('attachments');
  const document={activeElement:null,getElementById:(id:string)=>ids.get(id)||element(id),querySelectorAll(){return []},querySelector(){return null},createElement:(tag:string)=>element(tag),createDocumentFragment:()=>element('fragment'),addEventListener(){}};
  const {module:foundation}=loadModule(['source/core/internal.ts','source/core/foundation-host.ts'],'foundation-host');
  const views=method(foundation,'createNoticeViews')({document});method(coordinator,'subscribe')(method(views,'renderNotificationSurfaces'));
  const store={
    requireAvailable(){},during:(fn:()=>unknown)=>fn(),list:async()=>[],discard:async()=>0,publish:async()=>1,
    put:async(_id:string,blob:Blob,options:Options):Promise<unknown>=>{putStarted=true;lateProgress.push(required(options.onProgress));options.onProgress?.({phase:'copying',loaded:1,total:blob.size,mode:'async'});return await new Promise((resolve,reject)=>{const onAbort=()=>{putAborted=true;const error=new Error('cancelled');error.name='AbortError';reject(error)};options.signal?.addEventListener('abort',onAbort,{once:true});});},
    get:async()=>null,collect:async (fn:(port:{sweep:()=>Promise<number>;removeMany:()=>Promise<number>})=>unknown)=>fn({sweep:async()=>0,removeMany:async()=>0}),setLibrary:async()=>{},rename:async()=>{}
  };
  const processing={check(){},job:async (fn:()=>unknown)=>{jobCalls++;return fn()},cancel(){cancelCalls++;},run:async()=>'',chooseSave:async()=>null,download(){}};
  const library=method(module,'create')({notifications:port,store,processing,document,interactions:{choose:async()=>null,confirm:async()=>false,notify(){},input:async()=>null},canMutate:()=>true,requireOwner(){},token:()=>1,isActive:()=>true,cleanup(){},renderReference(){},sources:async()=>[],destinations:async()=>[],settle:async()=>{},openLibrary(){},openSource(){},deletionGuard:async()=>()=>true,runExclusive:async(_k:unknown,fn:()=>unknown)=>fn(),removeReferences:async()=>null,insert:async()=>{}});
  method(library,'install')();
  const file=new Blob(['%PDF-1.4\nfixture']);Object.defineProperty(file,'name',{value:'large.pdf'});required(ids.get('attachment-files')).files=[file];required(ids.get('attachment-files')).emit('change');
  await drainMicrotasks();assert.equal(putStarted,true);assert.equal(jobCalls,0,'ingestion must bypass global processing.job');
  required(ids.get('attachment-cancel')).click();await drainMicrotasks();assert.equal(putAborted,true);assert.equal(cancelCalls,0,'ingest cancellation must not call global processing.cancel');
  assert.equal(jsonObject(method(coordinator,'readEvent')('attachments','attachment-operation'))['lifecycle'],'cancelled');
  required(lateProgress[0])({phase:'copying',loaded:9,total:10});assert.equal(required(ids.get('attachment-progress')).hidden,true,'late progress must not reopen a cancelled panel');
  store.put=async(_id:string,blob:Blob,options:Options)=>{lateProgress.push(required(options.onProgress));return {size:blob.size,type:blob.type};};
  required(ids.get('attachment-files')).files=[file];required(ids.get('attachment-files')).emit('change');for(let turn=0;turn<30&&bool(jsonObject(method(library,'status')())['busy']);turn++)await nextTurn();
  assert.equal(jsonObject(method(coordinator,'readEvent')('attachments','attachment-operation'))['lifecycle'],'succeeded');
  const completed=required(ids.get('attachment-status')).textContent;assert.match(completed,/Added 1 attachment/);required(lateProgress[0])({phase:'copying',loaded:1,total:10});required(lateProgress[1])({phase:'copying',loaded:1,total:10});
  assert.equal(required(ids.get('attachment-status')).textContent,completed,'old and terminal callbacks cannot overwrite the new outcome');assert.equal(required(ids.get('attachment-progress')).hidden,true);assert.equal(jsonArray(jsonObject(method(coordinator,'eventStatus')())['toasts']).length,1);
  const pending:{release?:()=>void}={};store.put=async(_id:string,blob:Blob,options:Options)=>{lateProgress.push(required(options.onProgress));await new Promise<void>(resolve=>{pending.release=resolve;});return {size:blob.size,type:blob.type};};
  const upload=method(library,'add')(file);for(let turn=0;turn<30&&!pending.release;turn++)await nextTurn();assert.ok(pending.release);
  const newer=method(port,'begin')({id:'attachment-export',surfaceId:'attachment-status'});method(newer,'finish')('succeeded','Newer export verified.');
  required(lateProgress.at(-1))({phase:'copying',loaded:1,total:10});assert.equal(required(ids.get('attachment-status')).textContent,'Newer export verified.');required(pending.release)();await upload;assert.equal(required(ids.get('attachment-status')).textContent,'Newer export verified.');method(coordinator,'clear')();
  console.log('ok - library ingestion and cancellation are isolated from export/backup coordinator');
}

console.log(JSON.stringify({status:'PASS',suite:'largefile-behavior',pass:'large-file + concurrency behavior'},null,2));
