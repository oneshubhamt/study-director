import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import {registeredExports,method} from '../registered-exports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import {errorCode,errorMessage} from '../repository-safety-ports.mts';
import vm from 'node:vm';

for(const file of ['source/core/internal.ts','source/core/managed-recovery.ts'])vm.runInThisContext(readScript(file),{filename:file});
const module=registeredExports(globalThis,'managed-recovery');
const freeze=Object.freeze;
const CHECKPOINT='cp_'+'a'.repeat(32);

type HarnessOptions={revision?:string;kind?:string;failSuspend?:boolean;failResume?:boolean;failSettle?:boolean;failRebuild?:boolean;failSafety?:boolean;failApply?:boolean;failPresent?:boolean;cancelled?:boolean;changeDuringSafety?:boolean;beforeMutation?:()=>void;safety?:Record<string,unknown>};
function harness(options:HarnessOptions={}){
  const events:string[]=[],diagnostics:{scope:string;message:string;severity?:string;level?:string}[]=[],settles:unknown[]=[];
  let suspended=0,activeLock=false,revision=options.revision??'2026-09-20T12:00:00.000Z';
  const raw=method(module,'createCoordinator')(freeze({
    automaticBackup:freeze({
      suspend:async (reason:string)=>{events.push(`suspend:${reason}`);suspended+=1;if(options.failSuspend)throw new Error('suspend failed');return freeze({token:'s1'});},
      resume:async (token:{token:string})=>{events.push(`resume:${token.token}`);suspended-=1;if(options.failResume)throw new Error('resume failed');return true;}
    }),
    diagnostics:freeze({capture:(scope:string,error:unknown,severity:string)=>diagnostics.push(freeze({scope,message:errorMessage(error),severity})),mark:(phase:string,_details:unknown)=>diagnostics.push(freeze({scope:'phase',message:phase,level:'info'}))}),
    lifecycle:freeze({
      settle:async(kind:string,phase?:unknown)=>{events.push(`settle:${kind}`);if(phase)settles.push(phase);if(options.failSettle)throw new Error('settle failed');},
      quiesce:async <T,>(operation:()=>T|Promise<T>)=>{events.push('quiesce:enter');try{return await operation();}finally{events.push('quiesce:exit');}},
      rebuild:async (kind:string)=>{events.push(`rebuild:${kind}`);if(options.failRebuild)throw new Error('rebuild failed');},
      revision:()=>revision
    }),
    mutation:freeze({run:async <T,>(name:string,operation:()=>T|Promise<T>)=>{assert.equal(name,'managed-recovery');assert.equal(activeLock,false);activeLock=true;events.push('mutation:enter');try{options.beforeMutation?.();return await operation();}finally{events.push('mutation:exit');activeLock=false;}}})
  }));
  const coordinator={execute:async(spec:unknown)=>{const result=jsonObject(await method(raw,'execute')(spec)),recovery=jsonObject(result['managedRecovery']),present=jsonObject(recovery['present']);return {cancelled:result['cancelled'],managedRecovery:{safety:jsonObject(recovery['safety']),present:{status:present['status'],reason:present['reason']}}};},status:()=>jsonObject(method(raw,'status')())};
  let persisted='original local data';
  const spec=freeze({
    kind:options.kind||'restore-version',label:'Device Folder',
    createSafety:async()=>{events.push('safety');if(options.failSafety)throw new Error('safety failed');const value=freeze({verified:true,checkpointId:CHECKPOINT,sourceRevision:revision,...options.safety});if(options.changeDuringSafety)revision='2026-09-20T12:05:00.000Z';return value;},
    apply:async()=>{events.push('apply');if(options.failApply)throw new Error('apply failed');if(!options.cancelled)persisted='restored local data';return options.cancelled?freeze({cancelled:true}):freeze({cancelled:false,value:'restored'});},
    publishPresent:async()=>{events.push('present');if(options.failPresent)throw new Error('present failed');return freeze({status:'completed',checkpointId:'cp_'+'b'.repeat(32)});}
  });
  return {coordinator,spec,events,diagnostics,settles,state:()=>freeze({suspended,activeLock}),readPersisted:()=>persisted};
}

{
  const h=harness();
  const result=await h.coordinator.execute(h.spec);
  assert.equal(result.cancelled,false);
  assert.equal(result.managedRecovery.safety['checkpointId'],CHECKPOINT);
  assert.equal(result.managedRecovery.present.status,'completed');
  assert.deepEqual(h.state(),{suspended:0,activeLock:false},'managed recovery releases its suspension and mutation lock');
  assert.deepEqual(h.events,['mutation:enter','suspend:restore-version','quiesce:enter','settle:restore-version','quiesce:exit','safety','quiesce:enter','settle:restore-version','apply','rebuild:restore-version','quiesce:exit','present','mutation:exit','resume:s1']);
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
  assert.equal(h.coordinator.status()['active'],false);
}

{
  const h=harness({failSafety:true});
  await assert.rejects(()=>h.coordinator.execute(h.spec),/safety failed/);
  assert.equal(h.events.includes('apply'),false,'Local mutation must not begin before the protected safety checkpoint is verified.');assert.equal(h.readPersisted(),'original local data');
  assert.deepEqual(h.state(),{suspended:0,activeLock:false},'a failed safety publication releases the hold');
  assert.deepEqual(h.events,['mutation:enter','suspend:restore-version','quiesce:enter','settle:restore-version','quiesce:exit','safety','mutation:exit','resume:s1']);
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}

// A safety version that is not verified, or names no real checkpoint or
// source revision, stops the recovery before local data changes.
for(const safety of [{verified:false},{checkpointId:'cp_short'},{sourceRevision:'not a time'},{verified:false,skipped:'local-empty'},{verified:false,skipped:'unknown'}]){
  const h=harness({safety});
  await assert.rejects(()=>h.coordinator.execute(h.spec),/could not verify the Before restore safety version in Device Folder/,JSON.stringify(safety));
  assert.equal(h.events.includes('apply'),false,`an unverified safety version (${JSON.stringify(safety)}) never lets the restore apply`);
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}

// An initially empty device is rechecked at final quiescence.
{
  const h=harness({revision:''});
  let checks=0;
  const spec=freeze({...h.spec,createSafety:async()=>freeze({verified:false,skipped:'local-empty'}),verifyEmpty:async()=>{checks++;return true;}});
  const result=await h.coordinator.execute(spec);
  assert.equal(result.managedRecovery.safety['skipped'],'local-empty');
  assert.equal(checks,1,'empty state is rechecked before applying');
  assert.equal(h.events.includes('apply'),true);
}
for(const proof of [async()=>false,async()=>null,async()=>{throw new Error('unavailable local state');}]){
  const h=harness(),spec=freeze({...h.spec,createSafety:async()=>freeze({verified:false,skipped:'local-empty'}),verifyEmpty:proof});
  await assert.rejects(()=>h.coordinator.execute(spec),/Local data changed|unavailable local state/);
  assert.equal(h.events.includes('apply'),false);
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}
{
  const h=harness({revision:'',changeDuringSafety:true,safety:{verified:false,skipped:'local-empty'}});
  await assert.rejects(()=>h.coordinator.execute(freeze({...h.spec,verifyEmpty:async()=>true})),error=>errorCode(error)==='STUDY_DIRECTOR_RECOVERY_STALE_SAFETY');
  assert.equal(h.events.includes('apply'),false);
}
{
  const h=harness();
  await assert.rejects(()=>h.coordinator.execute(freeze({...h.spec,verifyEmpty:false})),/Managed recovery callbacks/);
  const result=await h.coordinator.execute(freeze({...h.spec,verifyEmpty:async()=>{throw Error('unexpected emptiness check');}}));
  assert.equal(result.managedRecovery.safety['verified'],true);
}

// Local data that changes while the safety version is made is not in it: the
// recovery stops before applying, so the change is never lost.
{
  const h=harness({changeDuringSafety:true});
  await assert.rejects(()=>h.coordinator.execute(h.spec),error=>errorCode(error)==='STUDY_DIRECTOR_RECOVERY_STALE_SAFETY');
  assert.equal(h.events.includes('apply'),false,'a change made during the safety backup stops the restore');
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}

{
  const h=harness({failApply:true});
  await assert.rejects(()=>h.coordinator.execute(h.spec),/apply failed/);
  assert.equal(h.events.includes('present'),false,'A failed restore must not publish a false post-operation present.');
  assert.deepEqual(h.events,['mutation:enter','suspend:restore-version','quiesce:enter','settle:restore-version','quiesce:exit','safety','quiesce:enter','settle:restore-version','apply','quiesce:exit','mutation:exit','resume:s1']);
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}

{
  const h=harness({failPresent:true});
  const result=await h.coordinator.execute(h.spec).catch((error:unknown)=>assert.fail(`a failed post-operation backup must not fail the verified recovery: ${String(error)}`));
  assert.equal(result.managedRecovery.present.status,'pending','Post-operation repository failure must not undo an already verified local restore.');
  assert.match(jsonString(result.managedRecovery.present.reason),/present failed/);
  assert.equal(h.diagnostics.some(row=>row.scope==='managed-recovery.publish-present'),true);assert.equal(h.readPersisted(),'restored local data','failed publication cannot roll back committed local recovery');
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}

{
  const h=harness({cancelled:true,kind:'bring-in'});
  const result=await h.coordinator.execute(h.spec);
  assert.equal(result.cancelled,true);
  assert.equal(result.managedRecovery.present.status,'skipped');
  assert.equal(h.events.includes('rebuild:bring-in'),false);
  assert.equal(h.events.includes('present'),false);
  assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}

{
  const h=harness({failResume:true});
  const result=await h.coordinator.execute(h.spec);
  assert.equal(result.managedRecovery.present.status,'completed');
  assert.equal(h.diagnostics.some(row=>row.scope==='managed-recovery.resume-automatic-backup'),true,'Resume failures must be surfaced diagnostically rather than masking a completed restore.');
  assert.equal(h.coordinator.status()['active'],false);
}

// The final settlement tells the host whether the operation keeps today's
// session, so it does not rewrite a session the safety backup already holds.
{
  const h=harness({kind:'bring-in'});
  await h.coordinator.execute(h.spec);
  assert.deepEqual(h.settles,[{phase:'final',keepsActiveSession:false}],'only the final settlement carries the phase');
  const kept=harness({kind:'bring-in'});
  await kept.coordinator.execute(Object.freeze({...kept.spec,keepsActiveSession:true}));
  assert.deepEqual(kept.settles,[{phase:'final',keepsActiveSession:true}]);
  await assert.rejects(()=>kept.coordinator.execute(Object.freeze({...kept.spec,unexpected:true})),/Managed recovery operation/,'unknown operation fields are still rejected');
}

{
  const h=harness();
  const held=Object.freeze({...h.spec,apply:async()=>{h.events.push('apply');await new Promise(resolve=>setTimeout(resolve,15));return freeze({cancelled:false});}});
  const first=h.coordinator.execute(held);
  await new Promise(resolve=>setTimeout(resolve,1));
  await assert.rejects(()=>h.coordinator.execute(h.spec),/already running/,'Managed recovery must be single-flight even before provider-specific logic is considered.');
  await first;
}

console.log(JSON.stringify({status:'PASS',suite:'managed-recovery-coordinator',orderedTransaction:true,verifiedSafetyBeforeMutation:true,automaticBackupSuspension:true,restoreFailureResumes:true,publishFailureDegradesToPending:true,cancellationSkipsPostPublish:true,singleFlight:true},null,2));

// A delayed lease must not adopt an earlier request after its owner changed.
{
  let revision=1;const h=harness({beforeMutation:()=>{revision++;}}),origin=revision;
  await assert.rejects(h.coordinator.execute(freeze({...h.spec,assertRequest:()=>{if(revision!==origin)throw Error('request owner changed');}})),/request owner changed/);
  assert.deepEqual(h.events,['mutation:enter','mutation:exit']);assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}
// Losing the request during external safety preparation must not apply local changes.
{
  let revision=1;const h=harness(),origin=revision;
  const spec=freeze({...h.spec,assertRequest:()=>{if(revision!==origin)throw Error('request owner changed');},createSafety:async()=>{const proof=await h.spec.createSafety();revision++;return proof;}});
  await assert.rejects(h.coordinator.execute(spec),/request owner changed/);assert.equal(h.events.includes('apply'),false);assert.deepEqual(h.state(),{suspended:0,activeLock:false});
}
