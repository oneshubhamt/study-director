import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';

for(const file of ['source/core/internal.ts','source/core/mutation-coordinator.ts'])vm.runInThisContext(readScript(file),{filename:file});
import {method,registeredExports} from '../registered-exports.mts';
import {field,bool} from '../repository-safety-ports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import {required} from '../repository-note-ports.mts';
import {deferred} from '../async-tools.mts';
const mod=registeredExports(globalThis,'mutation-coordinator'),freeze=Object.freeze;
type Lease={id:string;owner:string;kind:string;expiresAt:number;renew?:boolean};
type AcquireResult={acquired:boolean;holder?:{expiresAt:number}|null};
type LifetimeOptions={acquire?:(value:Lease,count:number)=>AcquireResult|Promise<AcquireResult>;locks?:{request:(name:string,options:unknown,callback:(lock:object)=>unknown)=>Promise<unknown>}|null;mirrorFailure?:boolean;release?:(id:string,owner:string)=>unknown};
function authorityPort(value:unknown){
 const signal=field(value,'signal');assert.ok(signal instanceof AbortSignal);
 return {signal,assert:(options?:{allowDurableProtected:boolean})=>method(value,'assert')(options),status:()=>{const row=jsonObject(method(value,'status')());return {healthy:bool(row['healthy']),durableProtected:bool(row['durableProtected'])};}};
}
type Authority=ReturnType<typeof authorityPort>;
function coordinatorPort(input:unknown){
 const owner=method(mod,'createCoordinator')(input),call=(name:string,...args:unknown[])=>method(owner,name)(...args);
 return {runExclusive:async(kind:string,operation:(authority:Authority)=>unknown)=>call('runExclusive',kind,(value:unknown)=>operation(authorityPort(value))),status:()=>jsonObject(call('status')),leavePage:(kind:string)=>bool(call('leavePage',kind)),writesBlocked:()=>bool(call('writesBlocked')),foreignActive:()=>bool(call('foreignActive')),blocksUi:()=>bool(call('blocksUi')),assertAuthority:()=>call('assertAuthority'),failClosed:(reason:string,kind:string)=>call('failClosed',reason,kind),clearFault:(kind:string)=>call('clearFault',kind),journalFence:()=>{const fence=call('journalFence');return {assert:()=>method(fence,'assert')()};}};
}

function fixture({durableHeartbeatFailure=false,localHeartbeatFailure=false,renewal=null,releaseGate=null}:{durableHeartbeatFailure?:boolean;localHeartbeatFailure?:boolean;renewal?:Promise<void>|null;releaseGate?:Promise<void>|null}={}){
  let intervalCallback:(()=>void)|null=null,releases=0,acquires=0,localWrites=0,localValue:unknown=null;
  const coordinator=coordinatorPort(freeze({
    configuration:freeze({heartbeatMs:1000,leaseMs:5000,lockName:'qa-mutation',storageKey:'qa-lock'}),
    durable:freeze({
      acquire:async (request:Lease)=>{acquires++;if(renewal&&acquires>1)await renewal;if(durableHeartbeatFailure&&acquires>1)return freeze({acquired:false,holder:freeze({id:'mutation_other',expiresAt:Date.now()+5000})});return freeze({acquired:true,lease:freeze({...request})});},
      release:async()=>{releases++;if(releaseGate)await releaseGate;return true;}
    }),
    environment:freeze({AbortController,addStorageListener:()=>{},clearInterval:()=>{intervalCallback=null;},locks:null,now:()=>Date.now(),randomIdPart:()=> 'abcdefghij',setInterval:(callback:()=>void)=>(intervalCallback=callback,1),setTimeout:(callback:()=>void,delay:number)=>setTimeout(callback,Math.min(delay,2))}),
    hooks:freeze({foreignReleased:()=>{},refreshUi:()=>{},scheduleUpdate:()=>{}}),
    identity:freeze({canMutate:()=>true,status:()=>freeze({tabId:'tabqa123',pageId:'pageqa123',claimId:'claimqa123',revision:1})}),
    local:freeze({getJson:()=>localValue,remove:()=>{localValue=null;return true;},setJson:(_key:string,value:unknown)=>{localWrites++;if(localHeartbeatFailure&&localWrites>1)return false;localValue=value;return true;}})
  }));
  return {coordinator,lease:()=>localValue,heartbeating:()=>intervalCallback!==null,heartbeat:async()=>{required(intervalCallback)();for(let i=0;i<20&&acquires<2;i++)await new Promise(r=>setTimeout(r,1));await new Promise(r=>setTimeout(r,1));},stats:()=>({releases,acquires,localWrites})};
}

{
  const f=fixture({localHeartbeatFailure:true}),gate=deferred(),entered=deferred();const holder:{authority?:Authority}={};
  const task=f.coordinator.runExclusive('clear-library',async value=>{holder.authority=value;entered.resolve();await gate.promise;return 'should-not-commit';});
  await entered.promise;await f.heartbeat();
  assert.equal(required(holder.authority).signal.aborted,true,'local mirror renewal failure must abort the active mutation');
  assert.equal(required(holder.authority).status().durableProtected,true,'durable lease must remain the strongest proven authority after local mirror failure');
  assert.equal(f.stats().releases,0,'local mirror failure must not release the durable lease while the operation is still unwinding');
  assert.throws(()=>required(holder.authority).assert(),(error:unknown)=>field(error,'code')==='STUDY_DIRECTOR_MUTATION_AUTHORITY_LOST');
  assert.equal(required(holder.authority).assert({allowDurableProtected:true}),true,'rollback may proceed only while durable authority remains proven');
  gate.resolve();await assert.rejects(task,(error:unknown)=>field(error,'code')==='STUDY_DIRECTOR_MUTATION_AUTHORITY_LOST');
  assert.equal(f.stats().releases,1,'durable lease must be released only after the operation settles');
  assert.equal(f.coordinator.status()['recoveryFault'],'','local mirror degradation must not permanently block later writes after the durable lease was retained through unwind');
  assert.equal(f.coordinator.writesBlocked(),false,'local mirror degradation must clear with the settled operation once no foreign lease remains');
}

{
  const f=fixture({durableHeartbeatFailure:true}),gate=deferred(),entered=deferred();const holder:{authority?:Authority}={};
  const task=f.coordinator.runExclusive('restore-backup',async value=>{holder.authority=value;entered.resolve();await gate.promise;return true;});
  await entered.promise;await f.heartbeat();
  assert.equal(required(holder.authority).signal.aborted,true,'durable lease renewal failure must abort the active mutation');
  assert.equal(required(holder.authority).status().durableProtected,false,'durable renewal failure must not be treated as rollback-safe authority');
  assert.throws(()=>required(holder.authority).assert({allowDurableProtected:true}),(error:unknown)=>field(error,'code')==='STUDY_DIRECTOR_MUTATION_AUTHORITY_LOST');
  gate.resolve();await assert.rejects(task,(error:unknown)=>field(error,'code')==='STUDY_DIRECTOR_MUTATION_AUTHORITY_LOST');
  assert.match(jsonString(f.coordinator.status()['recoveryFault']),/durable data mutation lease/i,'durable authority loss must remain fail-closed after the active operation unwinds');
  assert.equal(f.coordinator.writesBlocked(),true,'durable authority loss must block later writes until recovery/reload resolves the fault');
}

// A tab closed in the middle of a change leaves its lease in storage until
// it runs out, and nothing announces that. The tab that found it looks again
// when it ends and wakes the work that waited (before, background sync on a
// reopened app stayed paused until something else woke it).
{
  let now=1_000_000,localValue:unknown={version:1,tabId:'tabclosed1',pageId:'pageclosed',claimId:'claimclosed',kind:'managed-recovery',id:'mutation_closed',expiresAt:now+20000};
  const timers:{callback:()=>void;at:number}[]=[];let released=0,refreshed=0;
  const coordinator=coordinatorPort(freeze({
    configuration:freeze({heartbeatMs:1000,leaseMs:20000,lockName:'qa-mutation',storageKey:'qa-lock'}),
    durable:freeze({acquire:async (request:Lease)=>freeze({acquired:true,lease:freeze({...request})}),release:async()=>true}),
    environment:freeze({AbortController,addStorageListener:()=>{},clearInterval:()=>{},locks:null,now:()=>now,randomIdPart:()=> 'abcdefghij',setInterval:()=>1,setTimeout:(callback:()=>void,delay:number)=>{timers.push({callback,at:now+delay});return timers.length;}}),
    hooks:freeze({refreshUi:()=>{refreshed++;},scheduleUpdate:()=>{},foreignReleased:()=>{released++;}}),
    identity:freeze({canMutate:()=>true,status:()=>freeze({tabId:'tabqa123',pageId:'pageqa123',claimId:'claimqa123',revision:1})}),
    local:freeze({getJson:()=>localValue,remove:()=>{localValue=null;return true;},setJson:(_key:string,value:unknown)=>{localValue=value;return true;}})
  }));
  const fire=()=>{const due=timers.filter(timer=>timer.at<=now);for(const timer of due){timers.splice(timers.indexOf(timer),1);timer.callback();}};
  assert.equal(coordinator.writesBlocked(),true,'another tab\'s lease blocks writes here');
  coordinator.writesBlocked();coordinator.foreignActive();assert.equal(timers.length,1,'one look-again, however often it is asked');
  // The other tab is alive and renews before the end: nothing fires early.
  now+=15000;localValue={...jsonObject(localValue),expiresAt:now+20000};now+=5100;fire();
  assert.equal(released,0,'a renewed lease is not taken for ended');assert.equal(timers.length,1,'and it looks again at the new end');
  // The other tab was closed: its lease simply runs out.
  now+=20000;fire();
  assert.equal(coordinator.writesBlocked(),false,'the ended lease no longer blocks writes');
  assert.equal(released,1,'the work that waited is woken once');assert.ok(refreshed>=1,'and the screen is redrawn');
}

console.log(JSON.stringify({status:'PASS',suite:'mutation-coordinator',localMirrorFailClosed:true,durableLeaseFailClosed:true,rollbackRequiresDurableAuthority:true,localMirrorDoesNotBrickApp:true,closedTabLeaseWakes:true},null,2));

const lost=(error:unknown)=>field(error,'code')==='STUDY_DIRECTOR_MUTATION_AUTHORITY_LOST';
const drain=async()=>{for(let i=0;i<32;i++)await Promise.resolve();};
function lifetime({acquire,locks=null,mirrorFailure=false,release}:LifetimeOptions={}){
  let now=100000,revision=1,claimId='claim_a',writable=true,localValue:unknown=null,interval:(()=>void)|null=null;
  const requests:Lease[]=[],releases:{id:string;owner:string}[]=[],mirrors:unknown[]=[],timers:(()=>void)[]=[],durableRows=new Map<string,Lease>();
  const coordinator=coordinatorPort(freeze({
    configuration:freeze({heartbeatMs:1000,leaseMs:5000,lockName:'qa-mutation',storageKey:'qa-lock'}),
    durable:freeze({acquire:async (value:Lease)=>{requests.push(value);const result=acquire?await acquire(value,requests.length):{acquired:true};if(result.acquired)durableRows.set(value.id,{...value});return result;},release:async(id:string,owner:string)=>{releases.push({id,owner});const result=release?await release(id,owner):true;if(result&&durableRows.get(id)?.owner===owner)durableRows.delete(id);return result;}}),
    environment:freeze({AbortController,addStorageListener:()=>{},clearInterval:()=>{interval=null;},locks,now:()=>now,randomIdPart:()=> 'abcdefghij',setInterval:(fn:()=>void)=>(interval=fn,1),setTimeout:(fn:()=>void)=>(timers.push(fn),timers.length)}),
    hooks:freeze({foreignReleased:()=>{},refreshUi:()=>{},scheduleUpdate:()=>{}}),
    identity:freeze({canMutate:()=>writable,status:()=>({tabId:'tabqa',pageId:'pageqa',claimId,revision})}),
    local:freeze({getJson:()=>localValue,remove:()=>{localValue=null;return true;},setJson:(_key:string,value:unknown)=>{mirrors.push(value);if(mirrorFailure&&mirrors.length>1)return false;localValue=value;return true;}})
  }));
  return {coordinator,requests,releases,mirrors,timers,durableRows,get local(){return localValue;},set local(value){localValue=value;},tick:()=>{assert.ok(interval);interval();},advance:(ms:number)=>{now+=ms;},change:({sameClaim=false,canMutate=true}={})=>{revision+=2;if(!sameClaim)claimId='claim_b';writable=canMutate;}};
}
// A foreign reservation is a real admission barrier, not just a UI flag.
{
 const f=lifetime(),foreign={version:1,tabId:'other',pageId:'other',claimId:'other',id:'mutation_other',expiresAt:110000};f.local=foreign;
 let entered=false,error:unknown;
 try{await f.coordinator.runExclusive('clear-library',()=>{entered=true;});}catch(failure){error=failure;}
 assert.equal(entered,false,'a competing foreign lease must deny entry');
 assert.match(String(field(error,'message')||''),/Another Study Director tab/u);
 assert.deepEqual(f.requests,[],'no durable write may be attempted under a competing mirror');
 assert.deepEqual(f.local,foreign);
 f.local=null;await f.coordinator.runExclusive('clear-library',()=>{entered=true;});
 assert.equal(entered,true,'an eligible successor can write after release');
}
// A stale revision within an unchanged claim is still stale authority.
{
 const gate=deferred<AcquireResult>(),f=lifetime({acquire:()=>gate.promise});let entered=false;
 const task=f.coordinator.runExclusive('clear-library',()=>{entered=true;}).catch((error:unknown)=>error);
 await drain();f.change({sameClaim:true});gate.resolve({acquired:true});const error=await task;
 assert.equal(entered,false,'an old revision cannot borrow the same claim after asynchronous admission');
 assert.equal(lost(error),true);assert.deepEqual(f.mirrors,[]);assert.equal(f.releases.length,1);
}
// Baseline reproducer: the real checked owner must not enter the operation
// after its durable acquire resolves for a former ownership claim.
for(const sameClaim of [false,true]){
  const gate=deferred<AcquireResult>(),f=lifetime({acquire:()=>gate.promise});let entered=false;
  const task=f.coordinator.runExclusive('clear-library',()=>{entered=true;});const rejected=assert.rejects(task,lost);
  await drain();assert.equal(f.requests.length,1);
  assert.equal(f.coordinator.blocksUi(),true,'pending acquisition reserves the operation and UI');
  await assert.rejects(f.coordinator.runExclusive('restore-backup',()=>assert.fail('overlapping request entered')),/already running/u);
  f.change({sameClaim});const successor={version:1,tabId:'tabqa',pageId:'pageqa',claimId:'claim_b',id:'mutation_successor',expiresAt:999999};f.local=successor;
  const successorDurable={id:successor.id,owner:'successor-owner',kind:'restore-backup',expiresAt:successor.expiresAt};f.durableRows.set(successorDurable.id,successorDurable);
  gate.resolve({acquired:true});await rejected;assert.equal(entered,false);assert.deepEqual(f.mirrors,[]);
  assert.deepEqual(f.releases,[{id:required(f.requests[0]).id,owner:required(f.requests[0]).owner}]);assert.deepEqual(f.local,successor,'cleanup preserves a successor mirror');
  assert.deepEqual([...f.durableRows.values()],[successorDurable],'retired acquisition releases only its own durable record, never the successor');
  assert.equal(f.coordinator.status()['active'],'');
}
{
  const gate=deferred(),f=lifetime({locks:{request:async(_name,_options,callback)=>{await gate.promise;return callback({});}}});
  const task=f.coordinator.runExclusive('restore-backup',()=>assert.fail('stale Web Lock entered'));const rejected=assert.rejects(task,lost);await drain();f.change();gate.resolve();await rejected;
  assert.equal(f.requests.length,0,'stale Web Lock cannot request a durable lease');
}
{
  const f=lifetime({acquire:(_value,count)=>count===1?{acquired:false,holder:{expiresAt:103000}}:{acquired:true}});
  const task=f.coordinator.runExclusive('restore-recovery',()=>assert.fail('stale recovery retry entered'));const rejected=assert.rejects(task,lost);
  await drain();assert.equal(f.timers.length,1);f.change();required(f.timers[0])();await rejected;assert.equal(f.requests.length,1,'recovery wait cannot reacquire for new owner');
}
{
  const gate=deferred<AcquireResult>(),f=lifetime({acquire:()=>gate.promise});const task=f.coordinator.runExclusive('clear-library',()=>assert.fail('expired acquisition entered'));const rejected=assert.rejects(task,lost);
  await drain();f.advance(5000);gate.resolve({acquired:true});await rejected;assert.deepEqual(f.mirrors,[]);
}
{
  const f=lifetime(),gate=deferred();const lifetimes:{old?:Authority;current?:Authority}={};
  await f.coordinator.runExclusive('clear-library',authority=>{lifetimes.old=authority;assert.equal(authority.assert(),true);});
  assert.throws(()=>required(lifetimes.old).assert(),lost);assert.throws(()=>required(lifetimes.old).assert({allowDurableProtected:true}),lost);assert.deepEqual(required(lifetimes.old).status(),{healthy:false,durableProtected:false});
  const next=f.coordinator.runExclusive('restore-backup',async authority=>{lifetimes.current=authority;await gate.promise;});await drain();
  assert.notEqual(required(f.requests[0]).id,required(f.requests[1]).id,'same-time attempts must have distinct IDs');
  assert.throws(()=>required(lifetimes.old).assert(),lost);assert.equal(required(lifetimes.current).assert(),true);assert.equal(f.coordinator.assertAuthority(),true);gate.resolve();await next;
  assert.equal(f.coordinator.assertAuthority(),true,'ambient preflight remains available outside mutation');
}
for(const loss of ['claim','revision','expiry','mirror-then-claim','renewal-race']){
  const renewal=deferred<AcquireResult>(),f=lifetime({mirrorFailure:loss==='mirror-then-claim',acquire:(_value,count)=>loss==='renewal-race'&&count===2?renewal.promise:{acquired:true}}),gate=deferred();const holder:{authority?:Authority}={};
  const task=f.coordinator.runExclusive('clear-library',async value=>{holder.authority=value;await gate.promise;});const rejected=assert.rejects(task,lost);await drain();
  if(loss==='mirror-then-claim'){f.tick();await drain();assert.equal(required(holder.authority).assert({allowDurableProtected:true}),true);f.change();}
  else if(loss==='expiry')f.advance(5000);
  else if(loss==='renewal-race'){f.tick();await drain();f.change();renewal.resolve({acquired:true});await drain();assert.equal(f.mirrors.length,1,'late renewal must not mirror successor ownership');}
  else f.change({sameClaim:loss==='revision'});
  assert.throws(()=>required(holder.authority).assert({allowDurableProtected:true}),lost,loss);
  assert.equal(required(holder.authority).signal.aborted,true);assert.deepEqual(required(holder.authority).status(),{healthy:false,durableProtected:false});
  gate.resolve();await rejected;assert.equal(f.coordinator.writesBlocked(),true);
  assert.ok(f.releases.every(value=>value.owner===required(f.requests[0]).owner));
}
{
  const release=deferred<boolean>(),f=lifetime({release:()=>release.promise});const holder:{authority?:Authority}={};
  const task=f.coordinator.runExclusive('clear-library',value=>{holder.authority=value;});await drain();assert.equal(f.releases.length,1);
  assert.throws(()=>required(holder.authority).assert(),lost,'authority retires before asynchronous release settles');
  await assert.rejects(f.coordinator.runExclusive('restore-backup',()=>assert.fail('release overlapped')),/already running/u);
  release.resolve(true);await task;
}

{
  const {coordinator}=lifetime();
  coordinator.failClosed('library fault','library-clear');coordinator.failClosed('restore fault','restore');
  coordinator.clearFault('restore');assert.equal(coordinator.status()['recoveryKind'],'library-clear');assert.equal(coordinator.writesBlocked(),true);
  await assert.rejects(coordinator.runExclusive('restore-recovery',()=>assert.fail('unrelated recovery admitted')),/library fault/u);
  await coordinator.runExclusive('library-clear-recovery',authority=>{assert.equal(coordinator.writesBlocked(),false);const fence=coordinator.journalFence();assert.equal(fence.assert(),true);authority.assert();coordinator.clearFault('library-clear');});
  assert.equal(coordinator.writesBlocked(),false);
  const retired:{fence?:ReturnType<typeof coordinator.journalFence>}={};await coordinator.runExclusive('restore-backup',()=>{retired.fence=coordinator.journalFence();});
  assert.throws(()=>required(retired.fence).assert(),lost);
}

// An update keeps its lease until the page reloads, and the lease's release
// waits on the database, which a page being unloaded does not finish (F36: the
// reloaded app started read-only, without today's session). Leaving the page
// drops the lease there and then, and only for that update.
{
  const f=fixture(),gate=deferred(),entered=deferred();
  const task=f.coordinator.runExclusive('pwa-update',async()=>{entered.resolve();await gate.promise;});
  await entered.promise;
  assert.equal(field(f.lease(),'kind'),'pwa-update','the update holds the lease while it waits for the reload');
  assert.equal(f.coordinator.leavePage('restore-backup'),false,'another operation\'s name drops nothing');
  assert.equal(field(f.lease(),'kind'),'pwa-update');
  assert.equal(f.coordinator.leavePage('pwa-update'),true);
  assert.equal(f.lease(),null,'leaving the page drops its lease at once');
  assert.equal(f.heartbeating(),false,'and nothing renews it');
  assert.equal(f.stats().releases,0,'the durable copy is left to run out, not awaited');
  gate.resolve();await task;
  assert.equal(f.stats().releases,1,'a page that stays (back from the cache) still finishes the release');
  assert.equal(f.coordinator.leavePage('pwa-update'),false,'with no update running there is nothing to drop');
}

// The update usually ends just before the reload, so the page leaves while
// the finished operation still awaits its durable release on the database.
// The lease must go then too (the typed coordinator first refused a finished
// operation here, and the reloaded app waited the lease's full 20 seconds).
{
  const releaseGate=deferred(),f=fixture({releaseGate:releaseGate.promise});
  const task=f.coordinator.runExclusive('pwa-update',async()=>{});
  for(let i=0;i<20&&f.stats().releases<1;i++)await new Promise(resolve=>setTimeout(resolve,1));
  assert.equal(f.stats().releases,1,'the finished update is awaiting its durable release');
  assert.equal(field(f.lease(),'kind'),'pwa-update','and still holds its local lease meanwhile');
  assert.equal(f.coordinator.leavePage('pwa-update'),true,'the page leaving during the release drops the lease');
  assert.equal(f.lease(),null,'the lease leaves with the page while the release is still pending');
  releaseGate.resolve();await task;
}

// A renewal already waiting on the database when the page leaves does not
// bring the lease back once it completes (F36 a4e01c5).
{
  const renewal=deferred(),f=fixture({renewal:renewal.promise}),gate=deferred(),entered=deferred();
  const task=f.coordinator.runExclusive('pwa-update',async()=>{entered.resolve();await gate.promise;});
  await entered.promise;
  await f.heartbeat();
  assert.equal(f.stats().acquires,2,'a renewal is waiting on the database');
  assert.equal(f.coordinator.leavePage('pwa-update'),true);
  assert.equal(f.lease(),null);
  renewal.resolve();
  for(let i=0;i<5;i++)await new Promise(resolve=>setTimeout(resolve,1));
  assert.equal(f.lease(),null,'the renewal that completes after the page left does not write the lease again');
  assert.equal(f.coordinator.status()['recoveryFault'],'','and leaving is not taken for a lost lock');
  gate.resolve();await task;
}
console.log('PASS: update lease leaves with the page, immutable origin, pending reservation, retired authority, recovery wait, stale renewal and expired durable protection');
