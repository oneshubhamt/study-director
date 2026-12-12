import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readCoreScript,coreScriptPath} from '../core-script.mts';
import {createFakeClock} from '../fake-clock.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {required} from '../repository-note-ports.mts';
import {bool,field,records} from '../repository-safety-ports.mts';
import {jsonObject,jsonString} from './read-verification.mts';

// A backup a location still owes survives failures, holds and restarts and
// is published exactly once. The production provider runtime, background
// coordinator and pending store run in a VM; publication is a verified
// executor port, since the repository-checkpoint suite exercises the real
// binary pipeline.
const freeze=Object.freeze,noop=()=>{};
const DRIVE='google-drive',FOLDER='device-folder';
const owedEntry=(providerId:string)=>freeze({providerId,requestedAt:'2026-09-01T00:00:00.000Z',sourceRevision:'2026-09-01T00:00:00.000Z'});
const marker=(...providers:readonly string[])=>({format:'study-director.managed-provider-backup-pending',version:1,entries:(providers.length?providers:[DRIVE]).map(owedEntry)});
// The locations still owed in a stored marker (written by the production store).
const owed=(value:unknown)=>value===null?null:records(jsonObject(value)['entries']).map(row=>jsonString(row['providerId']));
// The first owed entry exactly as stored, or undefined when nothing is owed.
const firstOwed=(value:unknown):unknown=>{const entries=field(value,'entries'),list:readonly unknown[]=Array.isArray(entries)?entries:[];return list[0];};
type Publication={signal:AbortSignal};
type Hold={settled:Promise<unknown>;release():boolean};
type Convergence={busy:boolean;pending:boolean;scheduled:boolean;state:string};
type Options={durable?:unknown;authorized?:boolean;authorizedFolder?:boolean;both?:boolean;failReads?:readonly number[];ignoredFiles?:number};

function hold(value:unknown):Hold{
  const settled=field(value,'settled');assert.ok(settled instanceof Promise,'a background hold exposes when it has settled');
  return {settled,release:()=>bool(method(value,'release')())};
}
function fixture({durable=marker(),authorized=true,authorizedFolder=true,both=false,failReads=[],ignoredFiles=0}:Options={}){
  const clock=createFakeClock(),captures:unknown[][]=[],traces:string[]=[],readTimes:number[]=[],starts:{name:string;details:unknown}[]=[];
  let stored:unknown=durable,reads=0,writes=0,clears=0,connectionListener:unknown=null,readUnavailable=false,retirementUnavailable=false,control=true,locked=false,cleanupPasses=0;
  let maintenance:Record<string,unknown>|null=null,publicationHook:(publication:Publication)=>unknown=noop,receiptRevision:string|null=null;
  const context=vm.createContext({Object,Symbol,TypeError,Error,Date:clock.Date,AbortController,Blob,Promise,Map,Set,TextEncoder,Uint8Array,console,setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout});
  Reflect.set(context,'globalThis',context);
  for(const name of ['internal','operation-lifecycle','repository-policy','repository-background','backup-provider','backup-recovery-host','notice-coordinator','backup-presentation'])vm.runInContext(readCoreScript(name),context,{filename:coreScriptPath(name)});
  const module=(name:string,input?:unknown)=>registeredExports(context,name,input);
  const lifecycle=module('operation-lifecycle'),background=module('repository-background',freeze({lifecycle}));
  const notifications=method(module('notice-coordinator'),'createCoordinator')(freeze({setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout}));
  const presentation=method(module('backup-presentation'),'createPresentation')(freeze({notifications}));
  const pending=method(module('backup-recovery-host'),'createPendingStore')(freeze({sourceRevision:()=>new clock.Date().toISOString(),diagnostics:freeze({capture:(...args:unknown[])=>captures.push(args)}),storage:freeze({
    read:async()=>{reads++;readTimes.push(clock.now());if(readUnavailable||failReads.includes(reads))throw new Error('Temporary metadata read failure');return stored;},
    write:async(value:unknown)=>{stored=value;},
    remove:async()=>{if(retirementUnavailable)throw new Error('Temporary metadata retirement failure');clears++;stored=null;}
  })}));
  const unexpected=()=>{throw new Error('Unexpected executor in pending lifecycle test');};
  const publish=async(_history:unknown,options:unknown)=>{
    assert.equal(field(options,'interactive'),false,'automatic publication must never prompt for keys');
    const signal=field(options,'signal');assert.ok(signal instanceof AbortSignal);
    writes++;await publicationHook({signal});
    return {checkpointId:'cp_verified',sourceRevision:receiptRevision??new clock.Date().toISOString(),publication:{name:'cp_verified'},manifest:{objects:[]}};
  };
  const pipeline=freeze({noteObject:unexpected,readNote:unexpected,readSession:unexpected,createPublication:unexpected,publish,publishInline:unexpected,inspectManifest:unexpected,inspect:unexpected,bringIn:unexpected,restoreVersion:unexpected,verifyCheckpoint:unexpected,
    sharedBase:async()=>null,establishBase:unexpected,verifyObject:unexpected,scrub:async()=>({status:'completed',complete:true}),cleanup:async()=>{cleanupPasses++;return {gcPending:false};},inspectCommit:unexpected,
    retention:freeze({}),validatePolicy:noop,classifyState:()=>({committed:[],uncommitted:[],orphanCommits:[],invalidPairs:[]}),activeProtected:()=>null,selectRetention:()=>({retained:[],remove:[]}),projectHistory:()=>[],markCompleted:noop});
  const protect=async(file:unknown)=>{const value:unknown=typeof file==='function'?await Reflect.apply(file,undefined,[]):file;return freeze({...jsonObject(value),encrypted:false,protectionId:'',checkProtection:async()=>{}});};
  const runtime=method(module('backup-provider',freeze({repositoryPolicy:module('repository-policy')})),'createRuntime')(freeze({
    background:freeze({format:field(background,'format'),contractVersion:1,createCoordinator:field(background,'createCoordinator'),maintenance:field(background,'maintenance'),maintenanceActionable:field(background,'maintenanceActionable')}),
    repository:pipeline,
    ports:freeze({
      configuration:freeze({appVersion:'qa'}),controller:freeze({beginImport:noop,cancelImport:noop,finishImport:noop}),
      exports:freeze({followProtection:async()=>false,protect,unprotect:async(blob:unknown)=>freeze({blob,encrypted:false}),run:unexpected}),
      domain:freeze({clampText:(value:unknown)=>String(value||'')}),view:freeze({presentation}),
      ownership:freeze({canShare:()=>true,canRunBackground:()=>!control?'awaiting-control':locked?'locked':true,requireMutationControl:noop,runExclusive:async(_kind:unknown,operation:()=>unknown)=>operation()}),
      environment:freeze({setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout}),
      diagnostics:freeze({capture:(...args:unknown[])=>captures.push(args),start:(name:string,_label:string,details:unknown)=>{traces.push('start');starts.push(freeze({name,details}));return 'trace';},mark:noop,finish:()=>traces.push('finish'),fail:()=>traces.push('fail')})
    })
  }));
  const repository=(scope:string)=>freeze({scope:async()=>scope,list:async()=>({items:[],overflow:false,ignored:ignoredFiles}),upload:unexpected,download:unexpected,delete:unexpected});
  const drive=freeze({id:DRIVE,label:'Google Drive',connected:()=>authorized,backgroundAvailable:()=>authorized,subscribeConnection:(listener:unknown)=>{connectionListener=listener;},repository:repository('repo-scope')});
  const folder=freeze({id:FOLDER,label:'Device Folder',connected:()=>authorizedFolder,backgroundAvailable:()=>authorizedFolder,repository:repository('folder-scope')});
  const wake=(reason:string)=>{method(runtime,'wakeBackground')(reason);};
  return {
    clock,captures,traces,readTimes,
    register:()=>{method(runtime,'register')(drive);if(both)method(runtime,'register')(folder);},
    configure:()=>{method(runtime,'configurePendingBackupRetry')(pending);},
    suspend:(reason:string)=>hold(method(runtime,'suspendBackground')(reason)),
    history:async(id:string)=>jsonObject(await method(runtime,'history')(id,{interactive:false})),
    forget:async(id:string)=>bool(await method(runtime,'forget')(id)),
    busy:()=>bool(field(method(runtime,'status')(),'busy')),
    mark:async(id:string)=>method(pending,'mark')(id),readPending:async(id:string)=>method(pending,'read')(id),
    authorization:(value:boolean)=>{authorized=value;},
    folderAuthorization:(value:boolean)=>{authorizedFolder=value;wake('folder-permission');},
    control:(value:boolean)=>{control=value;wake('ownership');},
    lock:(value:boolean)=>{locked=value;wake('encryption-unlocked');},
    notify:()=>{if(typeof connectionListener==='function')Reflect.apply(connectionListener,undefined,[]);},
    fail:(value:boolean)=>{readUnavailable=value;},failRetirement:(value:boolean)=>{retirementUnavailable=value;},
    onPublication:(hook:(publication:Publication)=>unknown)=>{publicationHook=hook;},receiptRevision:(value:string|null)=>{receiptRevision=value;},
    maintenance:(requested=true)=>{
      maintenance=requested?{repositoryScope:'repo-scope',requestedAt:new clock.Date().toISOString(),nextEligibleAt:new clock.Date(clock.now()+1000).toISOString(),reason:'repository-state'}:null;
      method(runtime,'configureRepositoryMaintenance')(freeze({read:async()=>maintenance,mark:async(_id:unknown,value:unknown)=>{maintenance={...maintenance,...jsonObject(value)};return true;},clear:async()=>{maintenance=null;return true;}}));
    },
    // Drive integrity through the provider's shared scheduler: the hooks name the
    // local availability; every preparation is recorded with its trigger and eligibility.
    integrity:(availability:()=>unknown)=>{
      const prepared:{trigger:string;nextEligibleAt:string;signal:unknown}[]=[];
      method(runtime,'configureIntegrityScrub')(freeze({readTarget:async()=>null,writeResult:async()=>true,
        prepare:async(_id:unknown,_target:unknown,options:unknown)=>{prepared.push({trigger:jsonString(field(options,'trigger')),nextEligibleAt:jsonString(field(options,'nextEligibleAt')),signal:null});return freeze({repositoryScope:'repo-scope',requestId:'',assertOrigin:noop,scanId:'scan_qa',cursor:'',recheckCursor:'',skipObjectIds:freeze([]),onProgress:async()=>{}});},
        isAvailable:()=>availability(),isUnsafe:()=>false,yieldTask:async()=>{},quarantine:async()=>[]}));
      return prepared;
    },
    integrityRow:()=>records(method(runtime,'backgroundStatus')()).find(item=>item['job']===`${DRIVE} integrity`),
    starts,
    stats:()=>({reads,writes,clears,durable:stored,maintenance,cleanupPasses}),
    status:():Convergence=>{
      const row=required(records(method(runtime,'backgroundStatus')()).find(item=>item['job']===`${DRIVE} convergence`));
      return {busy:bool(row['busy']),pending:bool(row['pending']),scheduled:bool(row['scheduled']),state:jsonString(row['state'])};
    }
  };
}
type Fixture=ReturnType<typeof fixture>;
async function tick(t:Fixture,ms:number){await t.clock.advance(ms);await t.clock.drainMicrotasks(240);}
// A publication that waits until its signal aborts, then rejects with the reason.
function abortable(t:Fixture,onAbort:()=>void=noop){
  t.onPublication(({signal})=>new Promise((_resolve,reject)=>{signal.addEventListener('abort',()=>{onAbort();reject(signal.reason);},{once:true});}));
}
const cases:string[]=[];
{
  const t=fixture({durable:marker(DRIVE,FOLDER),both:true});t.register();t.configure();const held=t.suspend('managed-recovery');await held.settled;
  await tick(t,3600000);
  assert.equal(t.stats().writes,0,'a recovery hold prevents both destinations from publishing');
  assert.equal(owed(t.stats().durable)?.length,2,'both destinations remain owed while held');
  assert.equal(t.clock.pending(),0,'neither destination retains an armed timer under the hold');
  assert.equal(held.release(),true);assert.equal(held.release(),false);
  await tick(t,1000);await tick(t,15000);await tick(t,30000);
  assert.equal(t.stats().writes,2,'release permits each owed destination to publish once');
  assert.equal(t.stats().durable,null);await tick(t,3600000);assert.equal(t.stats().writes,2);assert.equal(t.clock.pending(),0);
  cases.push('one recovery hold suspends both locations and releases both once');
}
{
  const t=fixture();t.register();t.configure();let newer:unknown;
  t.onPublication(async()=>{await t.mark(DRIVE);newer=await t.readPending(DRIVE);});
  await tick(t,1000);
  assert.deepEqual(firstOwed(t.stats().durable),newer,'the older receipt must preserve the exact newer durable marker');
  assert.equal(t.stats().writes,1);assert.equal(t.stats().clears,0);
  t.onPublication(noop);await tick(t,30000);assert.equal(t.stats().writes,2);assert.equal(t.stats().durable,null);assert.equal(t.clock.pending(),0);
  cases.push('stale publication receipt preserves exact successor and retries');
}
{
  const t=fixture();t.register();t.configure();let rejectPublication:(()=>void)|null=null,aborted=false;
  t.onPublication(({signal})=>new Promise((_resolve,reject)=>{rejectPublication=()=>reject(signal.reason);signal.addEventListener('abort',()=>{aborted=true;},{once:true});}));
  await tick(t,1000);assert.equal(t.status().busy,true);
  const held=t.suspend('managed-recovery');let settled=false;void held.settled.then(()=>{settled=true;});
  await t.clock.drainMicrotasks(240);
  assert.equal(aborted,true);
  assert.equal(settled,false,'a recovery hold must await actual publication release, not merely abort it');
  assert.ok(t.stats().durable);required<()=>void>(rejectPublication)();await held.settled;
  assert.equal(settled,true);assert.ok(t.stats().durable);
  t.onPublication(noop);held.release();await tick(t,15000);assert.equal(t.stats().writes,2);assert.equal(t.stats().durable,null);
  cases.push('recovery waits for real transfer drain and retries after release');
}
{
  const t=fixture();t.register();t.configure();const original=structuredClone(t.stats().durable);
  t.failRetirement(true);await tick(t,1000);
  assert.equal(t.stats().writes,1);assert.deepEqual(t.stats().durable,original);
  assert.equal(t.status().pending,true,'a failed durable retirement must not complete the retry');
  assert.equal(t.status().scheduled,true);
  t.failRetirement(false);await tick(t,30000);
  assert.equal(t.stats().durable,null);assert.equal(t.stats().clears,1);
  const restarted=fixture({durable:structuredClone(t.stats().durable)});restarted.register();restarted.configure();await tick(restarted,3600000);
  assert.equal(restarted.stats().writes,0,'retired intent must not republish after restart');assert.equal(restarted.clock.pending(),0);
  cases.push('failed durable retirement keeps exact obligation and retires after retry');
}
{
  const t=fixture();t.register();t.configure();const original=structuredClone(t.stats().durable);
  t.receiptRevision('2026-08-31T00:00:00.000Z');await tick(t,1000);
  assert.deepEqual(t.stats().durable,original,'an older source revision receipt must not retire the durable obligation');
  assert.equal(t.stats().writes,1);assert.equal(t.stats().clears,0);assert.equal(t.status().pending,true);
  t.receiptRevision(null);await tick(t,3600000);
  assert.equal(t.stats().durable,null);assert.equal(t.stats().writes,2);assert.equal(t.clock.pending(),0);
  cases.push('older source revision cannot retire an obligation even with matching request identity');
}
for(const failedRead of [1,2]){
  const t=fixture({failReads:[failedRead]});t.register();t.configure();await tick(t,1000);
  assert.equal(t.stats().writes,0);assert.equal(t.stats().clears,0);assert.ok(t.stats().durable);assert.equal(t.status().pending,true);assert.equal(t.status().scheduled,true);assert.ok(t.traces.includes('fail'));
  await tick(t,30000);assert.equal(t.stats().writes,1);assert.equal(t.stats().clears,1);assert.equal(t.stats().durable,null);await tick(t,3600000);assert.equal(t.stats().writes,1);assert.equal(t.clock.pending(),0);
  cases.push(`strict read failure ${failedRead} preserves intent and recovers once`);
}
{
  const t=fixture();t.fail(true);t.register();t.configure();for(const delay of [1000,30000,120000,600000,1800000])await tick(t,delay);
  assert.equal(t.stats().reads,5);assert.equal(t.stats().writes,0);assert.deepEqual(t.readTimes.slice(1).map((time,i)=>time-required(t.readTimes[i])),[30000,120000,600000,1800000]);assert.equal(t.clock.pending(),1);
  t.fail(false);await tick(t,1800000);assert.equal(t.stats().writes,1);assert.equal(t.stats().durable,null);assert.equal(t.clock.pending(),0);
  cases.push('repeated failure has one capped-backoff opportunity');
}
{
  const t=fixture({durable:null});t.register();t.configure();await tick(t,3600000);
  assert.equal(t.stats().reads,1);assert.equal(t.stats().writes,0);assert.equal(t.clock.pending(),0);assert.equal(t.traces.length,0);
  cases.push('confirmed absence retires without publication');
}
for(const order of ['before-hooks','after-hooks'] as const)for(const blocker of ['authorization','control','lock'] as const){
  const t=fixture({authorized:blocker!=='authorization'});if(blocker==='control')t.control(false);if(blocker==='lock')t.lock(true);
  if(order==='before-hooks'){t.register();t.configure();}else{t.configure();t.register();}
  t.notify();await tick(t,3600000);assert.equal(t.stats().reads,0);assert.equal(t.clock.pending(),0);assert.equal(t.status().pending,true);assert.equal(t.status().state,'paused');
  if(blocker==='authorization'){t.authorization(true);t.notify();t.notify();}else if(blocker==='control')t.control(true);else t.lock(false);
  assert.equal(t.clock.pending(),1);await tick(t,1000);assert.equal(t.stats().writes,1);assert.equal(t.stats().clears,1);assert.equal(t.clock.pending(),0);
  cases.push(`${order} restores ${blocker}`);
}
{
  const t=fixture({durable:null});t.register();t.configure();t.maintenance();t.authorization(false);t.notify();await tick(t,3600000);
  assert.equal(t.stats().cleanupPasses,0);assert.ok(t.stats().maintenance);assert.equal(t.clock.pending(),0);
  t.authorization(true);t.notify();await tick(t,1000);assert.equal(t.stats().cleanupPasses,1);assert.equal(t.stats().maintenance,null);assert.equal(t.clock.pending(),0);
  cases.push('reconnection independently wakes cleanup with no backup intent or history action');
}
{
  const t=fixture();t.register();t.configure();const held=t.suspend('pwa-update');await held.settled;await tick(t,3600000);
  assert.equal(t.stats().reads,0);t.notify();assert.equal(t.clock.pending(),0);assert.equal(held.release(),true);assert.equal(held.release(),false);
  await tick(t,1000);assert.equal(t.stats().writes,1);assert.equal(t.stats().durable,null);
  cases.push('suspension preserves and reconnects one opportunity');
}
{
  const t=fixture();t.register();t.configure();t.onPublication(async()=>{await t.mark(DRIVE);});await tick(t,1000);
  assert.equal(t.stats().writes,1);assert.equal(t.stats().clears,0);assert.ok(t.stats().durable);assert.equal(t.status().pending,true,'older publication cannot clear a newer durable request');
  t.onPublication(noop);await tick(t,30000);assert.equal(t.stats().writes,2);assert.equal(t.stats().durable,null);
  cases.push('completion compares the serviced request before clearing durable intent');
}
{
  const t=fixture();t.register();t.configure();let release:(()=>void)|null=null,started=false;
  t.onPublication(()=>{started=true;return new Promise<void>(resolve=>{release=resolve;});});
  await tick(t,1000);assert.equal(started,true);const history=t.history(DRIVE);await t.clock.drainMicrotasks(40);assert.equal(t.busy(),true);
  required<()=>void>(release)();assert.equal((await history)['available'],true);await t.clock.drainMicrotasks(120);assert.equal(t.busy(),false);
  cases.push('foreground history waits for actual transfer release and remains successful');
}
for(const blocker of ['control','authorization','lock'] as const){
  const t=fixture();t.register();t.configure();let aborted=0;abortable(t,()=>{aborted++;});
  await tick(t,1000);assert.equal(t.status().busy,true);
  if(blocker==='control')t.control(false);else if(blocker==='lock')t.lock(true);else{t.authorization(false);t.notify();}
  await t.clock.drainMicrotasks(240);assert.equal(aborted,1);assert.equal(t.status().busy,false);assert.equal(t.status().pending,true);assert.equal(t.status().state,'paused');assert.equal(t.clock.pending(),0);assert.ok(t.stats().durable);
  t.onPublication(noop);if(blocker==='control')t.control(true);else if(blocker==='lock')t.lock(false);else{t.authorization(true);t.notify();}
  await tick(t,15000);assert.equal(t.stats().writes,2);assert.equal(t.stats().durable,null);assert.equal(t.clock.pending(),0);
  cases.push(`active transfer safely reconnects after ${blocker} loss`);
}
// A foreground step (Continue Here, an update, a safety copy) pauses a running
// retry. That pause is not a failure: nothing is logged, the backup stays owed
// and runs once the step releases it.
{
  const t=fixture();t.register();t.configure();let aborted=0;abortable(t,()=>{aborted++;});
  await tick(t,1000);assert.equal(t.status().busy,true);
  const held=t.suspend('qa-session-ownership');await held.settled;await t.clock.drainMicrotasks(240);
  assert.equal(aborted,1);assert.ok(t.stats().durable,'the backup stays owed');
  assert.deepEqual(t.captures.map(([source])=>source),[],'a pause for a foreground step is not logged as a failure');
  t.onPublication(noop);held.release();await tick(t,15000);assert.equal(t.stats().writes,2);assert.equal(t.stats().durable,null);
  cases.push('a foreground pause of a running retry logs nothing and resumes');
}
// Source and peer locations are independent durability obligations. Rebuilding
// the runtime from the persisted marker must resume only the destination that
// was unavailable before the crash, without replaying the already saved one.
for(const unavailable of [DRIVE,FOLDER]){
  const first=fixture({durable:marker(DRIVE,FOLDER),both:true,authorized:unavailable!==DRIVE,authorizedFolder:unavailable!==FOLDER});
  first.register();first.configure();await tick(first,1000);
  assert.equal(first.stats().writes,1,'the connected source or peer must publish independently');
  assert.deepEqual(owed(first.stats().durable),[unavailable],'only the unavailable location may retain a retry marker');
  // The next fixture loads the old durable app metadata into a new production
  // provider runtime. Old in-memory timers and callbacks are deliberately lost.
  const restarted=fixture({durable:structuredClone(first.stats().durable),both:true});
  restarted.register();restarted.configure();await tick(restarted,1000);
  assert.equal(restarted.stats().writes,1,'the restarted runtime must publish only the outstanding location');
  assert.equal(restarted.stats().durable,null,'the final per-provider marker must be cleared after verified publication');
  await tick(restarted,3600000);
  assert.equal(restarted.stats().writes,1,'a completed location must not publish again after restart');
  assert.equal(restarted.clock.pending(),0,'a fully converged runtime leaves no retry timers');
  cases.push(`crash/restart settles outstanding ${unavailable} without replaying its peer`);
}
// Forgetting a location drops the backup it still owed: nothing is uploaded later, and no retry stays scheduled.
{
  const t=fixture();t.register();t.configure();assert.ok(t.stats().durable,'a backup is owed');
  assert.equal(await t.forget(DRIVE),true);assert.equal(t.stats().durable,null,'the owed backup is dropped');
  await tick(t,3600000);assert.equal(t.stats().writes,0,'nothing is uploaded after Forget');assert.equal(t.clock.pending(),0);
  cases.push('forget retires the owed backup');
}
{
  // Reading Version History finds files Study Director does not recognise
  // in the backup folder. That observation becomes durable maintenance
  // intent, so the leftovers are cleaned up without anything else asking.
  const t=fixture({durable:null,ignoredFiles:2});t.register();t.configure();t.maintenance(false);
  assert.equal((await t.history(DRIVE))['available'],true,'history reads normally');
  assert.equal(t.stats().maintenance?.['reason'],'repository-state','unrecognised files leave durable maintenance intent behind');
  cases.push('history inspection records maintenance intent for leftovers');
}
{
  // Drive integrity runs on the provider's shared per-location recurrence.
  // While the local integrity owner names why it cannot run, that reason is
  // the job's blocker; once it opens, a run receives its trigger and
  // eligibility, is traced as provider-integrity, and recurs two weeks on.
  let availability:unknown='storage-reset';
  const t=fixture({durable:null});t.register();t.configure();const prepared=t.integrity(()=>availability);
  await tick(t,60*1000);
  assert.deepEqual([t.integrityRow()?.['blocker'],prepared.length],['storage-reset',0],'a named local reason blocks integrity and is kept as its blocker');
  availability=true;t.control(true);await tick(t,60*1000);await tick(t,60*1000);
  const run=required(prepared[0]),trace=t.starts.find(row=>row.name==='provider-integrity');
  assert.equal(run.trigger,'registered','the run receives the trigger it was scheduled for');
  assert.ok(Number.isFinite(Date.parse(run.nextEligibleAt)),'and its eligibility');
  assert.equal(field(trace?.details,'nextEligibleAt'),run.nextEligibleAt,'the run is traced as provider-integrity with that eligibility');
  assert.ok(Date.parse(String(t.integrityRow()?.['nextEligibleAt']||''))-t.clock.now()>13*24*60*60*1000,'a completed run recurs about two weeks later');
  cases.push('Drive integrity keeps named blockers, passes trigger and eligibility, traces and recurs');
}
assert.equal(cases.length,28,'every scenario ran');
console.log(JSON.stringify({status:'PASS',suite:'pending-provider-recovery',productionRuntime:true,cases},null,2));
