import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readScript} from '../../../build/source-script.mts';
import type {RepositoryBackgroundModule} from '../../../source/core/repository-background.ts';
import type {IntegrityState} from '../../../types/integrity-continuation.ts';
import type {BackgroundScope,IntegrityResult,IntegrityTarget,RetentionCandidate} from '../../../types/repository-background.ts';
import {createFakeClock} from '../fake-clock.mts';
import {registeredExports,registeredModule} from '../registered-exports.mts';
import {required} from '../repository-note-ports.mts';

// The shared background coordinator and its maintenance and integrity
// schedulers, loaded as production registers them and driven on fake clocks.
for(const file of ['source/core/internal.ts','source/core/operation-lifecycle.ts','source/core/repository-background.ts'])vm.runInThisContext(readScript(file),{filename:file});
type Background=RepositoryBackgroundModule;
const freeze=Object.freeze;
const module=registeredModule<Background>(globalThis,'repository-background',{format:'study-director.repository-background-module',contractVersion:1},freeze({lifecycle:registeredExports(globalThis,'operation-lifecycle')}));
type Timers=Readonly<{now():number;setTimeout(callback:()=>void,delay:number):number;clearTimeout(id:number):void}>;
type Stored=Readonly<{requestedAt:string;nextEligibleAt?:string;reason:string}>;
const quiet=()=>{};
const settle=async(turns:number)=>{for(let n=0;n<turns;n++)await Promise.resolve();};

function clock(start=Date.parse('2026-09-26T00:00:00.000Z')){
  let now=start,next=0;const timers=new Map<number,{callback:()=>void;at:number}>();
  async function advance(ms:number){now+=ms;for(;;){const due=[...timers.entries()].filter(([,row])=>row.at<=now).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;timers.delete(due[0]);due[1].callback();await Promise.resolve();await Promise.resolve();}}
  return freeze({now:()=>now,setTimeout:(callback:()=>void,delay:number)=>{const id=++next;timers.set(id,{callback,at:now+Math.max(0,Number(delay)||0)});return id;},clearTimeout:(id:number)=>{timers.delete(id);},advance,pending:()=>[...timers.values()].map(row=>row.at-now).sort((a,b)=>a-b)});
}
function coordinator(fake:Timers,target='device-folder'){
  return module.createCoordinator(freeze({target,environment:freeze({AbortController:globalThis.AbortController,clearTimeout:fake.clearTimeout,now:fake.now,setTimeout:fake.setTimeout})}));
}
type Coordinator=ReturnType<typeof coordinator>;
// A maintenance intent over a test-held durable row; `mark` merges like the hosts do.
function intentOver(bg:Coordinator,scope:string,cell:{stored:Stored|null},mark?:(value:Readonly<{reason:string;nextEligibleAt:string}>)=>Promise<boolean>){
  return bg.maintenanceIntent(freeze({scope:()=>scope,capture:quiet,read:async()=>cell.stored,mark:mark??(async value=>{cell.stored=freeze({...cell.stored,requestedAt:cell.stored?.requestedAt||new Date(bg.now()).toISOString(),...value});return true;}),clear:async()=>{cell.stored=null;return true;},selectRetention:()=>freeze({remove:freeze([])})}));
}
const BUDGET=freeze({budgetMs:1000,budgetCode:'TEST_BUDGET',budgetMessage:'budget',preemptCode:'TEST_PREEMPT',preemptMessage:'preempt'});
const INTEGRITY_BUDGET=freeze({budgetMs:20000,budgetCode:'TEST_INTEGRITY_BUDGET',budgetMessage:'budget',preemptCode:'TEST_INTEGRITY_PREEMPTED',preemptMessage:'preempted'});

{
 const fake=clock(),bg=coordinator(fake),scope=required(await bg.beginBackground('maintenance',{budgetCode:'DELETION_BUDGET'}));
 await fake.advance(45000);assert.equal(scope.signal.aborted,false,'responsive read-only discovery has no destructive deadline');
 assert.equal(scope.workBudget.start(1000),true);await fake.advance(600);assert.equal(scope.workBudget.start(1000),false,'a repeated phase notification cannot extend an allowance');
 await fake.advance(401);assert.equal(scope.signal.aborted,false,'elapsed preparation must not kill the first protected unit');scope.workBudget.check();scope.workBudget.advance();assert.throws(()=>scope.workBudget.check(),{code:'DELETION_BUDGET',name:'AbortError'});scope.release();scope.release();assert.equal(fake.pending().length,0);assert.equal(scope.workBudget.start(1000),false);
 const transfer=required(await bg.beginBackground('convergence'));assert.throws(()=>transfer.workBudget.start(1000),/progress watchdogs/u);transfer.release();
  assert.deepEqual(Object.keys(module.priority),['integrity','maintenance','convergence']);
  await assert.rejects(bg.beginBackground('automatic'),/job is invalid/u);
  assert.throws(()=>bg.schedule('automatic',1000,quiet),/scheduled job is invalid/u);
  assert.throws(()=>bg.registerJob('automatic',{isAvailable:()=>true,capture:quiet,execute:async()=>({status:'completed'})}),/job is invalid/u);
}

{
  const fake=clock(),bg=coordinator(fake),cancelled=new AbortController();cancelled.abort();assert.equal(await bg.beginBackground('integrity',{externalSignal:cancelled.signal}),null);
  const foreground=required(bg.beginForeground({externalSignal:cancelled.signal}));await assert.rejects(foreground.settled,{name:'AbortError'});foreground.release();assert.equal(fake.pending().length,0);
  bg.schedule('maintenance',1000,quiet);const state=bg.jobStatus('maintenance',false,{status:'pending',reason:'gc-grace'});assert.equal(state.state,'scheduled');assert.equal(state.lastOutcome,'deferred');assert.equal(Date.parse(state.nextEligibleAt),fake.now()+1000);assert.equal(bg.status().nextEligibleAt,state.nextEligibleAt);
  const hold=bg.suspend();assert.equal(bg.jobStatus('maintenance').state,'paused');assert.equal(bg.jobStatus('maintenance').scheduled,false);await hold.settled;bg.resume(hold);bg.clearAllScheduled();
  const pending=bg.maintenanceDetails({phase:'pending',reason:'delete-failure',cleanup:{gcPending:true,gcFailures:1}});assert.equal(bg.outcome(pending),'failed');assert.equal(pending['gcFailures'],1);
  const integrity=bg.integrityDetails({status:'completed',complete:false,checked:2,total:4});assert.equal(bg.outcome(integrity),'yielded');assert.equal(integrity.checked,2);
  assert.equal(bg.integrityDetails({status:'unavailable',reason:'private transport path'}).reason,'repository-unavailable');
  const mixed=bg.integrityDetails({status:'yielded',complete:false,checked:0,attempted:1,corruption:true});assert.equal(mixed.attempted,1);assert.equal(mixed.checked,0);assert.equal(bg.outcome(mixed),'yielded');assert.equal(mixed.reason,'integrity-corrupt');
}

{
  assert.equal(module.integrityDetails({status:'unavailable',complete:true}).complete,false,'unavailable verification cannot report completion');assert.equal(module.maintenanceDetails({phase:'yielded',reason:'bounded-continuation'})['pending'],true,'a yielded attempt retains pending work');
  assert.equal(module.maintenancePlan(freeze({gcPending:true,checkpointDeferred:1})).reason,'bounded-continuation');
  const fallbackContention=module.maintenancePlan(freeze({gcPending:true,maintenanceBlocked:true}));assert.equal(fallbackContention.reason,'publication-contention');assert.equal(fallbackContention.retryMs,module.maintenance.contentionMs);const hintedContention=module.maintenancePlan(freeze({gcPending:true,maintenanceBlocked:true,contentionRetryMs:1234567}));assert.equal(hintedContention.retryMs,1234567,'coordination-aware maintenance must honor the actual marker-expiry retry hint');
  assert.equal(module.maintenancePlan(freeze({gcPending:true,gcFailures:1})).reason,'delete-failure');
  assert.equal(module.maintenancePlan(freeze({gcPending:true,gcSkipped:true})).reason,'blocked-uncertain');
  assert.equal(module.maintenancePlan(freeze({gcPending:true,gcDeferred:1})).reason,'gc-grace');
  assert.equal(module.maintenanceDefersAcrossObservation(freeze({requestedAt:'',nextEligibleAt:'',reason:'publication-contention',repositoryScope:'',requestId:''})),true,'publication-contention backoff must survive routine repository observations');
}

{
  const fake=clock(),bg=coordinator(fake);let fired=0;
  bg.schedule('maintenance',1000,()=>{fired+=1;});
  const foreground=required(bg.beginForeground());assert.ok(foreground);await fake.advance(2000);assert.equal(fired,0,'foreground ownership must disarm scheduled background work');
  foreground.release();await fake.advance(0);assert.equal(fired,1,'deferred background work must resume after foreground release');
}

{
  const fake=clock(),bg=coordinator(fake),hold=bg.suspend('qa-hold');
  assert.equal(bg.beginForeground({respectBackgroundSuspension:true}),null,'automatic foreground handoff must not enter while provider background is suspended');
  const manual=required(bg.beginForeground());assert.ok(manual,'explicit foreground work still overrides a background suspension');assert.equal(manual.signal.aborted,false);manual.release();bg.resume(hold);

  const automatic=required(bg.beginForeground({respectBackgroundSuspension:true}));assert.ok(automatic);
  const paused=bg.suspend('qa-update');assert.equal(automatic.signal.aborted,true,'a suspension that arrives after automatic foreground admission must pre-empt it');
  let settled=false;void paused.settled.then(()=>{settled=true;});await settle(50);assert.equal(settled,false,'suspension settlement waits for the automatic foreground handoff to release');
  automatic.release();await paused.settled;assert.equal(settled,true);bg.resume(paused);assert.equal(fake.pending().length,0);
}

{
  const fake=clock(),bg=coordinator(fake),automatic=required(bg.beginForeground({respectBackgroundSuspension:true}));
  assert.ok(automatic,'automatic sync enters without an external hold');
  const internal=bg.suspend('sync',{preserveForegroundController:automatic.controller});
  assert.equal(automatic.signal.aborted,false,'managed recovery must not cancel the automatic sync that initiated its own suspension');await internal.settled;
  assert.equal(bg.status().held,true,'managed recovery still suspends other background work');
  assert.equal(await bg.beginBackground('convergence'),null,'no second automatic operation may enter during managed recovery');
  const external=bg.suspend('pwa-update');
  assert.equal(automatic.signal.aborted,true,'a separate PWA suspension must still cancel the retained automatic sync');
  let finished=false;void external.settled.then(()=>{finished=true;});await settle(50);
  assert.equal(finished,false,'external suspension waits until the cancelled automatic sync actually releases');
  automatic.release();await external.settled;assert.equal(finished,true);
  bg.resume(internal);bg.resume(external);
  const later=required(bg.beginForeground({respectBackgroundSuspension:true}));assert.ok(later,'automatic sync can resume after all holds release');later.release();
  assert.deepEqual(fake.pending(),[]);
}

{
  const fake=clock(),bg=coordinator(fake);let fired=0;const convergence=required(await bg.beginBackground('convergence'));assert.ok(convergence);
  bg.schedule('maintenance',1000,()=>{fired+=1;});await fake.advance(1500);assert.equal(fired,0,'lower-priority scheduled work must not fire while a higher-priority background job owns the target');
  convergence.release();await fake.advance(0);assert.equal(fired,1,'deferred scheduled work must re-arm when the higher-priority owner releases');
}

{
  // A check that has just started keeps the slot for a short while against
  // automatic work (bug 9: every session upload stopped it); after that,
  // higher-priority automatic work stops it as before.
  const fake=clock(),bg=coordinator(fake);const low=required(await bg.beginBackground('integrity'));assert.ok(low);
  for(const job of ['maintenance','convergence']){
    assert.equal(await bg.beginBackground(job),null,job+' waits while a check has just started');
    assert.equal(low.signal.aborted,false,'the fresh check keeps running');
  }
  await fake.advance(module.integrity.protectedMs);
  const higherPromise=bg.beginBackground('maintenance');await Promise.resolve();assert.equal(low.signal.aborted,true,'higher-priority maintenance must pre-empt integrity after its protected time');low.release();const higher=required(await higherPromise);assert.ok(higher);higher.release();
}
{
  // Automatic work a person's action made pressing (an urgent change, a flush)
  // stops even a fresh check at once.
  const fake=clock(),bg=coordinator(fake),low=required(await bg.beginBackground('integrity'));const pressing=bg.beginBackground('convergence',{pressing:true});await Promise.resolve();
  assert.equal(low.signal.aborted,true,'a pressing upload does not wait for a fresh check');low.release();const scope=required(await pressing);assert.ok(scope);scope.release();
}
{
  // Anything a person starts, and any suspension, stops even a fresh check.
  const fake=clock(),bg=coordinator(fake);let low=required(await bg.beginBackground('integrity'));const foreground=required(bg.beginForeground());
  assert.equal(low.signal.aborted,true,'foreground work stops a fresh check at once');low.release();await foreground.settled;foreground.release();
  low=required(await bg.beginBackground('integrity'));const suspension=bg.suspend('pwa-update');assert.equal(low.signal.aborted,true,'a suspension stops a fresh check at once');low.release();await suspension.settled;
}
{
  // Only verification has a protected time: fresh cleanup still yields to sync at once.
  const fake=clock(),bg=coordinator(fake),cleanup=required(await bg.beginBackground('maintenance'));const syncing=bg.beginBackground('convergence');await Promise.resolve();
  assert.equal(cleanup.signal.aborted,true,'sync stops a fresh cleanup at once');cleanup.release();(await syncing)?.release();
}
{
  // A clock that moves backwards never protects a check for longer.
  let now=Date.parse('2026-09-26T00:00:00.000Z');const fake=freeze({...clock(),now:()=>now}),bg=coordinator(fake),low=required(await bg.beginBackground('integrity'));
  now-=60*60*1000;const higherPromise=bg.beginBackground('convergence');await Promise.resolve();assert.equal(low.signal.aborted,true,'a negative age is not protected');low.release();(await higherPromise)?.release();
}

// Different contenders can await the same retiring executor. Admission must
// recheck all current owners, and an aborted executor remains active until release.
for(const pair of [['maintenance','convergence']] as const){
 for(const order of [[...pair],[...pair].reverse()]){
  const fake=clock(),bg=coordinator(fake),original=required(await bg.beginBackground('integrity'));await fake.advance(module.integrity.protectedMs);
  const requests=order.map(job=>bg.beginBackground(job));assert.equal(original.signal.aborted,true);original.release();
  const acquired=await Promise.all(requests),winner=required(acquired.find(Boolean)),highest=pair[1];
  assert.equal(acquired.filter(Boolean).length,1,'only one contender may acquire after a shared wait');
  assert.equal(bg.status().active.length,1,'a live executor must not overlap another background job');
  assert.equal(winner.signal.aborted,winner.job!==highest,'higher-priority contention must preempt the newly admitted lower executor');
  winner.release();const retry=required(await bg.beginBackground(highest));assert.ok(retry,'the existing retry path must acquire after actual release');retry.release();
  assert.deepEqual(bg.status().active,[]);assert.deepEqual(fake.pending(),[]);
 }
}
{
 const fake=clock(),bg=coordinator(fake),original=required(await bg.beginBackground('integrity'));await fake.advance(module.integrity.protectedMs);
 const contenders=[bg.beginBackground('maintenance'),bg.beginBackground('convergence')],foreground=required(bg.beginForeground());
 original.release();assert.deepEqual(await Promise.all(contenders),[null,null],'foreground arrival must prevent pending contenders from acquiring');
 await foreground.settled;foreground.release();assert.deepEqual(fake.pending(),[]);
}

{
  const fake=clock(),bg=coordinator(fake);const running=required(await bg.beginBackground('maintenance'));assert.ok(running);const foreground=required(bg.beginForeground());assert.ok(foreground);assert.equal(running.signal.aborted,true,'foreground work must abort active background work');running.release();await foreground.settled;foreground.release();assert.deepEqual(bg.status().active,[]);
}

{
  const fake=clock(),bg=coordinator(fake);const running=required(await bg.beginBackground('convergence'));assert.ok(running);let settled=false;
  const suspension=bg.suspend('managed-recovery');void suspension.settled.then(()=>{settled=true;});await settle(50);assert.equal(running.signal.aborted,true,'suspension must abort active background work');assert.equal(settled,false,'suspension settlement must wait until aborted background work actually releases');
  running.release();await suspension.settled;assert.equal(settled,true);assert.equal(bg.resume(suspension),true);assert.equal(bg.status().suspended,false);
}

{
  const fake=clock(),bg=coordinator(fake),low=required(await bg.beginBackground('maintenance')),foreground=required(bg.beginForeground());
  const failed=assert.rejects(foreground.settled,{code:'REPOSITORY_BACKGROUND_UNSETTLED'});await fake.advance(10000);await failed;
  assert.deepEqual([...bg.status().active],['maintenance'],'timeout must not pretend the old executor released');foreground.release();
  const higher=bg.beginBackground('convergence');await fake.advance(10000);assert.equal(await higher,null,'higher-priority work must not overlap an unsettled lower job');
  low.release();const retry=required(bg.beginForeground());await retry.settled;retry.release();assert.deepEqual(fake.pending(),[],'settlement deadlines must be retired after recovery');
}
{
  const fake=clock(),bg=coordinator(fake),low=required(await bg.beginBackground('integrity')),foreground=required(bg.beginForeground());
  const failed=assert.rejects(foreground.settled,{name:'AbortError'});foreground.controller.abort(Object.assign(new Error('cancelled'),{name:'AbortError'}));await failed;
  assert.deepEqual(fake.pending(),[]);assert.deepEqual([...bg.status().active],['integrity']);foreground.release();low.release();
}

{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:null};let markCalls=0;
  const intent=bg.maintenanceIntent(freeze({scope:()=>'actual-repository',capture:quiet,read:async()=>cell.stored,mark:async(value:Readonly<{reason:string;nextEligibleAt:string}>)=>{markCalls+=1;cell.stored=freeze({requestedAt:new Date(fake.now()).toISOString(),...value});return true;},clear:async()=>{cell.stored=null;return true;},selectRetention:(rows:readonly RetentionCandidate[])=>freeze({remove:freeze(rows.slice(0,rows.length>1?1:0))})}));
  const decision=await intent.observe(freeze({uncommitted:freeze([{id:'cp_x'}]),rows:freeze([])}));assert.equal(decision.needed,true);assert.equal(markCalls,1);assert.equal(cell.stored?.reason,'repository-state');assert.equal(decision.schedule,true);
  cell.stored=freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()+module.maintenance.blockedMs).toISOString(),reason:'blocked-uncertain'});const preserved=await intent.observe(freeze({uncommitted:freeze([{id:'cp_y'}]),rows:freeze([])}));assert.equal(markCalls,1,'a deferred blocked state must not be pulled forward by repeated observation');assert.equal(preserved.pending?.reason,'blocked-uncertain');
}

{
  const fake=clock(),bg=coordinator(fake);const intent=bg.maintenanceIntent(freeze({scope:()=>'actual-repository',capture:quiet,read:async()=>null,mark:async()=>false,clear:async()=>true,selectRetention:()=>freeze({remove:freeze([])})}));
  const decision=await intent.observe(freeze({uncommitted:freeze([{id:'cp_z'}]),rows:freeze([])}));assert.equal(decision.writeFailed,true);assert.equal(decision.reason,'intent-write-failed');assert.equal(decision.delay,module.maintenance.errorMs,'failed durable intent creation must back off and retry intent creation, not pretend maintenance is runnable');
}


{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};let seenTrigger='';
  const intent=intentOver(bg,'actual-repository',cell);
  const scheduler=bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async({trigger}:{trigger:string})=>{seenTrigger=trigger;return freeze({gcPending:false});},report:quiet}));
  bg.clearScheduled('maintenance'); // Isolate explicit-request coalescing from initial durable discovery.
  scheduler.schedule(1000,'first-trigger','earliest');scheduler.schedule(5000,'later-trigger','earliest');await fake.advance(1000);while(scheduler.status().running)await Promise.resolve();assert.equal(seenTrigger,'first-trigger','an earlier retained maintenance timer must keep the trigger that actually scheduled it');
}

{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};let cleanup:Readonly<Record<string,number|boolean>>=freeze({gcPending:true,checkpointDeferred:1});const reports:{phase:string}[]=[];
  const intent=intentOver(bg,'actual-repository',cell);
  const scheduler=module.createMaintenanceScheduler(freeze({...BUDGET,budgetMs:20000,coordinator:bg,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>cleanup,report:(event:{phase:string})=>{reports.push(event);}}));
  const first=await scheduler.run('unit');assert.equal(first.reason,'bounded-continuation');assert.equal(cell.stored?.reason,'bounded-continuation');assert.equal(fake.pending()[0],module.maintenance.continuationMs,'bounded work must continue promptly');
  cleanup=freeze({gcPending:true,gcDeferred:1});await fake.advance(module.maintenance.continuationMs);while(scheduler.status().running)await Promise.resolve();assert.equal(cell.stored?.reason,'gc-grace');assert.equal(fake.pending()[0],module.maintenance.graceMs,'grace-only maintenance must sleep rather than hot-loop');
  cleanup=freeze({gcPending:false,gcRemoved:1});await fake.advance(module.maintenance.graceMs);while(scheduler.status().running)await Promise.resolve();assert.equal(cell.stored,null,'completed maintenance must retire its durable marker');assert.ok(reports.some(event=>event.phase==='settled'),'scheduler must expose post-settlement state for UI/status refresh');
}

{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};let executed=0;
  const intent=intentOver(bg,'actual-repository',cell);
  const scheduler=module.createMaintenanceScheduler(freeze({...BUDGET,coordinator:bg,intent,capture:quiet,isAvailable:()=> 'awaiting-connection',isBusy:()=>false,execute:async()=>{executed+=1;return freeze({gcPending:false});},report:quiet}));
  const result=await scheduler.run('unit');assert.equal(result.reason,'awaiting-connection');assert.equal(executed,0);assert.equal(fake.pending().length,0,'event-driven unavailability must not become background polling');assert.ok(cell.stored,'pending maintenance must remain durable while its target is unavailable');
}

{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:null};
  const intent=intentOver(bg,'actual-repository',cell);
  const scheduler=bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>freeze({gcPending:false}),report:quiet}));
  const pending=await scheduler.adopt(freeze({gcPending:true,gcDeferred:2}),{trigger:'external-cleanup',pending:await intent.read()});assert.equal(pending.reason,'gc-grace');assert.equal(cell.stored?.reason,'gc-grace');assert.equal(fake.pending()[0],module.maintenance.graceMs,'adopted grace-only cleanup must use the shared deferred cadence');
  const complete=await scheduler.adopt(freeze({gcPending:false,gcRemoved:2}),{trigger:'external-cleanup',pending:await intent.read()});assert.equal(complete.pending,false);assert.equal(cell.stored,null);assert.equal(fake.pending().length,0,'adopted complete cleanup must retire both durable intent and scheduled maintenance');
}

const freshTarget=():IntegrityTarget=>freeze({completedAt:'',cycleStartedAt:'',cursor:'',quarantinedObjectIds:freeze([])});
{
  const fake=clock(),bg=coordinator(fake),target=freshTarget();let executed=0;
  const scheduler=bg.createIntegrityScheduler(freeze({...BUDGET,capture:quiet,execute:async():Promise<IntegrityResult>=>{executed+=1;return freeze({status:'completed',complete:true});},isAvailable:()=> 'authorized-opportunity',isUnsafe:()=>false,readTarget:async()=>target,writeResult:async()=>{},yieldTask:async()=>{}}));
  const result=await scheduler.run();assert.equal(result.reason,'authorized-opportunity');assert.equal(executed,0);assert.equal(fake.pending().length,0,'opportunity-driven integrity must not poll after authorization becomes unavailable');
}

{
  const fake=clock(),bg=coordinator(fake);let target=freshTarget(),writes=0,executes=0;
  const scheduler=bg.createIntegrityScheduler(freeze({...INTEGRITY_BUDGET,capture:quiet,execute:async({signal}:{signal:AbortSignal}):Promise<IntegrityResult>=>{assert.ok(signal);executes+=1;return freeze({status:'completed',complete:true,cursor:'',checked:1,checkedBytes:1,total:1});},isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>target,writeResult:async(result:IntegrityResult)=>{writes+=1;target=freeze({...target,completedAt:new Date(fake.now()).toISOString(),cursor:String(result.cursor||'')});},yieldTask:async()=>{}}));
  const result=await scheduler.run();assert.equal(result.status,'completed');assert.equal(executes,1);assert.equal(writes,1);assert.equal(fake.pending()[0],module.integrity.intervalMs,'completed integrity work must schedule its real recurrence interval');
}

// An executor that runs until its background scope is aborted.
const untilAborted=(seen:(signal:AbortSignal)=>void)=>({signal}:{signal:AbortSignal})=>new Promise<IntegrityResult>((_resolve,reject)=>{seen(signal);if(signal.aborted){reject(signal.reason);return;}signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});
{
  const fake=clock(),bg=coordinator(fake),target=freshTarget(),seen:{signal:AbortSignal|null}={signal:null};
  const scheduler=bg.createIntegrityScheduler(freeze({...INTEGRITY_BUDGET,capture:quiet,execute:untilAborted(signal=>{seen.signal=signal;}),isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>target,writeResult:async()=>{},yieldTask:async()=>{}}));
  const task=scheduler.run();for(let i=0;i<8&&!seen.signal;i+=1)await Promise.resolve();assert.ok(seen.signal,'shared integrity scheduler must acquire a cancellable background scope before execution');const foreground=required(bg.beginForeground());assert.ok(foreground);
  assert.equal(seen.signal.aborted,true,'foreground work cancels running verification through the signal the executor was given');const result=await task;assert.equal(result.status,'skipped');assert.equal(result.reason,'preempted');await foreground.settled;foreground.release();
}
{
  // A check stopped by other work starts again about a second after that work
  // finishes, not ten minutes later: the next try gets the whole gap before
  // the next session upload (bug 9).
  const fake=clock(),bg=coordinator(fake),target=freshTarget();let seenSignal:AbortSignal|null=null;
  const scheduler=bg.createIntegrityScheduler(freeze({...INTEGRITY_BUDGET,capture:quiet,execute:untilAborted(signal=>{seenSignal=signal;}),isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>target,writeResult:async()=>{},yieldTask:async()=>{}}));
  const task=scheduler.run();for(let i=0;i<8&&!seenSignal;i+=1)await Promise.resolve();assert.ok(seenSignal);
  await fake.advance(module.integrity.protectedMs);
  const sync=bg.beginBackground('convergence');const result=await task;assert.equal(result.reason,'preempted');const scope=required(await sync);assert.ok(scope,'automatic sync takes the slot once the protected time is over');
  assert.ok(fake.pending().includes(module.integrity.retryMs),'a fallback retry is kept');
  scope.release();for(let i=0;i<8;i+=1)await Promise.resolve();
  assert.ok(fake.pending().some(delay=>delay<=1000),'the check is due again a moment after the slot frees');
}

{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};const reports:{phase:string}[]=[];
  const intent=intentOver(bg,'actual-repository',cell);
  const scheduler=bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>{throw Object.assign(new Error('foreground publication arrived'),{name:'AbortError',code:'TEST_PREEMPT'});},report:(event:{phase:string})=>{reports.push(event);}}));
  const result=await scheduler.run('remote-publication');assert.equal(result.reason,'preempted','A remote foreground publication signalled as AbortError must be classified as a maintenance yield even when the local coordinator signal was not directly aborted.');assert.equal(cell.stored?.reason,'preempted');assert.equal(fake.pending()[0],module.maintenance.busyMs,'Yielded maintenance must be rescheduled promptly rather than weakened or abandoned.');assert.ok(reports.some(event=>event.phase==='yielded'));
}

// A fresh recheck is not postponed by an older scan finishing. Cover both
// the executor and its durable state write, including a failed state write.
for(const stage of ['execute','write','failed-write']){
  const fake=clock(),bg=coordinator(fake);let entered=false,release:()=>void=quiet,executes=0,writes=0;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const scheduler=bg.createIntegrityScheduler(freeze({
    ...INTEGRITY_BUDGET,capture:quiet,
    isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>({completedAt:'',cycleStartedAt:'',cursor:''}),yieldTask:async()=>{},
    execute:async():Promise<IntegrityResult>=>{executes++;if(stage==='execute'&&executes===1){entered=true;await gate;}return {status:'completed',complete:true};},
    writeResult:async()=>{writes++;if(stage!=='execute'&&writes===1){entered=true;await gate;if(stage==='failed-write')throw new Error('simulated state write failure');}}
  }));
  const running=scheduler.run('old-scan');for(let n=0;n<100&&!entered;n++)await Promise.resolve();
  assert.equal(entered,true,stage+' reached its paused stage');
  scheduler.schedule(1000,'manual-recheck');
  release();const result=await running;
  assert.equal(result.status,stage==='failed-write'?'unavailable':'completed');
  assert.equal(fake.pending()[0],1000,'a new recheck must beat older '+stage+' recurrence or retry');
  await fake.advance(1000);for(let n=0;n<100;n++)await Promise.resolve();
  assert.equal(executes,2,'the newer request must execute after '+stage);
  assert.equal(writes,2,'each attempt must reach durable state write after '+stage);
}

assert.equal(module.integrityResultDelay({status:'yielded',reason:'budget'}),module.integrity.continueMs);
assert.equal(module.integrityResultDelay({status:'yielded',corruption:true,reason:'corrupt',complete:false}),module.integrity.continueMs);
assert.equal(module.integrityResultDelay({status:'failed',corruption:true,recheckComplete:true,complete:true}),module.integrity.failureRetryMs);
assert.equal(module.integrityResultDelay({status:'unavailable',reason:'timeout'}),module.integrity.retryMs);
assert.equal(module.integrityTargetDue({completedAt:new Date().toISOString(),cursor:'verified-prefix'}),true,'partial cycle must remain actionable after a recent prior completion');
for(const phase of ['read','write']){
  const fake=clock(),bg=coordinator(fake);let failing=true,executed=0;
  const scheduler=bg.createIntegrityScheduler(freeze({...BUDGET,budgetMs:120000,preemptMessage:'preempted',capture:quiet,execute:async():Promise<IntegrityResult>=>{executed++;return {status:'completed',complete:true};},isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>{if(phase==='read'&&failing)throw new Error('read unavailable');return {};},writeResult:async()=>{if(phase==='write'&&failing)throw new Error('commit unavailable');},yieldTask:async()=>{}}));
  assert.equal((await scheduler.run()).status,'unavailable');assert.equal(fake.pending()[0],module.integrity.stateRetryMs,'failed state persistence must retain a short retry instead of a completion interval');failing=false;assert.equal((await scheduler.run()).status,'completed');assert.equal(fake.pending()[0],module.integrity.intervalMs);assert.ok(executed>0);
}
// Eligibility loss cancels active work without claiming its native operations
// settled. Reconnection refreshes the same lifecycle, never a second executor.
{
 const timers=createFakeClock(),bg=coordinator(timers);let available:boolean|string=true,scope:BackgroundScope|null=null,resolveNative:()=>void=quiet,attempts=0;
 const native=new Promise<void>(resolve=>{resolveNative=resolve;});
 const live=()=>required(scope);
 const job=bg.registerJob('maintenance',{isAvailable:()=>available,capture:quiet,retryMs:1000,execute:async()=>{
  attempts++;const granted=required(await bg.beginBackground('maintenance'));scope=granted;try{if(attempts===1)await native;return {status:granted.signal.aborted?'yielded':'completed'};}finally{granted.release();}
 }});
 await timers.advance(1000);await timers.drainMicrotasks(80);assert.equal(attempts,1);available='awaiting-control';bg.wake('ownership');assert.equal(live().signal.aborted,true);assert.equal(job.status().busy,true);assert.equal(bg.status().active.length,1);
 available=true;bg.wake('ownership');assert.equal(timers.pending(),0);assert.equal(attempts,1);resolveNative();await job.settled();assert.equal(bg.status().active.length,0);assert.equal(job.status().pending,true);
 await timers.advance(1000);await timers.drainMicrotasks(80);assert.equal(attempts,2);assert.equal(job.status().pending,false);assert.equal(timers.pending(),0);
}
// Discovery is a state predicate: known idle jobs stay idle, while unknown
// settings and dirty repositories are rediscovered after eligibility changes.
for(const blocked of [false,true]){
 const fake=createFakeClock(),bg=coordinator(fake);let dirty=false,available:boolean|string=blocked?'awaiting-control':true,attempts=0;
 const job=bg.registerJob('convergence',{initialDelayMs:null,discover:()=>dirty,isAvailable:()=>available,capture:quiet,retryMs:1000,execute:async()=>{attempts++;dirty=false;return {status:'completed'};}});
 bg.wake('startup');assert.equal(job.status().pending,false);assert.equal(fake.pending(),0);
 dirty=true;bg.wake('permission');assert.equal(job.status().pending,true);
 if(blocked){assert.equal(fake.pending(),0);available=true;bg.wake('control');}
 await fake.advance(1000);await fake.drainMicrotasks(80);assert.equal(attempts,1);assert.equal(job.status().pending,false);
 bg.wake('unchanged');await fake.advance(1000);assert.equal(attempts,1);
 // Explicit pending intent must wake even when discovery already reports clean.
 job.schedule(1000,'retained');bg.wake('reconnect');await fake.advance(1000);await fake.drainMicrotasks(80);assert.equal(attempts,2);
}
{
 const fake=createFakeClock(),bg=coordinator(fake);let dirty=false,attempts=0;
 const job=bg.registerJob('convergence',{initialDelayMs:null,discover:()=>dirty,isAvailable:()=>true,capture:quiet,retryMs:1000,execute:async()=>{attempts++;dirty=false;return {status:'completed'};}});
 bg.wake('startup');assert.equal(job.status().pending,false);
 const foreground=required(bg.beginForeground());await foreground.settled;dirty=true;
 await fake.advance(2000);assert.equal(attempts,0);assert.equal(fake.pending(),0);
 foreground.release();await fake.advance(1000);await fake.drainMicrotasks(80);
 assert.equal(attempts,1,'foreground release rediscovers newly owed work even without an existing timer');
 assert.equal(job.status().pending,false);assert.equal(fake.pending(),0);
}
{
 const fake=createFakeClock(),bg=coordinator(fake);let errors=0,attempts=0;
 bg.registerJob('convergence',{initialDelayMs:null,discover:()=>{throw new Error('state unavailable');},isAvailable:()=>true,capture:()=>{errors++;},execute:async()=>{attempts++;return {status:'completed'};}});
 bg.wake('startup');await fake.advance(1000);await fake.drainMicrotasks(80);assert.equal(errors,1);assert.equal(attempts,1,'uncertain discovery retains an execution opportunity');
}
// The elapsed allowance is enforced at an executor's durable checkpoint,
// never halfway through useful slow IO. Foreground cancellation remains immediate.
for(const elapsed of [19999,20000,20001,180000]){
 const fake=clock(),bg=coordinator(fake);let persisted=0;
 const scheduler=bg.createIntegrityScheduler(freeze({...BUDGET,budgetMs:20000,capture:quiet,isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>({}),writeResult:async()=>{},yieldTask:async()=>{},execute:async({signal,checkpoint}:{signal:AbortSignal;checkpoint:(progress?:IntegrityTarget|null)=>void}):Promise<IntegrityResult>=>{
  await fake.advance(elapsed);assert.equal(signal.aborted,false,'elapsed time alone cannot discard a productive segment');persisted=1;checkpoint();return {status:'completed',complete:true};
 }}));
 const observed=await scheduler.run();assert.equal(persisted,1);assert.equal(observed.reason,elapsed>=20000?'budget':undefined);assert.equal(observed.status,elapsed>=20000?'skipped':'completed');assert.equal(bg.status().active.length,0);
}
{
 const fake=clock(),bg=coordinator(fake);let savedOffset=0;
 // A complete continuation state; progress is judged by its stored and plain offsets.
 const part=(name:string,offset:number)=>freeze({name,offset,hash:null,frame:0});
 const partial:IntegrityState=freeze({version:1,objectId:'object',storedChecksum:'',storedBytes:4096,phase:'stored',sourceVersion:'',stored:part('stored',1024),plain:part('plain',0)});
 const prior=freeze({scanId:'same',partial});
 const scheduler=bg.createIntegrityScheduler(freeze({...BUDGET,budgetMs:20000,capture:quiet,isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>prior,writeResult:async()=>{},yieldTask:async()=>{},execute:async({checkpoint,signal}:{signal:AbortSignal;checkpoint:(progress?:IntegrityTarget|null)=>void}):Promise<IntegrityResult>=>{
  await fake.advance(180000);checkpoint({...prior,partial:{...partial,plain:part('new-scratch',0)}});assert.equal(signal.aborted,false,'scratch initialization cannot starve productive work after slow preparation');
  savedOffset=2048;checkpoint({...prior,partial:{...partial,stored:part('stored',savedOffset)}});assert.fail('a saved segment beyond the allowance must yield');
 }}));
 assert.equal((await scheduler.run()).reason,'budget');assert.equal(savedOffset,2048);
}
// A job that gives back its slot tells its listeners once it is no longer
// active, so a status drawn while it ran ("Maintaining backups…") is redrawn.
{
  const fake=clock(),bg=coordinator(fake),seen:{job:string;active:string[]}[]=[];
  const stop=bg.onRelease(job=>{seen.push({job,active:[...bg.status().active]});});
  const scope=required(await bg.beginBackground('integrity'));assert.deepEqual(seen,[],'acquiring a slot is not a release');
  assert.deepEqual([...bg.status().active],['integrity']);
  scope.release();scope.release();
  assert.deepEqual(seen,[{job:'integrity',active:[]}],'released once, after the job left the active list');
  stop();const again=required(await bg.beginBackground('maintenance'));again.release();assert.equal(seen.length,1,'an unsubscribed listener is not told');
  // A missing listener is refused at run time: call past the declared parameter type.
  assert.throws(()=>Reflect.apply(bg.onRelease,bg,[null]),/listener is invalid/u);
}
// The browser timeout clock is monotonic, while repository deadlines use
// civil time. Simulate clock jumps without pretending setTimeout moves too.
function jumpingClock(start=Date.parse('2026-09-26T00:00:00.000Z')){
  let wall=start,elapsed=0,next=0;const timers=new Map<number,{callback:()=>void;at:number}>();
  const setTimeout=(callback:()=>void,delay:number)=>{const id=++next;timers.set(id,{callback,at:elapsed+Math.max(0,Number(delay)||0)});return id;};
  const clearTimeout=(id:number)=>{timers.delete(id);};
  const flush=async()=>{for(let n=0;n<30;n++)await Promise.resolve();};
  async function advance(ms:number){
    const end=elapsed+ms;
    for(;;){
      const due=[...timers.entries()].filter(([,entry])=>entry.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
      if(!due)break;
      wall+=due[1].at-elapsed;elapsed=due[1].at;timers.delete(due[0]);due[1].callback();await flush();
    }
    wall+=end-elapsed;elapsed=end;await flush();
  }
  return freeze({now:()=>wall,setTimeout,clearTimeout,advance,shiftWall:(delta:number)=>{wall+=delta;},pending:()=>[...timers.values()].map(entry=>entry.at-elapsed).sort((a,b)=>a-b)});
}
{
  const fake=jumpingClock(),bg=coordinator(fake);let runs=0;
  bg.schedule('maintenance',1000,()=>{runs++;});
  fake.shiftWall(-800);
  await fake.advance(1000);
  assert.equal(runs,0,'backward clock jump must not execute before the absolute due date');
  assert.deepEqual(fake.pending(),[800],'callback is rearmed for remaining civil-time eligibility');
  await fake.advance(800);
  assert.equal(runs,1);assert.deepEqual(fake.pending(),[]);
}
{
  const fake=jumpingClock(),bg=coordinator(fake);let runs=0;
  bg.schedule('integrity',60000,()=>{runs++;});
  fake.shiftWall(65000);bg.wake('pageshow',false);await fake.advance(0);
  assert.equal(runs,1,'eligibility wake must recheck a past absolute deadline after a forward jump');
  assert.deepEqual(fake.pending(),[]);
}
{
  const fake=jumpingClock(),bg=coordinator(fake);let runs=0;
  bg.schedule('maintenance',1000,()=>{runs++;});
  const foreground=required(bg.beginForeground());fake.shiftWall(5000);bg.wake('suspended',false);
  await fake.advance(2000);assert.equal(runs,0,'foreground protection takes precedence over overdue clock deadline');
  foreground.release();await fake.advance(0);assert.equal(runs,1,'real foreground release resumes overdue work');
}
// A priority denial is not an error or a durable publication deferral.
// A job can retry after the actual competing slot clears, not 15s/10m later.
{
  const fake=clock(),bg=coordinator(fake),high=required(await bg.beginBackground('convergence'));
  const cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};let runs=0;
  const intent=intentOver(bg,'slot-test',cell);
  const maintenance=bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>{runs++;return freeze({gcPending:false});},report:quiet}));
  const result=await maintenance.run('blocked-by-convergence');
  assert.equal(result.reason,'background-busy');assert.equal(runs,0);
  assert.equal(fake.pending()[0],module.maintenance.busyMs);
  high.release();
  assert.equal(fake.pending()[0],1000,'actual slot release shortens only the transient contention retry');
  await fake.advance(1000);await settle(80);
  assert.equal(runs,1);assert.equal(cell.stored,null);
  assert.equal(fake.pending().length,0,'no repeated busy spin after job completes');
}
{
  const fake=clock(),bg=coordinator(fake),higher=required(await bg.beginBackground('maintenance'));let runs=0;
  const integrity=bg.createIntegrityScheduler(freeze({...BUDGET,capture:quiet,isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>({}),writeResult:async()=>{},yieldTask:async()=>{},execute:async():Promise<IntegrityResult>=>{runs++;return freeze({status:'completed',complete:true});}}));
  const result=await integrity.run('blocked-by-maintenance');
  assert.equal(result.reason,'busy');assert.equal(runs,0);assert.equal(fake.pending()[0],module.integrity.retryMs);
  higher.release();assert.equal(fake.pending()[0],1000,'release does not retain the 10-minute missed-slot penalty');
  await fake.advance(1000);await settle(80);
  assert.equal(runs,1);assert.equal(fake.pending()[0],module.integrity.intervalMs);
}
{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()+module.maintenance.contentionMs).toISOString(),reason:'publication-contention'})};let runs=0;
  const intent=intentOver(bg,'retained-deadline',cell,async()=>assert.fail('deferred pending intent must not be rewritten'));
  const maintenance=bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>{runs++;return freeze({gcPending:false});},report:quiet}));
  const held=required(await bg.beginBackground('convergence'));
  const result=await maintenance.run('durable-defer');
  assert.equal(result.reason,'publication-contention');
  held.release();assert.equal(fake.pending()[0],module.maintenance.contentionMs,'durable publication backoff is never pulled forward by unrelated releases');
  await fake.advance(1000);assert.equal(runs,0);
}
// Provider hook reconfiguration unregisters and re-registers a job on the
// same coordinator; an obsolete slot-release callback must not survive it.
{
  const fake=clock(),bg=coordinator(fake),high=required(await bg.beginBackground('convergence')),notifications:string[]=[];
  const unsubscribe=bg.onRelease(job=>{notifications.push(job);});
  const cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};let executions=0;
  const intent=intentOver(bg,'reconfiguration',cell);
  const create=()=>bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>{executions++;return freeze({gcPending:false});},report:quiet}));
  const old=create();assert.equal((await old.run('waiting')).reason,'background-busy');
  assert.equal(fake.pending()[0],module.maintenance.busyMs);
  assert.equal(bg.unregisterJob('maintenance'),true);
  assert.deepEqual(fake.pending(),[],'unregistering retires the former deadline and listener');
  high.release();
  assert.deepEqual(fake.pending(),[],'the old listener cannot reschedule disposed work');
  assert.deepEqual(notifications,['convergence'],'other release subscribers retain their notifications');
  const fresh=create();assert.ok(fresh);
  await fake.advance(1000);await settle(80);
  assert.equal(executions,1,'a newly registered scheduler runs once');
  assert.equal(cell.stored,null);
  unsubscribe();
}
// Verification completed within its interval is not repeated; the next check
// waits for the rest of the interval.
{
  const fake=clock(),bg=coordinator(fake),hour=60*60*1000;let executed=0;
  const scheduler=bg.createIntegrityScheduler(freeze({...BUDGET,capture:quiet,execute:async():Promise<IntegrityResult>=>{executed++;return {status:'completed',complete:true};},isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>({completedAt:new Date(fake.now()-hour).toISOString(),cycleStartedAt:'',cursor:''}),writeResult:async()=>{},yieldTask:async()=>{}}));
  bg.clearScheduled('integrity');
  const result=await scheduler.run('recheck');
  assert.equal(result.reason,'not-due','a check completed within its interval is not repeated');assert.equal(executed,0);
  assert.deepEqual(fake.pending(),[module.integrity.intervalMs-hour+1000],'the next check waits for the rest of the interval');
}
// An unexpected verification failure is retried after a day, not in a hot loop.
{
  const fake=clock(),bg=coordinator(fake);
  const scheduler=bg.createIntegrityScheduler(freeze({...BUDGET,capture:quiet,execute:async():Promise<IntegrityResult>=>{throw new Error('verification failed unexpectedly');},isAvailable:()=>true,isUnsafe:()=>false,readTarget:async()=>({}),writeResult:async()=>{},yieldTask:async()=>{}}));
  bg.clearScheduled('integrity');
  const result=await scheduler.run('recheck');assert.equal(result.status,'failed');
  assert.deepEqual(fake.pending(),[module.integrity.failureRetryMs],'an unexpected verification failure waits a day before retrying');
}
// Maintenance whose durable state cannot be read keeps a retry and runs once it can be.
{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};let readable=false,runs=0;
  const intent=bg.maintenanceIntent(freeze({scope:()=>'read-failure',capture:quiet,read:async()=>{if(!readable)throw new Error('state unavailable');return cell.stored;},mark:async()=>true,clear:async()=>{cell.stored=null;return true;},selectRetention:()=>freeze({remove:freeze([])})}));
  const scheduler=bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>{runs++;return freeze({gcPending:false});},report:quiet}));
  bg.clearScheduled('maintenance');
  const result=await scheduler.run('unit');assert.equal(result.reason,'state-read-failed');assert.equal(runs,0);
  assert.deepEqual(fake.pending(),[module.maintenance.errorMs],'unreadable maintenance state keeps a retry instead of being dropped');
  readable=true;await fake.advance(module.maintenance.errorMs);await settle(80);
  assert.equal(runs,1,'the retry runs the maintenance once its state can be read');assert.equal(cell.stored,null);
}
// Completed maintenance whose marker cannot be cleared stays durably pending and retries.
{
  const fake=clock(),bg=coordinator(fake),cell:{stored:Stored|null}={stored:freeze({requestedAt:new Date(fake.now()).toISOString(),nextEligibleAt:new Date(fake.now()).toISOString(),reason:'repository-state'})};let clearable=false,runs=0;
  const intent=bg.maintenanceIntent(freeze({scope:()=>'clear-failure',capture:quiet,read:async()=>cell.stored,mark:async(value:Readonly<{reason:string;nextEligibleAt:string}>)=>{cell.stored=freeze({...cell.stored,requestedAt:cell.stored?.requestedAt||new Date(fake.now()).toISOString(),...value});return true;},clear:async()=>{if(!clearable)return false;cell.stored=null;return true;},selectRetention:()=>freeze({remove:freeze([])})}));
  const scheduler=bg.createMaintenanceScheduler(freeze({...BUDGET,intent,capture:quiet,isAvailable:()=>true,isBusy:()=>false,execute:async()=>{runs++;return freeze({gcPending:false});},report:quiet}));
  bg.clearScheduled('maintenance');
  await scheduler.run('unit');assert.equal(runs,1);
  assert.equal(cell.stored?.reason,'marker-clear-failed','maintenance whose marker cannot be cleared is recorded as still pending');
  assert.deepEqual(fake.pending(),[module.maintenance.errorMs],'and keeps a retry');
  clearable=true;await fake.advance(module.maintenance.errorMs);await settle(80);assert.equal(cell.stored,null,'the retry clears the marker');
}
console.log(JSON.stringify({status:'PASS',suite:'repository-background',sharedPolicy:true,priority:true,foregroundPreemption:true,suspensionSettlement:true,durableIntent:true,maintenanceLifecycle:true,triggerAttribution:true,integrityRecurrence:true,integrityStateFailureRetry:true},null,2));
