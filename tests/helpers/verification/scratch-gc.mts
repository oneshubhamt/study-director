import {readCoreScript,coreScriptPath} from '../core-script.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

function fixture(files=new Map<string,Blob>(),keep=new Set<string>()){
  const timers=new Map<number,{fn:()=>void;ms:number}>(),locksHeld=new Set<string>(),errors:unknown[]=[];
  let sequence=0,stamp=0,fail=false,readDelay=0,readHook:(()=>void)|null=null;
  const name=(i:number)=>'backup-'+String(i).padStart(8,'0')+'-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const dir={async *entries(){for(const key of files.keys())yield [key,{kind:'file'}] as const;},getFileHandle:async(key:string,{create=false}={})=>{if(create)files.set(key,new Blob(['x']));return {getFile:async()=>files.get(key)};},removeEntry:async(key:string)=>{files.delete(key);}};
  const locks={request:async<T,>(key:string,options:{ifAvailable?:boolean},work:(lock:{key:string}|null)=>T|Promise<T>)=>{if(options.ifAvailable&&locksHeld.has(key))return work(null);return work({key});}};
  const context=vm.createContext({Blob,TextEncoder,AbortController,crypto:webcrypto,setTimeout:(fn:()=>void,ms:number)=>{timers.set(++sequence,{fn,ms});return sequence;},clearTimeout:(id:number)=>timers.delete(id)});
  for(const file of ['internal','operation-lifecycle','exports'])vm.runInContext(readCoreScript(file),context,{filename:coreScriptPath(file)});
  const exportsOwner=registeredExports(context,'exports',Object.freeze({lifecycle:registeredExports(context,'operation-lifecycle')}));
  const store=method(exportsOwner,'createFileStore')({storage:{getDirectory:async()=>({getDirectoryHandle:async()=>dir})},locks,retained:async()=>{stamp+=readDelay;readHook?.();if(fail)throw new Error('journal unavailable');return [...keep];},maxEntries:3,now:()=>stamp,onError:(error:unknown)=>errors.push(error)});
  const api={
    stage:async()=>({name:jsonString(jsonObject(await method(store,'stage')())['name'])}),
    release:async(name:string)=>method(store,'release')(name),
    collect:async()=>{const result=jsonObject(await method(store,'collect')());return {status:jsonString(result['status']),reason:result['reason'],visited:result['visited']};},
    status:()=>jsonObject(method(store,'status')()),
    suspend:()=>{const resume=method(store,'suspend')();if(typeof resume!=='function')throw Error('Expected suspension release');return ()=>{Reflect.apply(resume,undefined,[]);};}
  };
  return {files,keep,timers,locksHeld,errors,api,name,fail:(value:boolean)=>{fail=value;},advance:(ms:number)=>{stamp+=ms;},delay:(ms:number)=>{readDelay=ms;},onRead:(hook:(()=>void)|null)=>{readHook=hook;}};
}
async function bytes(files:Map<string,Blob>,name:string){const file=files.get(name);assert.ok(file,'expected surviving scratch bytes');return file.text();}
function retryDelay(timers:Map<number,{fn:()=>void;ms:number}>){const timer=timers.values().next().value;assert.ok(timer);return timer.ms;}
function diagnostic(error:unknown){assert.ok(error&&typeof error==='object'&&'message' in error);return jsonString(error.message);}
const cases:string[]=[];
{
  const h=fixture();for(let i=1;i<=10;i++)h.files.set(h.name(i),new Blob(['x']));h.keep.add(h.name(1));const staged=await h.api.stage();let passes=0;for(let i=0;i<20;i++){const r=await h.api.collect();assert.ok(typeof r.visited==='number'&&r.visited<=3);passes++;if(r.status==='completed')break;}assert.ok(passes>1);assert.ok(h.files.has(h.name(1)));assert.ok(h.files.has(staged.name));assert.equal(h.files.size,2);await h.api.release(staged.name);assert.ok(h.files.has(staged.name),'release must not await a whole-directory sweep');assert.equal(h.api.status()['scheduled'],true);await h.api.collect();assert.equal(h.files.has(staged.name),false);cases.push('bounded passes resume while journal and producer leases preserve bytes');
}
{
  const h=fixture();h.files.set(h.name(1),new Blob(['x']));h.fail(true);assert.equal((await h.api.collect()).status,'unavailable');assert.match(diagnostic(h.errors[0]),/journal unavailable/);assert.equal(h.api.status()['pending'],true);assert.equal(h.files.size,1);assert.equal(await bytes(h.files,h.name(1)),'x');assert.equal(retryDelay(h.timers),1800000);h.fail(false);assert.equal((await h.api.collect()).status,'completed');assert.equal(h.files.size,0);assert.equal(h.timers.size,0);cases.push('unknown retained metadata fails closed and retry recovers');
}
{
  const h=fixture();h.files.set(h.name(1),new Blob(['x']));const resume=h.api.suspend();assert.equal((await h.api.collect()).status,'deferred');assert.equal(h.api.status()['pending'],true);assert.equal(h.api.status()['blocker'],'foreground-busy');assert.equal(h.files.size,1);assert.equal(h.api.status()['busy'],false);resume();assert.equal(h.api.status()['scheduled'],true);await h.api.collect();assert.equal(h.files.size,0);cases.push('foreground suspension retains intent and resumes later');
}
{
  const h=fixture();for(let i=1;i<=5;i++)h.files.set(h.name(i),new Blob(['x']));h.locksHeld.add('@@SD_BACKUP_FILES_OPFS_DIRECTORY@@:'+h.name(1));let r:Awaited<ReturnType<typeof h.api.collect>>|undefined;for(let i=0;i<5;i++){r=await h.api.collect();if(r.reason==='reader-locked')break;}assert.equal(r?.reason,'reader-locked');assert.ok(h.files.has(h.name(1)));assert.equal(await bytes(h.files,h.name(1)),'x');assert.equal(retryDelay(h.timers),300000);h.locksHeld.clear();await h.api.collect();assert.equal(h.files.size,0);cases.push('external reader lock survives batches and retains a retry');
}
// Slow strict preparation cannot consume every opportunity. The first
// candidate must finish; subsequent candidates respect both budgets and leases.
for(const latency of [0,4999,5000,6000,20000]){
 const h=fixture();h.delay(latency);for(let i=1;i<=7;i++)h.files.set(h.name(i),new Blob(['x']));h.keep.add(h.name(1));
 let complete=false;for(let pass=0;pass<10;pass++){const before=h.files.size,r=await h.api.collect();assert.ok(typeof r.visited==='number'&&r.visited<=3);if(r.status==='completed'){complete=true;break;}assert.ok(r.visited>0||h.files.size<before,'a healthy attempt must consume a candidate');}
 assert.equal(complete,true);assert.deepEqual([...h.files.keys()],[h.name(1)]);assert.equal(h.api.status()['pending'],false);
 cases.push('finite scratch cleanup advances with '+latency+'ms retained reads');
}
{
 const h=fixture();h.delay(6000);h.files.set(h.name(1),new Blob(['x']));const suspension:{release?:()=>void}={};h.onRead(()=>{suspension.release=h.api.suspend();});
 assert.equal((await h.api.collect()).status,'yielded');assert.equal(h.files.size,1,'foreground arrival during a slow proof read forbids deletion');h.onRead(null);assert.ok(suspension.release);suspension.release();await h.api.collect();assert.equal(h.files.size,0);cases.push('slow proof reads still yield to foreground before deletion');
}
{
 const h=fixture(),first=h.name(31),second=h.name(32);h.files.set(first,new Blob(['orphan']));h.files.set(second,new Blob(['pinned-after-first-sweep']));
 let protectedReads=0;
 h.onRead(()=>{protectedReads++;if(protectedReads===2)h.keep.add(second);});
 const result=await h.api.collect();
 assert.equal(result.status,'completed');
 assert.equal(protectedReads,2,'journal/retention metadata must be re-read under each candidate lock');
 assert.equal(h.files.has(first),false);
 assert.equal(h.files.has(second),true,'new journal pin between candidate reads must prevent deletion');
 const reopened=fixture(h.files,h.keep);assert.equal((await reopened.api.collect()).status,'completed');
 assert.equal(await bytes(reopened.files,second),'pinned-after-first-sweep','independent collector preserves newly journaled payload');
 reopened.keep.delete(second);assert.equal((await reopened.api.collect()).status,'completed');assert.equal(reopened.files.size,0,'retired journal allows collection');
 cases.push('mid-pass journal pin is revalidated for each deletion');
}
console.log(JSON.stringify({status:'PASS',suite:'scratch-gc',cases},null,2));
