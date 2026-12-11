import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readScript} from '../../../build/source-script.mts';
import {APP_META_KEYS,APP_META_RUNTIME_REGISTRY} from '../../../contracts/data-architecture.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {bool,field} from '../repository-safety-ports.mts';
import {jsonArray,jsonString} from './read-verification.mts';

// Owed provider backups and repository-maintenance requests are durable
// appMeta rows written strictly, kept across restarts, and fenced so an older
// completion never retires a newer request. The production appMeta gateway,
// host metadata validators, background scheduler and maintenance host run
// over an in-memory transactional store with injectable faults.
for(const file of ['source/core/internal.ts','source/core/app-meta.ts','source/core/host-metadata.ts','source/core/operation-lifecycle.ts','source/core/repository-background.ts','source/core/backup-maintenance-host.ts'])vm.runInThisContext(readScript(file),{filename:file});
const freeze=Object.freeze;
const module=(name:string,input?:unknown)=>registeredExports(globalThis,name,input);
const AppMeta=module('app-meta'),HostMetadata=module('host-metadata'),MaintenanceHost=module('backup-maintenance-host');
const DRIVE='google-drive',FOLDER='device-folder';
const metaKey=(name:string):string=>{const value=APP_META_KEYS[name];assert.ok(value,`the appMeta key ${name} must exist`);return value;};

type Request={result:unknown;error:Error|null;onsuccess:(()=>void)|null;onerror:(()=>void)|null};
type Store={get(key:string):Request;getAll():Request;put(row:unknown):Request;delete(key:string):Request};
type Transaction={oncomplete:(()=>void)|null;onabort:(()=>void)|null;onerror:(()=>void)|null;objectStore():Store};
type Finish=(ok?:boolean,value?:unknown)=>void;
type Operation=(transaction:Transaction,finish:Finish)=>void;
type Mode='readonly'|'readwrite';
const rows=new Map<string,unknown>();let strictWrites=0;
const transactionFaults={read:false,write:false,commit:false};let transactionChain:Promise<unknown>=Promise.resolve();
const request=():Request=>({result:undefined,error:null,onsuccess:null,onerror:null});
// Transactions run one at a time over a staged copy; a fault fails one
// request, and a commit fault rejects a transaction that would otherwise commit.
function runTransaction(mode:Mode,operation:Operation,strict=false){
  const task=transactionChain.then(()=>new Promise<unknown>((resolve,reject)=>{
    if(strict)strictWrites+=1;let settled=false;const staged=new Map([...rows].map(([key,value])=>[key,structuredClone(value)]));
    const finish:Finish=(ok=true,value=true)=>{
      if(settled)return;settled=true;
      if(ok&&transactionFaults.commit){reject(new Error('commit unavailable'));return;}
      if(ok){if(mode==='readwrite'){rows.clear();for(const [key,row] of staged)rows.set(key,row);}resolve(value);}
      else reject(value instanceof Error?value:new Error(String(value||'transaction failed')));
    };
    const fail=(req:Request,message:string)=>queueMicrotask(()=>{req.error=new Error(message);req.onerror?.();});
    const store:Store={
      get(key){const req=request();queueMicrotask(()=>{if(transactionFaults.read){req.error=new Error('read unavailable');req.onerror?.();}else{req.result=structuredClone(staged.get(key));req.onsuccess?.();}});return req;},
      getAll(){const req=request();queueMicrotask(()=>{req.result=[...staged.values()].map(value=>structuredClone(value));req.onsuccess?.();});return req;},
      put(row){const req=request();if(transactionFaults.write)fail(req,'write unavailable');else staged.set(jsonString(field(row,'key')),structuredClone(row));return req;},
      delete(key){const req=request();if(transactionFaults.write)fail(req,'delete unavailable');else staged.delete(key);return req;}
    };
    const tx:Transaction={oncomplete:null,onabort:null,onerror:null,objectStore:()=>store};
    try{operation(tx,finish);queueMicrotask(()=>queueMicrotask(()=>{if(!settled)tx.oncomplete?.();}));}catch(error){finish(false,error);}
  }));
  transactionChain=task.catch(()=>{});return task;
}
const indexedDb=freeze({
  transaction:(_store:string,mode:Mode,operation:Operation)=>runTransaction(mode,operation,false),
  strictTransaction:(_store:string,mode:Mode,operation:Operation)=>runTransaction(mode,operation,true),
  get:async(_store:string,key:string)=>structuredClone(rows.get(key)??null),
  getAll:async()=>[...rows.values()].map(value=>structuredClone(value))
});
const hostKeys=freeze({
  verifiedRecoveryBackups:metaKey('verifiedRecoveryBackups'),backupProtection:metaKey('backupProtection'),
  attachmentIntegrityAudit:metaKey('attachmentIntegrityAudit'),deviceFolder:metaKey('deviceFolder'),
  repositoryIntegrityScrub:metaKey('repositoryIntegrityScrub'),managedProviderBackupPending:metaKey('managedProviderBackupPending'),
  repositoryMaintenancePending:metaKey('repositoryMaintenancePending'),
  reconciliationBase:metaKey('reconciliationBase'),reconciliationBaseNotePrefix:metaKey('reconciliationBaseNotePrefix'),reconciliationBaseDayPrefix:metaKey('reconciliationBaseDayPrefix')
});
const identity=(value:unknown)=>value;
// The backup owner's appMeta capability on a fresh gateway over the same rows,
// with the host validators registered as at startup.
function backupOwner(){
  const gateway=method(AppMeta,'create')(freeze({indexedDb,store:'meta',registry:APP_META_RUNTIME_REGISTRY}));
  method(gateway,'registerValidators')('host',method(HostMetadata,'createAppMetaValidators')(freeze({
    keys:hostKeys,same:(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b),
    normalizers:freeze({verifiedRecovery:identity,attachmentIntegrity:identity,repositoryIntegrity:identity,reconciliationBase:identity,reconciliationBaseNote:identity,reconciliationBaseDays:identity})
  })));
  return method(gateway,'bind')('backup');
}
function backupMeta(){
  const owner=backupOwner();
  return {
    write:async(name:string,value:unknown,options:unknown)=>method(owner,'write')(name,value,options),
    read:async(name:string)=>method(owner,'read')(name),
    remove:async(name:string,suffix:string,options:unknown)=>method(owner,'remove')(name,suffix,options)
  };
}

const first=backupMeta();
const pending=freeze({format:'study-director.managed-provider-backup-pending',version:1,entries:freeze([freeze({providerId:DRIVE,requestedAt:'2026-09-20T12:00:00.000Z',sourceRevision:'2026-09-20T11:59:59.000Z'})])});
await first.write('managedProviderBackupPending',pending,{strict:true,updatedAt:'2026-09-20T12:00:00.000Z'});
assert.equal(strictWrites,1,'managed-provider pending intent must use a strict durable appMeta write');
assert.ok(rows.has(metaKey('managedProviderBackupPending')),'pending intent must live in typed IndexedDB appMeta rather than memory/localStorage');

const restartedBackupMeta=backupMeta(),afterRestart=await restartedBackupMeta.read('managedProviderBackupPending');
assert.deepEqual(afterRestart,pending,'pending provider backup intent must survive reconstruction of the runtime over the same IndexedDB state');
await restartedBackupMeta.remove('managedProviderBackupPending','',{strict:true});
assert.equal(await restartedBackupMeta.read('managedProviderBackupPending'),null,'successful retry/disconnect must be able to clear the durable pending intent strictly');
assert.equal(strictWrites,2,'pending intent removal must use strict durability too');

const maintenance=freeze({format:'study-director.repository-maintenance-pending',version:4,entries:freeze([freeze({providerId:DRIVE,requestedAt:'2026-09-20T12:05:00.000Z',nextEligibleAt:'2026-09-20T18:05:00.000Z',reason:'gc-grace',repositoryScope:'',requestId:''})])});
await restartedBackupMeta.write('repositoryMaintenancePending',maintenance,{strict:true,updatedAt:'2026-09-20T12:05:00.000Z'});
assert.equal(strictWrites,3,'repository-maintenance intent must use a strict durable appMeta write');
const maintenanceRestart=backupMeta();assert.deepEqual(await maintenanceRestart.read('repositoryMaintenancePending'),maintenance,'repository-maintenance intent must survive runtime reconstruction over the same IndexedDB state');
await maintenanceRestart.remove('repositoryMaintenancePending','',{strict:true});assert.equal(await maintenanceRestart.read('repositoryMaintenancePending'),null,'safe maintenance completion must be able to clear durable maintenance intent strictly');
assert.equal(strictWrites,4,'repository-maintenance intent removal must use strict durability too');

console.log(JSON.stringify({status:'PASS',suite:'managed-provider-backup-pending',strictDurability:true,restartPersistence:true,clearable:true,maintenanceRestartPersistence:true,maintenanceStrictDurability:true,maintenanceEligibilityPersistence:true},null,2));

const Background=module('repository-background',freeze({lifecycle:module('operation-lifecycle')}));
// The maintenance host's durable hooks. Tests replace a hook to observe or
// delay the real one, so each is a mutable property.
type Host={read(id:string):Promise<unknown>;mark(id:string,value:Record<string,unknown>,expected?:unknown):Promise<unknown>;clear(id:string,expected?:unknown):Promise<unknown>};
function host():Host{
  const controller=method(MaintenanceHost,'createRepositoryMaintenance')(freeze({
    meta:backupOwner(),metadataName:'repositoryMaintenancePending',
    diagnostics:freeze({capture(){}}),
    environment:freeze({nowIso:()=>new Date().toISOString(),uuid:()=>globalThis.crypto.randomUUID()})
  }));
  const hooks=field(controller,'hooks');
  return {read:async id=>method(hooks,'read')(id),mark:async(id,value,expected)=>method(hooks,'mark')(id,value,expected),clear:async(id,expected)=>method(hooks,'clear')(id,expected)};
}
const reason=(value:unknown)=>jsonString(field(value,'reason'));
const requestId=(value:unknown)=>jsonString(field(value,'requestId'));
function clock(){
  let now=Date.now(),sequence=0;const timers=new Map<number,{callback:()=>void;due:number}>();
  return {now:()=>now,
    setTimeout:(callback:()=>void,delay:number)=>{const id=++sequence;timers.set(id,{callback,due:now+delay});return id;},clearTimeout:(id:number)=>timers.delete(id),
    advance:async(ms:number)=>{now+=ms;for(const [id,timer] of [...timers])if(timer.due<=now){timers.delete(id);timer.callback();await Promise.resolve();}},
    pending:()=>[...timers.values()].map(value=>value.due-now)};
}
type Cleanup={gcPending:boolean;gcDeferred?:number};
type Status={running:boolean;pending:boolean;intentPending:boolean};
function setup(h:Host,execute:()=>Promise<Cleanup>){
  let repositoryScope='actual-repository';
  const fake=clock(),bg=method(Background,'createCoordinator')(freeze({target:DRIVE,environment:freeze({AbortController,now:fake.now,setTimeout:fake.setTimeout,clearTimeout:fake.clearTimeout})}));
  const intent=method(bg,'maintenanceIntent')(freeze({scope:()=>repositoryScope,read:()=>h.read(DRIVE),mark:(value:unknown,expected:unknown)=>h.mark(DRIVE,{...jsonRecord(value),repositoryScope},expected),clear:(expected:unknown)=>h.clear(DRIVE,expected),capture:()=>{},selectRetention:()=>freeze({remove:freeze([])})}));
  const scheduler=method(bg,'createMaintenanceScheduler')(freeze({intent,execute,isAvailable:()=>true,isBusy:()=>false,report:()=>{},capture:()=>{},budgetMs:60000,budgetCode:'TEST_BUDGET',budgetMessage:'budget',preemptCode:'TEST_PREEMPT',preemptMessage:'preempt'}));
  return {fake,
    clearAllScheduled:()=>{method(bg,'clearAllScheduled')();},suspend:(reasonText:string)=>method(bg,'suspend')(reasonText),resume:(held:unknown)=>{method(bg,'resume')(held);},
    readIntent:async()=>method(intent,'read')(),
    run:async(reasonText?:string)=>method(scheduler,'run')(reasonText),request:async(reasonText:string,delay:number)=>method(scheduler,'request')(reasonText,delay),
    adopt:async(cleanup:Cleanup,options:{pending:unknown})=>method(scheduler,'adopt')(cleanup,options),schedule:(delay:number,reasonText:string)=>{method(scheduler,'schedule')(delay,reasonText);},
    status:():Status=>{const value=method(scheduler,'status')();return {running:bool(field(value,'running')),pending:bool(field(value,'pending')),intentPending:bool(field(value,'intentPending'))};},
    setScope:(value:string)=>{repositoryScope=value;}};
}
function jsonRecord(value:unknown):Record<string,unknown>{assert.ok(typeof value==='object'&&value!==null&&!Array.isArray(value));return Object.fromEntries(Object.entries(value));}
async function settleUntil(predicate:()=>boolean){for(let i=0;i<1000&&!predicate();i++)await Promise.resolve();assert.ok(predicate(),'fixture work must settle within the bounded microtask harness');}
const intentCases:string[]=[];
for(const outcome of ['completed','failed','budget','preempted','gc-grace'] as const){
  const h=host();await h.clear(DRIVE);await h.mark(DRIVE,{reason:'repository-state',nextEligibleAt:new Date(Date.now()-1000).toISOString(),repositoryScope:'actual-repository'});
  let release:()=>void=()=>{},entered=false,executions=0;const gate=new Promise<void>(resolve=>{release=resolve;});
  const fixture=setup(h,async()=>{
    executions++;if(executions>1)return {gcPending:false};entered=true;await gate;
    if(outcome==='completed')return {gcPending:false};if(outcome==='gc-grace')return {gcPending:true,gcDeferred:1};
    throw Object.assign(new Error(outcome),outcome==='failed'?{}:{name:'AbortError',code:outcome==='budget'?'TEST_BUDGET':'TEST_PREEMPT'});
  });
  const older=fixture.run('old');await settleUntil(()=>entered);assert.equal(await fixture.request('failure-cleanup',1000),true);const newer=await h.read(DRIVE);release();const result=await older;
  assert.equal(field(result,'status'),'pending','an older completion cannot retire a request made while it ran');assert.equal(field(result,'reason'),'newer-request');assert.equal(JSON.stringify(await host().read(DRIVE)),JSON.stringify(newer),'restart must preserve the exact new request and deadline');
  await fixture.fake.advance(1001);await settleUntil(()=>executions===2);await settleUntil(()=>!fixture.status().running);assert.equal(await h.read(DRIVE),null);fixture.clearAllScheduled();intentCases.push('request during '+outcome);
}
for(const cleanup of [{gcPending:false},{gcPending:true,gcDeferred:1}]){
  const h=host();await h.mark(DRIVE,{reason:'old-cleanup',nextEligibleAt:new Date().toISOString(),repositoryScope:'actual-repository'});const fixture=setup(h,async()=>({gcPending:false})),serviced=await fixture.readIntent();
  await fixture.request('failure-cleanup',1000);const newer=await h.read(DRIVE);const result=await fixture.adopt(cleanup,{pending:serviced});
  assert.equal(field(result,'pending'),true);assert.deepEqual(await h.read(DRIVE),newer);fixture.clearAllScheduled();intentCases.push('external adoption '+String(cleanup.gcPending));
}
{
  const h=host();await h.clear(DRIVE);const missing=await h.read(DRIVE);await h.mark(DRIVE,{reason:'new',nextEligibleAt:new Date().toISOString()});const firstRequest=await h.read(DRIVE);
  assert.equal(await h.mark(DRIVE,{reason:'older',nextEligibleAt:new Date().toISOString()},missing),'superseded');
  await h.mark(DRIVE,{reason:reason(firstRequest),nextEligibleAt:jsonString(field(firstRequest,'nextEligibleAt'))});const second=await h.read(DRIVE);
  assert.notEqual(requestId(second),requestId(firstRequest),'identical same-tick requests need distinct durable identities');assert.equal(await h.clear(DRIVE,firstRequest),'superseded');assert.deepEqual(await h.read(DRIVE),second);assert.equal(await h.clear(DRIVE,second),true);
  intentCases.push('same-tick identities and absent-snapshot fencing');
}
for(const fault of ['read','write','commit'] as const){
  const h=host();await h.mark(DRIVE,{reason:'retained',nextEligibleAt:new Date().toISOString()});const before=await h.read(DRIVE);transactionFaults[fault]=true;
  assert.equal(await h.clear(DRIVE,before),false,'a clear whose read, write or commit fails keeps the request');transactionFaults[fault]=false;assert.deepEqual(await h.read(DRIVE),before);assert.equal(await h.clear(DRIVE,before),true);intentCases.push(fault+' failure retains intent');
}
{
  const h=host();await h.mark(FOLDER,{reason:'device-work',nextEligibleAt:new Date().toISOString()});const device=await h.read(FOLDER);await h.mark(DRIVE,{reason:'drive-work',nextEligibleAt:new Date().toISOString()});
  await h.clear(DRIVE,await h.read(DRIVE));assert.deepEqual(await h.read(FOLDER),device);await h.clear(FOLDER,device);intentCases.push('independent providers');
}
{
  // Rescheduling the request the caller read keeps its identity; only a new request gets a new one.
  const h=host();await h.clear(DRIVE);await h.mark(DRIVE,{reason:'gc-grace',nextEligibleAt:new Date().toISOString()});const before=await h.read(DRIVE);
  await h.mark(DRIVE,{reason:'gc-grace',nextEligibleAt:new Date(Date.now()+60000).toISOString()},before);const after=await h.read(DRIVE);
  assert.equal(requestId(after),requestId(before),'rescheduling the request it read keeps that request\'s identity');assert.notEqual(field(after,'nextEligibleAt'),field(before,'nextEligibleAt'));
  await h.clear(DRIVE,after);intentCases.push('conditional reschedule keeps request identity');
}
{
  // A request records the repository it was made for, so one left from another repository can be recognized.
  const h=host();await h.mark(DRIVE,{reason:'repository-state',nextEligibleAt:new Date().toISOString(),repositoryScope:'repository-a'});
  assert.equal(field(await h.read(DRIVE),'repositoryScope'),'repository-a','a request records the repository it was made for');
  await h.mark(DRIVE,{reason:'gc-grace',nextEligibleAt:new Date().toISOString()},await h.read(DRIVE));
  assert.equal(field(await h.read(DRIVE),'repositoryScope'),'repository-a','a reschedule that names no repository keeps the recorded one');
  await h.clear(DRIVE);intentCases.push('requests record their repository');
}
{
  const h=host(),before=strictWrites;await h.mark(DRIVE,{reason:'strict',nextEligibleAt:new Date().toISOString()});await h.clear(DRIVE);
  assert.equal(strictWrites,before+2,'maintenance requests are written and cleared with strict durability');intentCases.push('strict request writes');
}
// Older payload versions are converted once by the compatibility host; the ordinary runtime rejects them.
for(const version of [1,2,3]){
  const at=new Date().toISOString(),entry:Record<string,string>={providerId:DRIVE,requestedAt:at};if(version>=2)Object.assign(entry,{nextEligibleAt:at,reason:'legacy-work'});if(version>=3)entry['repositoryScope']='actual-repository';
  await assert.rejects(backupMeta().write('repositoryMaintenancePending',{format:'study-director.repository-maintenance-pending',version,entries:[entry]},{strict:true}),/not canonical/u);intentCases.push('older payload '+version+' rejected');
}
{
  // The version gate itself: a current-shape payload that claims an older version is refused.
  const at=new Date().toISOString(),entry={providerId:DRIVE,requestedAt:at,nextEligibleAt:at,reason:'requested',repositoryScope:'',requestId:''};
  await assert.rejects(backupMeta().write('repositoryMaintenancePending',{format:'study-director.repository-maintenance-pending',version:3,entries:[entry]},{strict:true}),/not canonical/u,'only the current maintenance request version is read');
  intentCases.push('current shape with an older version rejected');
}
{
  // A converted intent carries no request identity yet; the next mark assigns one.
  const h=host(),at=new Date().toISOString();
  await backupMeta().write('repositoryMaintenancePending',{format:'study-director.repository-maintenance-pending',version:4,entries:[{providerId:DRIVE,requestedAt:at,nextEligibleAt:at,reason:'requested',repositoryScope:'',requestId:''}]},{strict:true});
  const old=await h.read(DRIVE);assert.equal(requestId(old),'');await h.mark(DRIVE,{reason:'resumed',nextEligibleAt:at},old);const current=await h.read(DRIVE);
  assert.match(requestId(current),/^[a-f0-9-]{36}$/u);assert.equal(await h.clear(DRIVE,old),'superseded');assert.equal(await h.clear(DRIVE,current),true);intentCases.push('converted intent without request identity');
}
// Requests accepted after a conditional commit must also retain their timer.
for(const path of ['adopt-complete','adopt-pending','run-complete'] as const){
  const h=host();await h.mark(DRIVE,{reason:'old',nextEligibleAt:new Date(Date.now()-1000).toISOString()});const fixture=setup(h,async()=>({gcPending:false})),serviced=await fixture.readIntent();let once=true;
  const inject=async()=>{if(once){once=false;await fixture.request('after-commit',1000);}};
  if(path==='adopt-pending'){const original=h.mark;h.mark=async(id,value,expected)=>{const result=await original(id,value,expected);if(expected!==undefined)await inject();return result;};}
  else{const original=h.clear;h.clear=async(id,expected)=>{const result=await original(id,expected);await inject();return result;};}
  const result=path==='run-complete'?await fixture.run():await fixture.adopt(path==='adopt-pending'?{gcPending:true,gcDeferred:1}:{gcPending:false},{pending:serviced});
  assert.equal(field(result,'reason'),'newer-request');assert.equal(reason(await h.read(DRIVE)),'after-commit');assert.ok(fixture.fake.pending().includes(1000),'the newer timer must survive completion or retry scheduling');fixture.clearAllScheduled();await h.clear(DRIVE);intentCases.push(path+' request after commit');
}
{
  const h=host();await h.mark(DRIVE,{reason:'canonical',nextEligibleAt:new Date().toISOString()});const valid=structuredClone(rows.get(metaKey('repositoryMaintenancePending')));
  for(const invalidId of [null,'invalid']){
    const invalid=structuredClone(valid),entry=jsonArray(field(field(invalid,'value'),'entries'))[0];assert.ok(typeof entry==='object'&&entry!==null);Reflect.set(entry,'requestId',invalidId);
    rows.set(metaKey('repositoryMaintenancePending'),invalid);await assert.rejects(h.read(DRIVE),/not canonical/u);
  }
  rows.set(metaKey('repositoryMaintenancePending'),valid);await h.clear(DRIVE);intentCases.push('noncanonical request identity rejected');
}
console.log(JSON.stringify({status:'PASS',suite:'repository-maintenance-request-fencing',cases:intentCases.length,intentCases,canonicalMetadataGateway:true,atomicTransactions:true,newerRequestsExecuted:true,restartPersistence:true},null,2));

const recoveryCases:string[]=[];
type Fixture=ReturnType<typeof setup>;
async function drain(fixture:Fixture){await settleUntil(()=>!fixture.status().running);}
for(const fault of ['read','write','commit'] as const){
  const h=host();await h.clear(DRIVE);let executions=0;const fixture=setup(h,async()=>{executions++;return {gcPending:false};});transactionFaults[fault]=true;
  assert.equal(await fixture.request('failure-cleanup',1000),false,'a request whose durable write fails is reported as not persisted');assert.equal(await h.read(DRIVE),null);assert.equal(fixture.status().intentPending,true);assert.equal(fixture.status().pending,true);assert.equal(executions,0);
  await fixture.fake.advance(300001);await drain(fixture);assert.equal(fixture.status().intentPending,true,'continued persistence failure must retain a retryable request');assert.ok(fixture.fake.pending().some(delay=>delay>=299000));assert.equal(executions,0);
  transactionFaults[fault]=false;await fixture.fake.advance(300001);await drain(fixture);assert.equal(fixture.status().intentPending,false);assert.equal(reason(await h.read(DRIVE)),'failure-cleanup');
  await fixture.fake.advance(1001);await settleUntil(()=>executions===1);await drain(fixture);assert.equal(await h.read(DRIVE),null);fixture.clearAllScheduled();recoveryCases.push('first '+fault+' failure and repeated recovery');
}
{
  const h=host();await h.clear(DRIVE);let executions=0;const fixture=setup(h,async()=>{executions++;return {gcPending:false};}),read=h.read;let unavailable=true;
  h.read=async id=>{if(unavailable)throw new Error('initial metadata read unavailable');return read(id);};assert.equal(await fixture.request('failure-cleanup',1000),false);unavailable=false;
  await h.mark(DRIVE,{reason:'gc-grace',nextEligibleAt:new Date(fixture.fake.now()+900000).toISOString(),repositoryScope:'actual-repository'});const before=await read(DRIVE);await fixture.fake.advance(300001);await drain(fixture);const renewed=await read(DRIVE);
  assert.equal(reason(renewed),reason(before));assert.equal(field(renewed,'nextEligibleAt'),field(before,'nextEligibleAt'));assert.notEqual(requestId(renewed),requestId(before),'a recovered unknown-baseline request must fence older adopted completions');
  assert.equal(await h.clear(DRIVE,before),'superseded');assert.equal(executions,0);fixture.clearAllScheduled();await h.clear(DRIVE);recoveryCases.push('unknown baseline preserves existing deadline and renews identity');
}
{
  const h=host();await h.clear(DRIVE);let executions=0;const fixture=setup(h,async()=>{executions++;return {gcPending:false};});transactionFaults.write=true;await fixture.request('failure-cleanup',1000);transactionFaults.write=false;
  await h.mark(DRIVE,{reason:'gc-grace',nextEligibleAt:new Date(fixture.fake.now()+900000).toISOString(),repositoryScope:'actual-repository'});const newer=await h.read(DRIVE);await fixture.fake.advance(300001);await drain(fixture);
  assert.deepEqual(await h.read(DRIVE),newer,'a newer durable request must win over recovery');assert.equal(fixture.status().intentPending,false);assert.equal(executions,0);fixture.clearAllScheduled();await h.clear(DRIVE);recoveryCases.push('newer durable request wins');
}
for(const when of ['before-retry','during-read'] as const){
  const h=host();await h.clear(DRIVE);let executions=0;const fixture=setup(h,async()=>{executions++;return {gcPending:false};});transactionFaults.write=true;await fixture.request('failure-cleanup',1000);transactionFaults.write=false;
  if(when==='before-retry')fixture.setScope('another-repository');else{const read=h.read;h.read=async id=>{const result=await read(id);fixture.setScope('another-repository');return result;};}
  await fixture.fake.advance(300001);await drain(fixture);assert.equal(await h.read(DRIVE),null);assert.equal(executions,0);assert.equal(fixture.status().intentPending,false);fixture.clearAllScheduled();recoveryCases.push('repository switch '+when+' discards stale request');
}
{
  const h=host();await h.clear(DRIVE);let executions=0;const fixture=setup(h,async()=>{executions++;return {gcPending:false};});transactionFaults.write=true;await fixture.request('failure-cleanup',1000);transactionFaults.write=false;
  const held=fixture.suspend('foreground');assert.equal(fixture.status().intentPending,true);await fixture.fake.advance(300001);assert.equal(executions,0);assert.equal(await h.read(DRIVE),null);
  fixture.resume(held);fixture.schedule(1000,'retry');await fixture.fake.advance(1001);await drain(fixture);await fixture.fake.advance(1001);await settleUntil(()=>executions===1);await drain(fixture);assert.equal(await h.read(DRIVE),null);fixture.clearAllScheduled();
  recoveryCases.push('foreground suspension retains request and resumes');
}
{
  const h=host();await h.mark(DRIVE,{reason:'repository-state',nextEligibleAt:new Date().toISOString(),repositoryScope:'actual-repository'});let release:()=>void=()=>{},entered=false;const gate=new Promise<void>(resolve=>{release=resolve;});
  const fixture=setup(h,async()=>{entered=true;await gate;return {gcPending:false};});const older=fixture.run();await settleUntil(()=>entered);transactionFaults.write=true;assert.equal(await fixture.request('failure-cleanup',1000),false);transactionFaults.write=false;release();
  assert.equal(field(await older,'reason'),'newer-request');assert.equal(fixture.status().intentPending,true);await fixture.fake.advance(300001);await drain(fixture);assert.equal(reason(await h.read(DRIVE)),'failure-cleanup');
  await fixture.fake.advance(1001);await drain(fixture);assert.equal(await h.read(DRIVE),null);fixture.clearAllScheduled();recoveryCases.push('old completion cannot retire failed new request');
}
console.log(JSON.stringify({status:'PASS',suite:'repository-maintenance-first-intent-recovery',cases:recoveryCases.length,recoveryCases,canonicalHostAndMetadata:true},null,2));

// The maintenance host's shared background gate and daily upkeep job, driven
// against fake data and foreground owners.
const Lifecycle=module('operation-lifecycle');
type ForegroundOwner='mutation'|'attachmentIngest'|'exports'|'backupController'|'providers';
type Gate={owned:boolean;initialized:boolean;reset:boolean;busy:Partial<Record<ForegroundOwner,'busy'|'throws'>>;result:Readonly<Record<string,unknown>>};
type Timers=Readonly<{now():number;setTimeout(callback:()=>void,delay:number):number;clearTimeout(id:number):void}>;
const gate=(overrides:Partial<Gate>={}):Gate=>({owned:true,initialized:true,reset:false,busy:{},result:freeze({status:'completed'}),...overrides});
function backgroundHost(state:Gate,timers:Timers){
  const calls:{runs:number;purges:number;cleanups:number[];traces:string[];wakes:string[]}={runs:0,purges:0,cleanups:[],traces:[],wakes:[]};
  const owner=(name:ForegroundOwner)=>freeze({status:()=>{const busy=state.busy[name];if(busy==='throws')throw new Error('foreground status unavailable');return freeze({busy:busy==='busy',active:busy==='busy'});}});
  const controller=method(MaintenanceHost,'createBackground')(freeze({
    lifecycle:Lifecycle,environment:timers,
    authority:freeze({canMutate:()=>state.owned,fullyInitialized:()=>state.initialized,storageResetUnresolved:()=>state.reset,unsupportedDataHeld:()=>false}),
    foreground:freeze({pwaReserved:()=>false,mutation:owner('mutation'),attachmentIngest:owner('attachmentIngest'),exports:owner('exports'),backupController:owner('backupController'),providers:owner('providers')}),
    data:freeze({maintenance:freeze({run:async()=>{calls.runs++;return state.result;},status:()=>freeze({})}),notes:freeze({purgeExpiredTrash:()=>{calls.purges++;return 0;}})}),
    diagnostics:freeze({capture(){},start:(name:string)=>{calls.traces.push(name);return 'trace';},mark(){},finish(){},fail(){}}),
    backgroundOwners:()=>freeze([freeze(['observer',freeze({wake:(trigger:string)=>{calls.wakes.push(trigger);}})])]),
    scheduleAssetMaintenance:(delay:number)=>{calls.cleanups.push(delay);return true;},
    intervals:freeze({maintenanceMs:86400000,failureRetryMs:300000,assetCleanupDelayMs:5000,foregroundRecheckMs:15000})
  }));
  const job=field(controller,'job');
  return {calls,
    blocker:(options?:Readonly<{housekeeping:boolean}>)=>jsonString(method(controller,'backgroundBlocker')(options)),
    upkeepBlocker:()=>jsonString(method(controller,'upkeepBlocker')()),
    install:()=>method(controller,'install')(),wake:(trigger:string)=>method(controller,'wake')(trigger),
    run:async(trigger:string)=>jsonRecord(await method(job,'run')(trigger)),
    waitForClosedTabLease:async(canMutate:()=>boolean,foreignActive:()=>boolean)=>method(controller,'waitForClosedTabLease')(freeze({canMutate}),freeze({foreignActive}))};
}
const gateCases:string[]=[];
{
  const state=gate(),host=backgroundHost(state,clock());
  assert.equal(host.blocker(),'','an initialized tab that holds write ownership may run background work');
  state.owned=false;assert.equal(host.blocker(),'awaiting-control','a tab without write ownership runs no background work');state.owned=true;
  state.initialized=false;assert.equal(host.blocker(),'startup','background work waits until start-up has finished');state.initialized=true;
  state.reset=true;assert.equal(host.blocker(),'storage-reset','housekeeping waits while a browser-data clear is unresolved');
  assert.equal(host.blocker(freeze({housekeeping:false})),'','work that is not housekeeping is not held by an unresolved clear');
  gateCases.push('shared background gate');
}
{
  // Canonical data maintenance uses the shared gate but is not housekeeping.
  const state=gate({owned:false}),host=backgroundHost(state,clock());
  const denied=await host.run('unowned');assert.equal(host.calls.runs,0,'canonical maintenance does not run in a tab without write ownership');assert.equal(denied['reason'],'awaiting-control');
  state.owned=true;state.reset=true;await host.run('during-clear');assert.equal(host.calls.runs,1,'canonical maintenance still runs while a browser-data clear is unresolved');
  gateCases.push('canonical maintenance gate');
}
for(const name of ['mutation','attachmentIngest','exports','backupController','providers'] as const){
  const host=backgroundHost(gate({busy:{[name]:'busy'}}),clock());
  assert.equal(host.upkeepBlocker(),'foreground-busy',`local upkeep yields while ${name} is busy`);
  await host.run('busy');assert.equal(host.calls.runs,0,`maintenance does not run while ${name} is busy`);
  gateCases.push('yields to '+name);
}
{
  const host=backgroundHost(gate({busy:{providers:'throws'}}),clock());
  assert.equal(host.upkeepBlocker(),'foreground-busy','a foreground status that cannot be read holds local upkeep');
  gateCases.push('unreadable foreground status holds upkeep');
}
{
  // Completed daily upkeep empties expired Recently deleted notes, then sweeps
  // unused attachments, and comes back a day later.
  const timers=clock(),host=backgroundHost(gate(),timers);
  assert.equal((await host.run('daily'))['status'],'completed');
  assert.deepEqual(host.calls.traces,['data-maintenance'],'each run is traced as data maintenance in diagnostics');
  assert.equal(host.calls.purges,1,'completed upkeep empties expired Recently deleted notes');
  assert.deepEqual(host.calls.cleanups,[5000],'completed upkeep schedules the unused-attachment sweep');
  assert.deepEqual(timers.pending(),[86400000],'the next daily upkeep is a day later');
  gateCases.push('completed upkeep');
}
{
  const hour=60*60*1000,timers=clock(),host=backgroundHost(gate({result:freeze({status:'skipped',reason:'recent',lastRun:new Date(timers.now()-hour).toISOString()})}),timers);
  await host.run('recent');assert.deepEqual(timers.pending(),[86400000-hour],'a recent run waits for the rest of the day');
  gateCases.push('recent run');
}
for(const result of [freeze({status:'failed'}),freeze({status:'skipped',reason:'indexeddb-unavailable'})]){
  const timers=clock(),host=backgroundHost(gate({result}),timers);
  await host.run('failure');assert.deepEqual(timers.pending(),[300000],'failed or unavailable upkeep retries after the failure interval');
  gateCases.push('retry after '+JSON.stringify(result));
}
{
  const host=backgroundHost(gate(),clock());
  host.install();assert.deepEqual(host.calls.wakes,[],'installing background owners does not wake them');
  host.wake('ownership');assert.deepEqual(host.calls.wakes,['ownership'],'a wake reaches each installed owner');
  gateCases.push('owner installation');
}
// An app killed while a sync applied changes leaves an interrupted-step
// journal and its write lease (at most 20 s). Reopened at once, start-up
// recovery waits for that closed page's lease to end instead of locking the
// app until a reload; a live owner elsewhere, or a lease that never ends,
// still leaves recovery to its fail-closed path.
{
  const run=async({owner=true,foreignPolls=0}={})=>{
    let polls=0,waits=0;
    const timers:Timers=freeze({now:()=>0,setTimeout:(callback:()=>void)=>{waits++;callback();return waits;},clearTimeout:()=>{}});
    const ended=await backgroundHost(gate(),timers).waitForClosedTabLease(()=>owner,()=>polls++<foreignPolls);return {ended,waits};
  };
  assert.deepEqual(await run({foreignPolls:3}),{ended:true,waits:3},'a closed page\'s lease: start-up waits until it ends, then recovers');
  assert.deepEqual(await run({foreignPolls:0}),{ended:true,waits:0},'no lease: no wait');
  const stuck=await run({foreignPolls:1000});assert.equal(stuck.ended,false,'a lease that never ends is not waited for forever');assert.equal(stuck.waits,100,'at most 25 s');
  assert.equal((await run({owner:false,foreignPolls:3})).waits,0,'without control this tab does not wait: recovery reports it');
  gateCases.push('closed-tab lease wait');
}
console.log(JSON.stringify({status:'PASS',suite:'background-maintenance-gates',cases:gateCases.length,gateCases},null,2));
