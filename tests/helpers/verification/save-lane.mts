import type {LaneInput,SaveLaneModule,SaveState} from '../../../types/pilot.ts';
import {registeredModule} from '../registered-exports.mts';
import {readRuntimeSource} from '../../helpers/runtime-source.mts';
import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createFakeClock} from '../../helpers/fake-clock.mts';
import {deferred} from '../async-tools.mts';

// The one save engine behind notes, Diary reflections and the Review
// reflection: the first edit is written at once, continued typing at most
// DELAY_MS later, one write at a time, always with the latest value; a failure
// keeps the value and retries on its own.
const clock=createFakeClock('2026-10-05T10:00:00.000Z');
const context=vm.createContext({console,Promise,Object,Symbol,Error,TypeError,String,Number,Math,Array,Set,Map,WeakMap,JSON,setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout,queueMicrotask});
vm.runInContext(readRuntimeSource('source/core/internal.ts'),context,{filename:'source/core/internal.ts'});
vm.runInContext(readScript('source/core/save-lane.ts'),context,{filename:'source/core/save-lane.ts'});
const SaveLane=registeredModule<SaveLaneModule>(context,'save-lane',{format:'study-director.save-lane-module',contractVersion:1});
const settle=()=>clock.drainMicrotasks(32);
function lane<T>(write:LaneInput<T,void>['write']){
  const states:string[]=[];
  const api=SaveLane.createLane<T,void>(Object.freeze({label:'Diary reflection',write,onState:(state:SaveState,error:unknown)=>states.push(error?`${state}:${error instanceof Error?error.message:String(error)}`:state),environment:Object.freeze({setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout})}));
  return {api,states};
}

{ // The first edit is written at once; typing that follows waits for the pause.
  const writes:string[]=[],{api,states}=lane<string>(async value=>{writes.push(value);});
  api.schedule('a');assert.equal(api.pending(),true);await clock.advance(0);await settle();assert.deepEqual(writes,['a'],'an edit after a quiet moment is written immediately');
  await clock.advance(100);api.schedule('ab');await clock.advance(100);api.schedule('abc');
  await clock.advance(SaveLane.DELAY_MS-201);await settle();assert.deepEqual(writes,['a'],'edits during the pause wait');
  await clock.advance(1);await settle();assert.deepEqual(writes,['a','abc'],'only the latest value is written');assert.equal(states.at(-1),'saved');assert.equal(api.pending(),false);assert.equal(api.writing(),false);await api.tail();assert.equal(await api.settled(),true);
}
{ // Continuous typing is never more than one pause behind.
  const writes:[number,number][]=[],{api}=lane<number>(async value=>{writes.push([clock.now(),value]);});
  const start=clock.now();let last=start;
  for(let index=1;index<=40;index+=1){api.schedule(index);await clock.advance(30);await settle();}
  await clock.advance(SaveLane.DELAY_MS);await settle();
  for(const [at] of writes){assert.ok(at-last<=SaveLane.DELAY_MS,`writes ${at-last} ms apart`);last=at;}
  assert.equal(writes.at(-1)![1],40,'the final value is written');assert.ok(writes.length<=Math.ceil(1200/SaveLane.DELAY_MS)+2,'writes are throttled');
}
{ // A failed write keeps its value and retries without another edit.
  let fail=true;const writes:string[]=[],{api,states}=lane<string>(async value=>{writes.push(value);if(fail)throw new Error('Storage unavailable');});
  api.schedule('keep this draft');await assert.rejects(api.flush(),/Storage unavailable/);assert.equal(await api.settled(),false);assert.equal(api.pending(),true);assert.equal(api.writing(),false);
  assert.match(states.at(-1)!,/^error:Storage unavailable/);assert.match(api.failure()!.message,/Diary reflection could not be saved: Storage unavailable\. Study Director keeps retrying/);
  fail=false;await clock.advance(SaveLane.RETRY_DELAYS_MS[0]!);await settle();
  assert.deepEqual(writes,['keep this draft','keep this draft']);assert.equal(api.failure(),null);assert.equal(states.at(-1),'saved');
}
{ // A failed older write never replaces a newer queued value.
  let rejectFirst!:(reason:unknown)=>void;const writes:string[]=[],{api}=lane<string>(value=>{writes.push(value);return value==='old'?new Promise<void>((_,reject)=>{rejectFirst=reject;}):Promise.resolve();});
  api.schedule('old');const first=api.flush();assert.equal(api.writing(),true);const failed=assert.rejects(first,/old failed/);await settle();
  api.schedule('new');const newer=api.flush();let newerSettled=false;
  void newer.then(()=>{newerSettled=true;},()=>{});
  rejectFirst(new Error('old failed'));await failed;await settle();
  assert.equal(newerSettled,true,'the newer flush must settle after the older write fails');
  assert.deepEqual(writes,['old','new'],'only the newer value follows the failed write');
  // No unbounded wait on a mutant-created pending retry.
  const final=api.flush();let finalSettled=false;void final.then(()=>{finalSettled=true;},()=>{});await settle();
  assert.equal(finalSettled,true,'a superseded failed write must not leave a pending retry');
  assert.deepEqual(writes,['old','new'],'no superseded value may be written again');
}
for(const failAfter of [100,SaveLane.DELAY_MS+50]){ // A superseded failure leaves the newer value's timing alone.
  let rejectOld!:(reason:unknown)=>void;const writes:[number,string][]=[],{api}=lane<string>(value=>{writes.push([clock.now(),value]);return value==='old'?new Promise<void>((_,reject)=>{rejectOld=reject;}):Promise.resolve();});
  const start=clock.now();api.schedule('old');await clock.advance(0);await settle();
  await clock.advance(50);api.schedule('new');
  await clock.advance(failAfter-50);rejectOld(new Error('old failed'));await settle();await clock.advance(0);await settle();
  await clock.advance(SaveLane.DELAY_MS);await settle();
  assert.deepEqual(writes.map(([,value])=>value),['old','new'],'the old value is not retried over the new one');
  assert.ok(writes[1]![0]-start<=Math.max(failAfter,SaveLane.DELAY_MS),`the new value is written without a retry pause (${writes[1]![0]-start} ms)`);
  await clock.advance(120000);await settle();assert.equal(writes.length,2,'nothing is retried after the new value saved');assert.equal(api.failure(),null);
}
{ // Retries back off, a newer value ends the pause, and cancel drops what is pending.
  const attempts:[number,string][]=[],{api}=lane<string>(async value=>{attempts.push([clock.now(),value]);throw new Error('down');});
  api.schedule('x');await api.flush().catch(()=>{});
  for(const delay of SaveLane.RETRY_DELAYS_MS.slice(0,3)){await clock.advance(delay);await settle();}
  assert.equal(attempts.length,4,'each retry waits longer');
  const before=clock.now();api.schedule('y');await clock.advance(SaveLane.DELAY_MS);await settle();
  assert.equal(attempts.length,5);assert.equal(attempts.at(-1)![1],'y');assert.ok(attempts.at(-1)![0]-before<=SaveLane.DELAY_MS,'a newer value is tried without the retry pause');
  api.cancel();await clock.advance(120000);await settle();assert.equal(attempts.length,5,'a cancelled lane stops retrying');
}
{ // A write running when the lane is cancelled is not retried, and its
  // failure stays with the caller that asked for it: the lane records,
  // reports and retries nothing.
  const running=deferred<void>(),writes:string[]=[],{api,states}=lane<string>(value=>{writes.push(value);return running.promise;});
  api.schedule('deleted entry');
  const flushed=api.flush().then(()=>'settled',(error:unknown)=>error);
  await settle();
  api.cancel();
  running.reject(new Error('late failure'));
  const outcome=await flushed;
  assert.ok(outcome instanceof Error&&outcome.message==='late failure','the caller of the cancelled write still learns that it failed');
  await clock.advance(120000);await settle();
  assert.deepEqual(writes,['deleted entry'],'and it is not retried');
  assert.equal(api.failure(),null,'a dropped value leaves no failure');
  assert.ok(!states.some(state=>state.startsWith('error')),'no error is shown for a dropped value');
  assert.equal(await api.settled(),true);
}
{ // A value cancelled after its write failed leaves no failure behind (F36
  // a43281f: Save Today dropped a refused reflection write, and Review could
  // not be left).
  let fail=true;
  const writes:string[]=[],{api}=lane<string>(async value=>{writes.push(value);if(fail)throw new Error('the session could not be saved');});
  api.schedule('session');
  await assert.rejects(api.flush(),/session could not be saved/);
  assert.equal(api.pending(),true,'it waits to retry');
  api.cancel();
  assert.equal(api.failure(),null,'cancelling forgets the dropped value\'s failure');
  assert.equal(await api.flush().then(()=>'settled',(error:unknown)=>error),'settled','a later flush does not fail on the dropped value');
  assert.equal(await api.settled(),true,'and the lane settles');
  await clock.advance(120000);await settle();
  assert.deepEqual(writes,['session'],'the dropped value is not retried');
  fail=false;api.schedule('next');await api.flush();
  assert.deepEqual(writes,['session','next'],'the lane carries on');
  fail=true;api.schedule('later');
  await assert.rejects(api.flush(),/session could not be saved/,'a later failure is still reported');
  api.cancel();
}
{ // Editors that group keystrokes publish before any lane writes.
  const order:string[]=[],{api}=lane<string>(async value=>{order.push(`write:${value}`);});
  SaveLane.onBeforeFlush(()=>{order.push('publish');api.schedule('published');});
  api.schedule('typed');await api.flush();
  assert.deepEqual(order,['publish','write:published'],'the published value is written');
}
console.log(JSON.stringify({status:'PASS',suite:'save-lane',leadingEdgeThrottle:true,boundedStaleness:true,retryRetainsValue:true,newerValueWins:true,supersededFailureKeepsTiming:true,backoffAndCancel:true,cancelStopsRunningRetry:true,cancelForgetsDroppedFailure:true,editorsPublishFirst:true}));
