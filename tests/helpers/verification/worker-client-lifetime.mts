import {readCoreScript,coreScriptPath} from '../core-script.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
function required<T>(value:T|undefined|null):T{assert.ok(value!==undefined&&value!==null,'Expected fixture value');return value;}
function property(value:unknown,key:string){return value&&typeof value==='object'?Reflect.get(value,key) as unknown:undefined;}
type WorkerEvent={data?:unknown;preventDefault?:()=>void};
class FakeWorker{
  messages:Record<string,unknown>[]=[];terminated=0;throwPost=false;throwTerminate=false;
  onmessage:((event:WorkerEvent)=>void)|null=null;onerror:((event:WorkerEvent)=>void)|null=null;onmessageerror:((event:WorkerEvent)=>void)|null=null;
  postMessage(value:unknown){this.messages.push(jsonObject(value));if(this.throwPost)throw Error('clone');}
  terminate(){this.terminated++;if(this.throwTerminate)throw Error('terminate');}
}
function receive(worker:FakeWorker,event:WorkerEvent){required(worker.onmessage)(event);}
function idOf(value:Record<string,unknown>){const id=value['id'];if(typeof id!=='number')throw Error('Expected worker request id');return id;}
function workerAt(workers:FakeWorker[],index:number){return required(workers[index]);}
function firstMessage(worker:FakeWorker){return required(worker.messages[0]);}
function lastMessage(worker:FakeWorker){return required(worker.messages.at(-1));}
function port(owner:unknown){
  const call=(name:string,...args:unknown[])=>method(owner,name)(...args);
  return {status:()=>jsonObject(call('status')),verify:async(name:string,hash:string,size:number,options?:{signal?:AbortSignal})=>call('verify',name,hash,size,options),
    remove:async(name:string)=>call('remove',name),ingest:async(file:Blob,options?:{signal?:AbortSignal})=>call('ingest',file,options),
    run:async(type:string,data:unknown,options?:{signal?:AbortSignal})=>call('run',type,data,options),destroy:()=>call('destroy'),
    preflight:async(size:number)=>jsonObject(await call('preflight',size)),job:async(work:()=>Promise<unknown>)=>call('job',work)};
}
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function clock(){let now=0,next=0;const timers=new Map<number,{fn:()=>void;at:number}>();return {timers,setTimeout(fn:()=>void,ms:number){const id=++next;timers.set(id,{fn,at:now+ms});return id;},clearTimeout(id:number){timers.delete(id);},tick(ms:number){now+=ms;for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.fn();}}};}
function fixture(kind='attachment-ingest'){
  const time=clock(),workers:FakeWorker[]=[],context={console,Blob,TextEncoder,AbortController,DOMException,setTimeout:time.setTimeout,clearTimeout:time.clearTimeout};vm.createContext(context);
  for(const name of ['internal','operation-lifecycle',kind])vm.runInContext(readCoreScript(name),context,{filename:coreScriptPath(name)});
  let failStart=false,abandoned=0;const createWorker=()=>{if(failStart)throw new Error('startup');const worker=new FakeWorker();workers.push(worker);return worker;};
  const mod=registeredExports(context,kind,Object.freeze({lifecycle:registeredExports(context,'operation-lifecycle')})),api=port(kind==='attachment-ingest'?method(mod,'create')({createWorker,directory:'study-director-assets-v2',randomUUID:()=> 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',setTimeout:time.setTimeout,clearTimeout:time.clearTimeout,stallTimeoutMs:100,cancelTimeoutMs:10,onAbandoned:()=>abandoned++}):method(mod,'createCoordinator')({createWorker,window:{},document:{}}));
  return {api,time,workers,get abandoned(){return abandoned;},failStart:()=>{failStart=true;}};
}
const cases:string[]=[];
{
  const h=fixture(),a=h.api.verify('source','hash',1),b=h.api.remove('source');const results=Promise.allSettled([a,b]);assert.equal(h.api.status()['busy'],true);h.time.tick(100);assert.ok((await results).every(r=>r.status==='rejected'&&property(r.reason,'code')==='ATTACHMENT_WORKER_TIMEOUT'));assert.equal(h.api.status()['busy'],false);assert.equal(h.time.timers.size,0);assert.equal(workerAt(h.workers,0).terminated,1);cases.push('stall rejects every request and clears timers');
}
{
  const h=fixture(),controller=new AbortController(),result=h.api.ingest(new Blob(['data']),{signal:controller.signal});const rejection=assert.rejects(result,{name:'AbortError'});await flush();const old=workerAt(h.workers,0),lateMessage=required(old.onmessage),lateError=required(old.onerror),id=idOf(firstMessage(old));
  receive(old,{data:{id,progress:{loaded:1,total:4}}});h.time.tick(95);assert.equal(h.api.status()['busy'],true);controller.abort();assert.equal(lastMessage(old)['type'],'cancel');h.time.tick(9);receive(old,{data:{id,progress:{loaded:4,total:4}}});h.time.tick(1);await rejection;assert.equal(h.api.status()['busy'],false);assert.equal(h.abandoned,1);assert.equal(h.time.timers.size,0);
  const retry=h.api.remove('new');const current=workerAt(h.workers,1),newId=idOf(firstMessage(current));lateMessage({data:{id:newId,value:'stale'}});lateError({});assert.equal(h.api.status()['busy'],true);receive(current,{data:{id:newId,value:true}});assert.equal(await retry,true);assert.equal(current.terminated,0);h.api.destroy();cases.push('cancel deadline ignores progress and retired worker callbacks; retry works');
}
{
  const h=fixture(),controller=new AbortController(),result=h.api.ingest(new Blob(['x']),{signal:controller.signal});const rejection=assert.rejects(result,{name:'AbortError'});await flush();controller.abort();const worker=workerAt(h.workers,0);receive(worker,{data:{id:idOf(firstMessage(worker)),value:{storageName:'late'}}});await rejection;assert.equal(h.abandoned,1);assert.equal(h.time.timers.size,1,'only the idle release remains');h.api.destroy();assert.equal(h.time.timers.size,0);cases.push('late success cannot commit a cancelled ingest');
}
for(const mode of ['messageerror','error','throwTerminate']){
  const h=fixture(),result=h.api.remove('x'),rejection=assert.rejects(result);workerAt(h.workers,0).throwTerminate=mode==='throwTerminate';if(mode==='messageerror')required(workerAt(h.workers,0).onmessageerror)({});else if(mode==='error')required(workerAt(h.workers,0).onerror)({});else h.api.destroy();await rejection;assert.equal(h.api.status()['busy'],false);assert.equal(h.time.timers.size,0);
}
cases.push('error, unreadable response and throwing teardown still settle');
{
  const h=fixture();h.failStart();await assert.rejects(h.api.remove('x'),/startup/);assert.equal(h.api.status()['busy'],false);assert.equal(h.time.timers.size,0);const c=new AbortController();c.abort();await assert.rejects(h.api.verify('x','hash',1,{signal:c.signal}),{name:'AbortError'});assert.equal(h.workers.length,0);cases.push('startup and pre-cancel clean up');
}
{
  const h=fixture('exports'),c=new AbortController(),result=h.api.run('checksum',{value:new Blob(['x'])},{signal:c.signal});const rejection=assert.rejects(result,{name:'AbortError'});await flush();const old=workerAt(h.workers,0),late=required(old.onerror);c.abort();await rejection;const retry=h.api.run('checksum',{value:'x'});await flush();late({});assert.equal(h.api.status()['busy'],true);const current=workerAt(h.workers,1);receive(current,{data:{id:idOf(firstMessage(current)),value:'ok'}});assert.equal(await retry,'ok');assert.equal(h.api.status()['busy'],false);assert.equal(h.time.timers.size,0);cases.push('export retired errors cannot terminate a replacement');
}
{
  const h=fixture(),context={console,Blob,setTimeout:h.time.setTimeout,clearTimeout:h.time.clearTimeout};vm.createContext(context);for(const file of ['internal','operation-lifecycle','attachment-ingest'])vm.runInContext(readCoreScript(file),context);
  const api=port(method(registeredExports(context,'attachment-ingest'),'create')({directory:'study-director-assets-v2',createWorker:()=>{throw new Error('must not start');},storage:{estimate:()=>new Promise(()=>{})}}));
  const c=new AbortController(),result=api.ingest(new Blob(['x']),{signal:c.signal}),rejection=assert.rejects(result,{name:'AbortError'});c.abort();await rejection;assert.equal(h.time.timers.size,0);
  const preflight=api.preflight(1);h.time.tick(5000);assert.equal((await preflight)['checked'],false);assert.equal(h.time.timers.size,0);cases.push('quota preflight timeout and cancel settle before worker dispatch');
}
{
  const h=fixture('exports'),context={Blob,TextEncoder,AbortController,setTimeout:h.time.setTimeout,clearTimeout:h.time.clearTimeout};vm.createContext(context);for(const file of ['internal','operation-lifecycle','exports'])vm.runInContext(readCoreScript(file),context);
  let resumed=0,called=false;const api=port(method(registeredExports(context,'exports',Object.freeze({lifecycle:registeredExports(context,'operation-lifecycle')})),'createCoordinator')({createWorker:()=>{throw new Error('must not dispatch');},window:{},document:{},files:{status:()=>({busy:true}),settled:()=>new Promise(()=>{}),suspend:()=>()=>resumed++}}));
  const picker=api.job(async()=>{called=true;});assert.equal(called,true,'a scratch hold must preserve synchronous picker activation');await picker;
  const result=api.run('checksum',{value:'x'}),rejected=assert.rejects(result,{code:'BACKUP_GC_UNSETTLED'});await flush();h.time.tick(10000);await rejected;assert.equal(api.status()['busy'],false);assert.equal(h.time.timers.size,0);assert.ok(resumed>=2);cases.push('scratch settlement deadline rejects safely and preserves picker activation');
}
// An idle attachment worker is let go after two quiet minutes; a new request
// keeps it, and the next one after it went starts a fresh worker.
{
  const h=fixture(),reply=(worker:FakeWorker,value=true)=>receive(worker,{data:{id:idOf(lastMessage(worker)),value}});
  const first=h.api.remove('a'),worker=workerAt(h.workers,0);reply(worker);assert.equal(await first,true);
  h.time.tick(119999);assert.equal(worker.terminated,0,'a quiet worker stays for two minutes');
  const second=h.api.remove('b');h.time.tick(10);reply(worker);assert.equal(await second,true);
  h.time.tick(119999);assert.equal(worker.terminated,0,'each request restarts the quiet period');
  h.time.tick(1);assert.equal(worker.terminated,1,'the worker is let go once quiet');assert.equal(h.time.timers.size,0);
  const third=h.api.remove('c');assert.equal(h.workers.length,2,'the next request starts a fresh worker');reply(workerAt(h.workers,1));assert.equal(await third,true);
  cases.push('an idle attachment worker is released after two quiet minutes');
}
// The transport must prove its result before callers can publish metadata.
{
  const h=fixture(),file=new Blob(['data']),bad=h.api.ingest(file);
  const rejected=assert.rejects(bad,/invalid result/);await flush();
  const worker=workerAt(h.workers,0),request=firstMessage(worker);
  receive(worker,{data:{id:idOf(request),value:{storageName:'different',hash:'a'.repeat(64),size:4,mode:'async'}}});
  await rejected;assert.equal(h.abandoned,1,'invalid ingestion must schedule orphan cleanup');
  const retry=h.api.ingest(file);await flush();const next=lastMessage(worker);
  const result={storageName:jsonString(jsonObject(next['data'])['storageName']),hash:'b'.repeat(64),size:4,mode:'async'};
  receive(worker,{data:{id:idOf(next),value:result}});assert.deepEqual(await retry,result);
  const verify=h.api.verify(result.storageName,result.hash,result.size),invalid=assert.rejects(verify,/invalid result/);
  receive(worker,{data:{id:idOf(lastMessage(worker)),value:'true'}});await invalid;
  const remove=h.api.remove(result.storageName);receive(worker,{data:{id:idOf(lastMessage(worker)),value:true}});assert.equal(await remove,true);
  h.api.destroy();assert.equal(h.time.timers.size,0);cases.push('invalid transport results reject and permit reuse');
}
console.log(JSON.stringify({status:'PASS',suite:'worker-client-lifetime',cases},null,2));
