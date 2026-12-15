import {readScript} from '../../../build/source-script.mts';
import {createBackupPresentation} from '../backup-presentation.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {method,registeredExports} from '../registered-exports.mts';
import {bool,field} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import {jsonArray,jsonString} from './read-verification.mts';
import {nextTurn} from '../async-tools.mts';

// The recovery host and managed recovery run for real; providers, storage and
// the page are fakes whose calls the scenarios read back. Their types reach the
// browser-only presentation types, so results cross as unknown and are read here.
for(const file of ['source/core/internal.ts','source/core/managed-recovery.ts','source/core/backup-recovery-host.ts'])vm.runInThisContext(readScript(file),{filename:file});
const ManagedRecovery=registeredExports(globalThis,'managed-recovery');
const BackupRecoveryHost=registeredExports(globalThis,'backup-recovery-host');
const freeze=Object.freeze;
const CHECKPOINT=(value:string)=>'cp_'+value.repeat(32);

type Location=Readonly<{sourceId:string;sourceLabel:string;checkpointId:string;exportedAt:string;tier:string;encrypted:boolean;attachmentsMissing?:number;safetyCheckpointId?:string}>;
type Entry=Readonly<{logicalId:string;logicalFingerprint:string;exportedAt:string;counts:Readonly<Record<string,number>>|null;origin?:string;unreadable?:true;locked?:true;location:Location}>;
type History=Readonly<{available:boolean;reason?:string;sourceId?:string;sourceLabel?:string;entries?:readonly Entry[]}>;
type Outcome=Readonly<{ok:boolean;reason?:string;error?:Error}>;
type Choose=Readonly<{cancelLabel:string;choices:string[];details:string[]}>;
type FakeNode={
  dataset:Record<string,string>;attributes:Record<string,string>;hidden:boolean;textContent:string;className:string;open:boolean;disabled?:boolean;children:FakeNode[];
  classList:{add(...names:string[]):void;contains(name:string):boolean};
  setAttribute(name:string,value:unknown):void;append(...items:FakeNode[]):void;appendChild(item:FakeNode):void;replaceChildren(...items:FakeNode[]):void;showModal():void;close():void;
};
type Button={dataset:Record<string,string>};

const events:string[]=[],statuses:unknown[]=[],diagnostics:Readonly<{scope:string;message:string;level:unknown}>[]=[];
let storedPending:unknown=null,storageReadError:Error|null=null,providerBringInResult:Outcome=freeze({ok:true}),chooseMode='replace',restoredCheckpoint='',restoredConfirmed=false,suspended=0,cancelImportCalls=0,deviceCancelCalls=0,providerCancelCalls=0,lastProviderCancelId='';
let deletionResults:unknown[]=[];
let attachmentsBusy=false,notesFailure:Readonly<{failed:boolean;message:string}>|null=null,backgroundSettled:Promise<void>|null=null;
const attachmentSettlementOptions:unknown[]=[],suspensions:[string,boolean][]=[];
let providerRestoreImpl:(id:string,options:unknown)=>Promise<unknown>=async()=>freeze({ok:true});
let driveConnected=false,noteVersionsImpl:(id:string,noteId:string,options:unknown)=>Promise<unknown>=async()=>freeze({available:true,entries:freeze([])}),lastProviderBringIn:unknown=null;
let deviceRestoreFailure:Error|null=null,removalOriginRevision=0,changeRemovalOrigin=false,changeRecoveryOrigin=false;const removedVersions:[string,string][]=[];
let deviceHistoryReads=0,providerHistoryReads=0,providerBringInCheckpoint='',lastUseBackupOptions:Choose|null=null,deviceCombineResult:Outcome=freeze({ok:true}),lastDeviceCombine:unknown=null,deviceConnected=true,sessionBlocking=false;
const providerHooks:{recovery:unknown;pending:unknown}={recovery:null,pending:null};
const deviceEntry:Entry=freeze({logicalId:'state_'+'a'.repeat(64),logicalFingerprint:'a'.repeat(64),exportedAt:'2026-09-20T12:00:00.000Z',counts:freeze({dailyRecord:2,note:1}),location:freeze({sourceId:'device-folder',sourceLabel:'Device Folder',checkpointId:CHECKPOINT('a'),exportedAt:'2026-09-20T12:00:00.000Z',tier:'latest',encrypted:false})});
const driveEntry:Entry=freeze({logicalId:'state_'+'b'.repeat(64),logicalFingerprint:'b'.repeat(64),exportedAt:'2026-09-20T11:00:00.000Z',counts:freeze({dailyRecord:1,note:1}),location:freeze({sourceId:'google-drive',sourceLabel:'Google Drive',checkpointId:CHECKPOINT('b'),exportedAt:'2026-09-20T11:00:00.000Z',tier:'latest',encrypted:false})});
let deviceHistory:History=freeze({available:true,sourceId:'device-folder',sourceLabel:'Device Folder',entries:freeze([deviceEntry])});
const driveHistory:History=freeze({available:true,sourceId:'google-drive',sourceLabel:'Google Drive',entries:freeze([driveEntry])});let driveHistoryNow:History=driveHistory;

function node():FakeNode{
  const made:FakeNode={dataset:{},attributes:{},hidden:false,textContent:'',className:'',open:false,children:[],
    classList:{add:(...names)=>{made.className=[...new Set([...made.className.split(/\s+/u).filter(Boolean),...names])].join(' ');},contains:name=>made.className.split(/\s+/u).includes(name)},
    setAttribute(name,value){made.attributes[name]=String(value);},append(...items){made.children.push(...items);},appendChild(item){made.children.push(item);},replaceChildren(...items){made.children=[...items];},showModal(){made.open=true;},close(){made.open=false;}};
  return made;
}
const nodes=new Map(['managed-version-history','managed-version-history-kicker','managed-version-history-title','managed-version-history-copy','managed-version-history-progress','managed-version-history-progress-stage','managed-version-history-progress-detail','managed-version-history-list','managed-version-history-status','cancel-backup-import'].map(id=>[id,node()]));
const element=(id:string)=>required(nodes.get(id));
// A rendered card's descendant by child index, as the dialog lays it out.
const at=(from:FakeNode,...path:number[])=>path.reduce((current,index)=>required(current.children[index]),from);
const document={getElementById:(id:string)=>nodes.get(id)||null,createElement:()=>node()};
const plan:{input:string|null;cached:string|null;persisted:string|null;stored:string|null;writable:boolean;saves:boolean[]}={input:null,cached:'',persisted:'',stored:'',writable:true,saves:[]};
// Today's session: every write commits a new revision and moves the source revision.
const session={tasks:false,revision:0,writes:0,source:'2026-09-20T12:00:00.000Z'};

// As the page reports it: a thrown value's message, or the value itself.
function errorText(error:unknown){const message=field(error,'message');return message?String(message):String(error);}
function chooseOptions(options:unknown):Choose{
  return {cancelLabel:jsonString(field(options,'cancelLabel')),choices:jsonArray(field(options,'choices')).map(choice=>jsonString(field(choice,'value'))),details:jsonArray(field(options,'details')).map(jsonString)};
}
// Exact readers for what crosses back from the VM: a different shape fails here.
function optional<T>(value:unknown,read:(raw:unknown)=>T):T|undefined{return value===undefined?undefined:read(value);}
function numberValue(value:unknown):number{if(typeof value!=='number')throw new TypeError('Expected number');return value;}
type Presented=Readonly<{operationId:string;lifecycle:string;active:boolean;message:string}>;
const presentedEvent=(value:unknown):Presented=>freeze({operationId:jsonString(field(value,'operationId')),lifecycle:jsonString(field(value,'lifecycle')),active:bool(field(value,'active')),message:jsonString(field(value,'message'))});
type HistoryStatus=Readonly<{busy:boolean;progress:Readonly<{current:number|undefined;message:string}>|null;statusMessage:string;entries:readonly unknown[]}>;
function historyStatusValue(value:unknown):HistoryStatus{
  const progress=field(value,'progress');
  return freeze({busy:bool(field(value,'busy')),progress:progress===null?null:freeze({current:optional(field(progress,'current'),numberValue),message:jsonString(field(progress,'message'))}),statusMessage:jsonString(field(field(value,'status'),'message')),entries:jsonArray(field(value,'entries'))});
}
// What the host asked a location to bring in: a version, or one note of it.
type BringIn=Readonly<{checkpointId:string;note:string|undefined;confirmed:boolean|undefined;missingOnly:boolean|undefined}>;
const bringInRequest=(value:unknown):BringIn=>freeze({checkpointId:jsonString(field(value,'checkpointId')),note:optional(field(value,'note'),jsonString),confirmed:optional(field(value,'confirmed'),bool),missingOnly:optional(field(value,'missingOnly'),bool)});
const recoveryOk=(value:unknown)=>bool(field(value,'ok'));
function progressCallback(options:unknown){const callback=field(options,'onProgress');return typeof callback==='function'?(value:unknown)=>{Reflect.apply(callback,undefined,[value]);}:null;}
function abortSignal(options:unknown){const signal=field(options,'signal');return signal instanceof AbortSignal?signal:null;}

const rawHost=method(BackupRecoveryHost,'createHost')(freeze({presentation:createBackupPresentation(),
  cancellation:freeze({cancelImport:()=>{cancelImportCalls+=1;return true;}}),
  diagnostics:freeze({capture:(scope:string,error:unknown,level:unknown)=>diagnostics.push(freeze({scope,message:errorText(error),level})),mark:()=>false}),
  document,
  interactions:freeze({choose:async(options:unknown)=>{
    const title=jsonString(field(options,'title'));events.push(`choose:${title}`);
    if(title==='Use this version'){lastUseBackupOptions=chooseOptions(options);if(changeRecoveryOrigin)removalOriginRevision++;return chooseMode;}
    if(title==='Remove safety version?'||title==='Remove this version?'){if(changeRemovalOrigin)removalOriginRevision++;return 'remove';}
    return null;
  }}),
  lifecycle:freeze({
    activeSessionIssue:()=>'',activeSessionLoad:async()=>freeze({ok:true,value:session.tasks?freeze({revision:session.revision}):null,error:null,storage:freeze({idb:true})}),activeSessionSettled:async()=>{events.push('active-settled');return true;},
    attachmentBusy:()=>attachmentsBusy,canonicalPlanDraft:async()=>plan.stored,deletionRecoveryFlush:async()=>{events.push('deletion-flush');const value:unknown=deletionResults.length?deletionResults.shift():true;if(value instanceof Error)throw value;return value;},
    flushNotes:async()=>{events.push('notes-flush');return true;},flushPlanDraft:async()=>{events.push('plan-flush');return true;},hasTasks:()=>session.tasks,noteFailure:()=>notesFailure,
    planDraft:()=>plan.cached,planInputValue:()=>plan.input,quiesce:async(operation:()=>Promise<unknown>)=>{events.push('quiesce-enter');try{return await operation();}finally{events.push('quiesce-exit');}},
    // Mirrors PlanData: the write is skipped when the page believes storage already holds it.
    savePlanDraft:async(options:unknown={})=>{const force=field(options,'force')===true;plan.saves.push(force);if(force||plan.persisted!==plan.input){if(plan.writable)plan.stored=plan.input;plan.persisted=plan.input;}plan.cached=plan.input;return true;},
    settleAttachmentWriters:async(options:unknown)=>{attachmentSettlementOptions.push(options);events.push('attachments-settle');return true;},settlePlan:async()=>{events.push('plan-settle');return true;},
    writeLiveDraft:async()=>{session.writes+=1;session.revision+=1;session.source=new Date(Date.parse('2026-09-20T12:00:00.000Z')+session.revision*1000).toISOString();return freeze({ok:true,value:freeze({revision:session.revision}),storage:freeze({idb:true})});}
  }),
  managedRecovery:freeze({createCoordinator:(input:unknown)=>method(ManagedRecovery,'createCoordinator')(input)}),
  mutation:freeze({run:async(kind:string,operation:()=>Promise<unknown>)=>{events.push(`mutation:${kind}`);return operation();},captureOrigin:()=>{const revision=removalOriginRevision;return ()=>{if(revision!==removalOriginRevision)throw new Error('QA removal origin changed');};}}),
  // Every location, the Device Folder included, is reached through the engine.
  providers:freeze({
    bringInRepositoryProvider:async(id:string,options:unknown)=>{
      if(id==='device-folder'){events.push(`device-combine:${jsonString(field(options,'checkpointId'))}`);lastDeviceCombine=options;return deviceCombineResult;}
      providerBringInCheckpoint=jsonString(field(options,'checkpointId'));lastProviderBringIn=options;events.push(`bring-in:${id}`);return providerBringInResult;
    },
    cancelForeground:(_reason:unknown,id:unknown)=>{if(id==='device-folder')deviceCancelCalls+=1;else providerCancelCalls+=1;lastProviderCancelId=typeof id==='string'?id:'';return true;},
    configureManagedRecovery:(config:unknown)=>{providerHooks.recovery=config;return true;},
    configurePendingBackupRetry:(config:unknown)=>{providerHooks.pending=config;return true;},
    history:async(id:string)=>{if(id==='device-folder'){deviceHistoryReads+=1;return deviceHistory;}providerHistoryReads+=1;assert.equal(id,'google-drive');return driveHistoryNow;},
    list:()=>freeze([freeze({id:'google-drive',label:'Google Drive',shared:true,connected:driveConnected}),freeze({id:'device-folder',label:'Device Folder',connected:deviceConnected})]),
    noteVersions:(id:string,noteId:string,options:unknown)=>noteVersionsImpl(id,noteId,options),
    removeRepositoryProviderVersion:async(id:string,checkpointId:string,assertOrigin:()=>void)=>{assertOrigin();removedVersions.push([id,checkpointId]);return freeze({removed:true,entries:freeze([])});},
    restoreRepositoryProviderVersion:async(id:string,options:unknown)=>{
      if(id==='device-folder'&&deviceRestoreFailure){const error=deviceRestoreFailure;deviceRestoreFailure=null;throw error;}
      if(id==='device-folder'){restoredCheckpoint=jsonString(field(options,'checkpointId'));restoredConfirmed=field(options,'confirmed')===true;events.push(`restore:${restoredCheckpoint}`);return freeze({ok:true});}
      return providerRestoreImpl(id,options);
    },
    suspendBackground:(reason:unknown,options:unknown)=>{suspensions.push([String(reason),field(options,'preserveManagedSync')===true]);suspended+=1;events.push('suspend');let released=false;return freeze({settled:backgroundSettled||Promise.resolve(),release:()=>{if(released)return false;released=true;suspended-=1;events.push('resume');return true;}});}
  }),
  session:freeze({hasBlocking:()=>sessionBlocking}),
  sourceRevision:()=>session.source,
  storage:freeze({read:async()=>{if(storageReadError)throw storageReadError;return storedPending;},remove:async()=>{storedPending=null;return true;},write:async(value:unknown)=>{storedPending=value;return true;}}),
  view:freeze({deviceName:(id:string)=>id==='inst_iphone_safari_mve00000_abcdef01'?'iPhone · Safari':'',invalidateAttachments:()=>events.push('invalidate-attachments'),refreshCore:()=>events.push('refresh-core'),refreshNotes:()=>events.push('refresh-notes'),refreshReview:()=>events.push('refresh-review'),renderLibrary:()=>events.push('render-library'),setStatus:(id:string,message:string,ok=true)=>{statuses.push(freeze({id,message,ok}));return true;}})
}));
const rawHistory=field(rawHost,'history');
type Click=Readonly<{target:{closest:()=>unknown}}>;
const click=(target:unknown):Click=>freeze({target:{closest:()=>target}});
const historyStatus=()=>historyStatusValue(method(rawHistory,'status')());
const host={
  format:field(rawHost,'format'),
  historyOfStatus:()=>historyStatusValue(field(method(rawHost,'status')(),'history')),
  managedRecovery:async(spec:unknown)=>await method(rawHost,'managedRecovery')(spec),
  history:{
    open:async()=>await method(rawHistory,'open')(),
    openNote:async(input:unknown)=>await method(rawHistory,'openNote')(input),
    recover:async(event:Click)=>await method(rawHistory,'recover')(event),
    removeVersion:async(event:Click)=>await method(rawHistory,'removeVersion')(event),
    close:()=>method(rawHistory,'close')(),cancel:()=>method(rawHistory,'cancel')(),
    entries:()=>historyStatus().entries,
    status:historyStatus,
    subscribePresentation:(listener:(value:Presented)=>void)=>method(rawHistory,'subscribePresentation')((value:unknown)=>listener(presentedEvent(value)))
  }
};
// A listed version's location and the locations holding or copying it.
const where=(entry:unknown)=>{const location=field(entry,'location');return {sourceId:jsonString(field(location,'sourceId')),checkpointId:jsonString(field(location,'checkpointId')),tier:jsonString(field(location,'tier'))};};
const heldBy=(entry:unknown)=>jsonArray(field(entry,'held')).map(jsonString);
const copiesOf=(entry:unknown)=>jsonArray(field(entry,'copies')).map(copy=>jsonString(field(copy,'sourceId')));
const pending=(name:string,...args:unknown[])=>method(providerHooks.pending,name)(...args);
const chosen=()=>required(lastUseBackupOptions);

assert.equal(host.format,'study-director.backup-recovery-host');
assert.ok(providerHooks.recovery&&providerHooks.pending,'provider hooks must be configured once through the extracted host');
await pending('mark','google-drive');assert.equal(field(required(jsonArray(field(storedPending,'entries'))[0]),'providerId'),'google-drive');await pending('clear','google-drive');assert.equal(storedPending,null);
const preservedPending=freeze({format:'study-director.managed-provider-backup-pending',version:1,entries:freeze([freeze({providerId:'other-provider',requestedAt:'2026-09-20T12:00:00.000Z',sourceRevision:'2026-09-20T11:59:59.000Z'})])});
storedPending=preservedPending;storageReadError=new Error('temporary appMeta read failure');
let unavailablePending:unknown;try{await pending('read','google-drive');}catch(error){unavailablePending=error;}
assert.match(unavailablePending instanceof Error?unavailablePending.message:'',/temporary appMeta read failure/u,'unavailable pending metadata must reject, not become confirmed absence');
await assert.rejects(async()=>pending('mark','google-drive'),/temporary appMeta read failure/,'pending-marker mutation must fail closed when the durable state cannot be read');
assert.equal(storedPending,preservedPending,'failed strict pending-marker mutation must not overwrite or remove unread durable state');
storageReadError=null;assert.equal(await pending('read','google-drive'),null,'a successfully read marker without this provider is confirmed absence');storedPending=null;diagnostics.length=0;

const recoverySpec=freeze({kind:'restore-version',label:'Device Folder',createSafety:async()=>freeze({verified:true,checkpointId:CHECKPOINT('c'),sourceRevision:'2026-09-20T12:00:00.000Z'}),apply:async()=>{events.push('apply');return freeze({ok:true});},publishPresent:async()=>freeze({status:'completed',checkpointId:CHECKPOINT('e')})});
const beforeRecovery=events.length,settlementStart=attachmentSettlementOptions.length;
const recovery=await host.managedRecovery(recoverySpec);
assert.equal(jsonString(field(field(field(recovery,'managedRecovery'),'present'),'status')),'completed');assert.equal(suspended,0);
const recoverySettlements=attachmentSettlementOptions.slice(settlementStart);assert.ok(recoverySettlements.length>0);assert.ok(recoverySettlements.every(options=>field(options,'allowDuringRecoveryQuiescence')===true),'managed recovery must explicitly authorize its writer-settlement Review checkpoint');
// Before anything is replaced, every pending write is saved: attachments,
// the Plan draft, notes, deletions and the active session, and automatic
// backups are paused for the whole operation.
{
  const steps=events.slice(beforeRecovery),applied=steps.indexOf('apply');
  assert.ok(steps.indexOf('suspend')>=0&&steps.indexOf('suspend')<applied,'automatic backups pause before the restore');
  for(const step of ['attachments-settle','plan-flush','plan-settle','notes-flush','deletion-flush','active-settled'])assert.ok(steps.indexOf(step)>=0&&steps.indexOf(step)<applied,`${step} happens before the restore applies`);
  assert.ok(steps.lastIndexOf('resume')>applied,'automatic backups resume after it');
}
{
  const start=attachmentSettlementOptions.length;
  await host.managedRecovery(freeze({...recoverySpec,keepsActiveSession:true}));
  const options=attachmentSettlementOptions.slice(start);
  assert.deepEqual(options.map(value=>field(value,'checkpointReview')),[true,false],'a keep-session recovery checkpoints Review before safety but final settlement must not rewrite the protected active-session revision');
  assert.ok(options.every(value=>field(value,'allowDuringRecoveryQuiescence')===true));
}
// A sync's own recovery keeps the background sync that began it running under
// its hold; every other recovery pauses automatic work outright.
{
  const start=suspensions.length;
  const synced=await host.managedRecovery(freeze({kind:'sync',label:'Google Drive',createSafety:null,apply:async()=>freeze({ok:true}),publishPresent:async()=>freeze({status:'completed'})}));
  assert.equal(recoveryOk(synced),true);await host.managedRecovery(recoverySpec);
  assert.deepEqual(suspensions.slice(start),[['sync',true],['restore-version',false]],'only a sync recovery keeps its own managed sync');assert.equal(suspended,0);
}
// A recovery a location starts runs through the same coordinator: automatic
// backups pause before anything is applied.
{
  const start=events.length,result=await method(providerHooks.recovery,'run')(recoverySpec),steps=events.slice(start);
  assert.ok(steps.indexOf('suspend')>=0&&steps.indexOf('suspend')<steps.indexOf('apply'),'a provider recovery pauses automatic backups before it applies');
  assert.equal(jsonString(field(field(field(result,'managedRecovery'),'present'),'status')),'completed');assert.equal(suspended,0);
}
// Recovery quiescence stops the timer before recovery work runs, and resumes it
// with the frozen interval once the mutation lock settles.
{
  const calls:string[]=[];let settle=()=>{};const settled=new Promise<void>(resolve=>{settle=resolve;});
  const quiescence=method(BackupRecoveryHost,'createQuiescence')(freeze({cancelPendingLiveDraftSave:()=>calls.push('cancel-draft'),clock:freeze({nowMs:()=>1000}),
    timer:freeze({stopExecution:()=>calls.push('timer-stop'),resumeAfterPrimaryRestore:(value:unknown)=>calls.push(`timer-resume:${String(field(value,'frozenSinceMs'))}`)}),
    richText:freeze({quiesce:async(operation:()=>Promise<unknown>)=>{calls.push('rich-text');return operation();}}),
    mutation:freeze({settled:()=>settled,active:()=>false}),handoff:freeze({frozen:()=>false}),diagnostics:freeze({capture:()=>{}})}));
  await method(quiescence,'run')(async()=>{calls.push('operation');});
  assert.deepEqual(calls,['cancel-draft','timer-stop','rich-text','operation'],'the timer stops before recovery work runs');
  settle();await nextTurn();
  assert.equal(calls.at(-1),'timer-resume:1000','the timer resumes with its frozen interval once the mutation lock settles');
}
// Background work already running when a restore starts finishes first:
// nothing is saved or replaced until it has.
{
  let finish=()=>{};backgroundSettled=new Promise<void>(resolve=>{finish=resolve;});
  const start=events.length,running=host.managedRecovery(recoverySpec);
  for(let turn=0;turn<20;turn++)await Promise.resolve();
  assert.deepEqual(events.slice(start).filter(event=>['plan-flush','notes-flush','apply'].includes(event)),[],'nothing happens while background work is still running');
  finish();backgroundSettled=null;await running;
  assert.ok(events.slice(start).includes('apply'),'the restore goes ahead once it has finished');assert.equal(suspended,0);
}
// Nothing is replaced while an attachment is still being written or notes
// are not safely stored.
const unsafe:[string,()=>void][]=[['an attachment is still saving',()=>{attachmentsBusy=true;}],['notes are not safely stored',()=>{notesFailure=freeze({failed:true,message:'Notes are not safely stored yet.'});}]];
for(const [label,arrange] of unsafe){
  arrange();const start=events.length;
  await assert.rejects(()=>host.managedRecovery(recoverySpec),/attachment is still being prepared|Notes are not safely stored/,label);
  assert.equal(events.slice(start).includes('apply'),false,`${label}: the restore does not apply`);assert.equal(suspended,0,`${label}: automatic backups resume`);
  attachmentsBusy=false;notesFailure=null;
}

await host.history.open();await nextTurn();
assert.equal(deviceHistoryReads,1);assert.equal(providerHistoryReads,0,'Version History reads only the locations that are connected');
assert.equal(element('managed-version-history-title').textContent,'Version History');
assert.equal(element('managed-version-history-copy').textContent,'Every version your backups keep, newest first. Choose one to restore.');
{const actions=at(element('managed-version-history-list'),0,1,1);assert.equal(at(actions,0).textContent,'Restore…','each version offers Restore…');assert.equal(at(actions,0).dataset['action'],'recover-managed-version');}
const deviceButton:Button={dataset:{versionHistorySource:'device-folder',versionHistoryCheckpoint:CHECKPOINT('a')}};
const presentation:Presented[]=[];host.history.subscribePresentation(value=>presentation.push(value));
const presented=()=>required(presentation.at(-1));
assert.equal(await host.history.recover(click(deviceButton)),true);
assert.equal(presented().active,false);assert.equal(presented().lifecycle,'succeeded');assert.match(presented().message,/restored locally/);
assert.equal(restoredCheckpoint,CHECKPOINT('a'));assert.equal(restoredConfirmed,true,'provider-owned Replace choice must be the only confirmation before exact restore');
assert.equal(chosen().cancelLabel,'Keep current');assert.deepEqual(chosen().choices,['missing','combine','replace']);

// A managed location reports how many attachments its version is missing
// (attachmentsMissing, from the stored version summary). Replace is then not a
// choice; Combine and missing-only remain, and the gap is disclosed first.
{
 const originalHistory=deviceHistory,partial:Entry=freeze({...deviceEntry,location:freeze({...deviceEntry.location,attachmentsMissing:1})});
 deviceHistory=freeze({...originalHistory,entries:freeze([partial])});chooseMode='combine';
 try{
  await host.history.open();await nextTurn();
  assert.equal(await host.history.recover(click(deviceButton)),true);
  assert.deepEqual(chosen().choices,['missing','combine'],'a partial version cannot offer exact replacement');
  assert.ok(chosen().details.some(line=>/^Partial attachment recovery: 1 attachment missing\./u.test(line)),'missing binary coverage must be disclosed before recovery');
 }finally{deviceHistory=originalHistory;}
}
chooseMode='combine';driveConnected=true;await host.history.open();await nextTurn();
assert.equal(deviceHistoryReads,3);assert.equal(providerHistoryReads,1,'with Drive connected too, one list reads both');
assert.deepEqual(host.history.entries().map(entry=>[where(entry).sourceId,where(entry).checkpointId]),[['device-folder',CHECKPOINT('a')],['google-drive',CHECKPOINT('b')]],'each version once, read from where it is held');
const driveButton:Button={dataset:{versionHistorySource:'google-drive',versionHistoryCheckpoint:CHECKPOINT('b')}};
const bringIns=()=>events.filter(event=>event.startsWith('bring-in:')).length;
changeRecoveryOrigin=true;const beforeChoice=bringIns(),beforeDiagnostics=diagnostics.length;assert.equal(await host.history.recover(click(driveButton)),false,'a confirmation cannot move to a successor owner');assert.equal(bringIns(),beforeChoice);assert.deepEqual(diagnostics.splice(beforeDiagnostics),[freeze({scope:'backup.provider-scoped-recovery',message:'QA removal origin changed',level:'warn'})]);changeRecoveryOrigin=false;
assert.equal(await host.history.recover(click(driveButton)),true);assert.equal(providerBringInCheckpoint,CHECKPOINT('b'));

// Close dismisses only the recovery surface; it must not abort an in-flight restore. Reopening reattaches to the same live presentation.
chooseMode='replace';providerBringInResult=freeze({ok:true});await host.history.open();await nextTurn();
let releaseCloseRestore:(value:unknown)=>void=()=>{},lateProgress:(value:unknown)=>void=()=>{};
providerRestoreImpl=async(_id,options)=>new Promise(resolve=>{const progress=progressCallback(options);if(progress)lateProgress=progress;progress?.(freeze({stage:'download',message:'Downloading backup data…',current:2,total:8,bytesDone:2048,bytesTotal:8192}));releaseCloseRestore=resolve;});
const closeRestore=host.history.recover(click(driveButton));await nextTurn();
assert.equal(host.history.status().busy,true);assert.equal(host.history.status().progress?.current,2);assert.equal(element('managed-version-history').open,true);
const restorePresentationId=presented().operationId;assert.match(presented().message,/Downloading/);
host.history.close();assert.equal(element('managed-version-history').open,false,'Close must dismiss the modal while recovery continues.');assert.equal(cancelImportCalls,0);assert.equal(deviceCancelCalls,0);assert.equal(providerCancelCalls,0,'Close must not cancel provider recovery.');
await host.history.open();assert.equal(element('managed-version-history').open,true,'Reopening Version History must reattach to the live recovery.');assert.equal(element('managed-version-history-progress-stage').textContent,'Downloading backup data…');assert.match(element('managed-version-history-progress-detail').textContent,/2 of 8 complete/);
assert.equal(presented().operationId,restorePresentationId,'reopening retains the operation identity');
releaseCloseRestore(freeze({ok:true,convergence:{source:{status:'completed'},others:[{label:'Device Folder',status:'pending'}]}}));assert.equal(await closeRestore,true);assert.match(presented().message,/Google Drive already holds it/);assert.match(presented().message,/Device Folder backs it up next/);

const finalMessage=presented().message;lateProgress({message:'Late stale download'});assert.equal(presented().message,finalMessage,'completed restore callbacks cannot revive progress');

// Cancel must abort only the active provider/import operation and surface safe cancellation locally.
await host.history.open();await nextTurn();
providerRestoreImpl=async(_id,options)=>new Promise((_resolve,reject)=>{const signal=abortSignal(options),fail=()=>reject(signal?.reason||Object.assign(new Error('cancelled'),{name:'AbortError',code:'STUDY_DIRECTOR_IMPORT_CANCELLED'}));if(signal?.aborted)fail();else signal?.addEventListener('abort',fail,{once:true});});
const cancelBefore={import:cancelImportCalls,device:deviceCancelCalls,provider:providerCancelCalls};
const cancelRestore=host.history.recover(click(driveButton));await nextTurn();
lateProgress({message:'Wrong operation'});assert.notEqual(host.history.status().progress?.message,'Wrong operation','old callbacks cannot overwrite a newer operation');
assert.equal(host.history.cancel(),true);assert.ok(cancelImportCalls>cancelBefore.import);assert.equal(deviceCancelCalls,cancelBefore.device,'Provider recovery cancel must not poke the unrelated Device Folder controller.');assert.ok(providerCancelCalls>cancelBefore.provider);assert.equal(lastProviderCancelId,'google-drive','Provider cancellation must remain source-scoped.');assert.equal(await cancelRestore,false);assert.equal(element('managed-version-history-status').textContent,'Recovery cancelled safely.');
assert.equal(presented().lifecycle,'cancelled');assert.equal(presented().active,false);
providerRestoreImpl=async()=>freeze({ok:true});

chooseMode='combine';providerBringInResult=freeze({ok:false,error:new Error('repository manifest invalid')});
await host.history.open();await nextTurn();assert.equal(await host.history.recover(click(driveButton)),false);
assert.equal(element('managed-version-history-status').textContent,'The selected backup could not be applied safely.');
assert.equal(presented().lifecycle,'failed');
assert.equal(diagnostics.length,0,'recoverable return values should not be misreported as thrown diagnostics');
// Every local settlement gate precedes application and releases automatic suspension.
for(const gate of [0,1])for(const failure of [false,undefined,new Error('Temporary deletion read failure')]){
  deletionResults=gate?[true,failure]:[failure];let safeties=0,applies=0;
  const spec=freeze({kind:'restore-version',label:'Device Folder',createSafety:async()=>{safeties++;return freeze({verified:true,checkpointId:CHECKPOINT('c'),sourceRevision:'2026-09-20T12:00:00.000Z'});},apply:async()=>{applies++;return freeze({ok:true});},publishPresent:async()=>freeze({status:'completed'})});
  await assert.rejects(()=>host.managedRecovery(spec),/deletion/i);
  assert.equal(safeties,gate);assert.equal(applies,0);assert.equal(suspended,0);
  deletionResults=[];const retried=await host.managedRecovery(spec);assert.equal(recoveryOk(retried),true);assert.equal(applies,1);assert.equal(suspended,0);
}
// Browser data clearing removes the stored draft while the page still believes it
// wrote that text. Recovery writes the visible draft again instead of failing.
{
  const spec=freeze({kind:'restore-version',label:'Device Folder',createSafety:async()=>freeze({verified:true,checkpointId:CHECKPOINT('c'),sourceRevision:'2026-09-20T12:00:00.000Z'}),apply:async()=>freeze({ok:true}),publishPresent:async()=>freeze({status:'completed'})});
  Object.assign(plan,{input:'09:00 Economics 60',cached:'09:00 Economics 60',persisted:'09:00 Economics 60',stored:null,saves:[]});
  assert.equal(recoveryOk(await host.managedRecovery(spec)),true,'a draft lost from storage is rewritten before recovery');
  assert.equal(plan.stored,'09:00 Economics 60');assert.deepEqual(plan.saves,[true],'one forced write repairs the lost draft; the final settlement then reads it back');
  Object.assign(plan,{input:'',cached:'',persisted:'',stored:null,saves:[]});
  assert.equal(recoveryOk(await host.managedRecovery(spec)),true,'an empty visible draft is stored as empty rather than failing against an absent row');
  assert.equal(plan.stored,'');
  Object.assign(plan,{input:'09:00 Ethics 30',cached:'09:00 Ethics 30',persisted:'09:00 Ethics 30',stored:null,writable:false,saves:[]});
  await assert.rejects(()=>host.managedRecovery(spec),/pre-recovery read-back check/,'a draft that still cannot be read back stops recovery before local data changes');
  Object.assign(plan,{input:null,writable:true,saves:[]});
}
// A running session is written once before the safety backup. A recovery that
// keeps today's session does not write it again, so the safety backup stays
// current; any other recovery still treats that write as a change.
{
  const spec=(keeps:boolean)=>freeze({kind:'bring-in',label:'Device Folder',...(keeps?{keepsActiveSession:true}:{}),createSafety:async()=>freeze({verified:true,checkpointId:CHECKPOINT('c'),sourceRevision:session.source}),apply:async()=>freeze({ok:true}),publishPresent:async()=>freeze({status:'completed'})});
  Object.assign(session,{tasks:true,writes:0});
  assert.equal(recoveryOk(await host.managedRecovery(spec(true))),true,'a session-preserving recovery is not stopped by its own settlement');
  assert.equal(session.writes,1,'the session is written once, before the safety backup');
  session.writes=0;
  await assert.rejects(()=>host.managedRecovery(spec(false)),/changed while the Before restore safety version/,'a recovery that may replace the session keeps the stale-safety protection');
  assert.equal(session.writes,2);assert.equal(suspended,0);
  Object.assign(session,{tasks:false,writes:0});
}
// Earlier versions of one note open Version History in note mode. Comparing a
// version skips the Restore or Combine choice, and an outcome that changes
// nothing keeps the list open.
{
  driveConnected=false;
  noteVersionsImpl=async id=>freeze({available:true,entries:freeze(id==='device-folder'?[freeze({sourceId:'device-folder',sourceLabel:'Device Folder',checkpointId:CHECKPOINT('a'),exportedAt:deviceEntry.exportedAt,text:'earlier text'})]:[])});
  const ethicsId='n_00000000000e7a1c',restoredNotes:unknown[]=[],chooseCount=()=>events.filter(event=>event.startsWith('choose:')).length,noteButton:Button={dataset:{action:'compare-managed-note',versionHistorySource:'device-folder',versionHistoryCheckpoint:CHECKPOINT('a')}};
  // An active study session blocks whole-library recovery but not one note.
  sessionBlocking=true;
  assert.equal(await host.history.open(),false,'whole-library recovery still waits for the session to be suspended');
  assert.deepEqual(await host.history.openNote({id:ethicsId,label:'GS2 > Ethics',text:'current text',onRestored:(value:unknown)=>restoredNotes.push(value)}),{opened:true},'a note opens its earlier versions during a study session');
  await nextTurn();
  assert.equal(await host.history.recover(click(deviceButton)),false,'the whole-library button does nothing in note mode');
  assert.equal(element('managed-version-history-kicker').textContent,'Earlier versions');assert.equal(element('managed-version-history-title').textContent,'GS2 > Ethics');
  assert.equal(element('managed-version-history-copy').textContent,'Choose an earlier version of this note. You review the differences before anything changes.');
  const choicesBefore=chooseCount();deviceCombineResult=freeze({ok:false,reason:'note-unchanged'});
  assert.equal(await host.history.recover(click(noteButton)),false);
  assert.equal(bringInRequest(lastDeviceCombine).note,ethicsId,'the comparison names the note by id');assert.equal(bringInRequest(lastDeviceCombine).confirmed,false);assert.match(host.history.status().statusMessage,/same text as this note/u);assert.equal(element('managed-version-history').open,true);
  deviceCombineResult=freeze({ok:true});
  assert.equal(await host.history.recover(click(noteButton)),true);
  assert.equal(chooseCount(),choicesBefore,'a note comparison never asks Restore or Combine');assert.deepEqual(restoredNotes.map(value=>jsonString(field(value,'exportedAt'))),[deviceEntry.exportedAt]);
  // Opening Version History from Data & Backup leaves note mode.
  sessionBlocking=false;await host.history.open();await nextTurn();
  assert.equal(element('managed-version-history-title').textContent,'Version History');
  deviceConnected=false;assert.deepEqual(await host.history.openNote({id:'n_0123456789abcdef',label:'Ethics'}),{opened:false,reason:'no-source'},'without a connected backup nothing opens');deviceConnected=true;
  deviceCombineResult=freeze({ok:true});host.history.close();
}
// Every restore offers the same three choices; adding only what is missing
// runs the missing-only Combine and explains when something needs a choice.
{
  chooseMode='missing';deviceCombineResult=freeze({ok:false,reason:'needs-decision'});
  await host.history.open();await nextTurn();
  assert.equal(await host.history.recover(click(deviceButton)),false);
  assert.deepEqual(chosen().choices,['missing','combine','replace']);
  assert.equal(bringInRequest(lastDeviceCombine).missingOnly,true);assert.match(host.history.status().statusMessage,/needs your choice, so nothing was changed/u);
  deviceCombineResult=freeze({ok:true});assert.equal(await host.history.recover(click(deviceButton)),true);
  chooseMode='replace';host.history.close();
}
// Version History lists versions newest first by when they were saved,
// whatever their tier and whatever order the location returned them in.
{
  const entry=(letter:string,exportedAt:string,tier:string):Entry=>freeze({...deviceEntry,logicalId:'state_'+letter.repeat(64),exportedAt,location:freeze({...deviceEntry.location,checkpointId:CHECKPOINT(letter),exportedAt,tier})});
  const scrambled=[entry('c','2026-06-01T08:00:00.000Z','monthly'),entry('d','2026-09-20T12:00:00.000Z','latest'),entry('e','2026-07-15T09:00:00.000Z','saved'),entry('f','2026-09-18T21:00:00.000Z','daily'),entry('a','2026-09-10T07:00:00.000Z','before-restore'),entry('b','2026-08-30T10:00:00.000Z','weekly')];
  const previous=deviceHistory;deviceHistory=freeze({...previous,entries:freeze(scrambled)});
  await host.history.open();await nextTurn();
  const listed=host.history.entries().map(item=>jsonString(field(item,'exportedAt'))),rendered=element('managed-version-history-list').children.map(card=>card.dataset['logicalVersion']);
  assert.deepEqual(listed,[...listed].sort().reverse(),'newest first');assert.deepEqual(rendered,host.history.entries().map(item=>jsonString(field(item,'logicalId'))),'the dialog shows them in that order');
  deviceHistory=previous;host.history.close();
}
// One Version History for both locations. A version both hold shows once and
// is read from the Device Folder: the same id (a copy), or the same data under
// another id. Each location keeps its own safety version. The newest version is
// Latest whichever location made it, and a version only one location holds
// says where it is.
type Version=(letter:string,data:string,exportedAt:string,tier:string,extra?:Readonly<{safetyCheckpointId?:string}>)=>Entry;
const entryAt=(sourceId:string,sourceLabel:string):Version=>(letter,data,exportedAt,tier,extra={})=>freeze({...deviceEntry,logicalId:'state_'+data.repeat(64),logicalFingerprint:data.repeat(64),exportedAt,location:freeze({sourceId,sourceLabel,checkpointId:CHECKPOINT(letter),exportedAt,tier,encrypted:false,...extra})});
const folder=entryAt('device-folder','Device Folder'),drive=entryAt('google-drive','Google Drive');
{
  const previous=deviceHistory;
  deviceHistory=freeze({...previous,entries:freeze([folder('c','c','2026-09-20T10:00:00.000Z','latest'),folder('d','d','2026-09-20T09:00:00.000Z','hourly'),folder('s','s','2026-09-19T08:00:00.000Z','before-restore',{safetyCheckpointId:CHECKPOINT('s')})])});
  driveHistoryNow=freeze({...driveHistory,entries:freeze([drive('e','e','2026-09-20T11:00:00.000Z','latest'),drive('c','c','2026-09-20T10:00:00.000Z','hourly'),drive('f','d','2026-09-20T09:00:05.000Z','hourly'),drive('t','t','2026-09-19T07:00:00.000Z','before-restore',{safetyCheckpointId:CHECKPOINT('t')})])});
  driveConnected=true;await host.history.open();await nextTurn();
  const listed=host.history.entries();
  assert.deepEqual(listed.map(item=>[where(item).sourceId,where(item).checkpointId,where(item).tier,heldBy(item).join('+')]),[
    ['google-drive',CHECKPOINT('e'),'latest','Google Drive'],
    ['device-folder',CHECKPOINT('c'),'hourly','Device Folder+Google Drive'],
    ['device-folder',CHECKPOINT('d'),'hourly','Device Folder+Google Drive'],
    ['device-folder',CHECKPOINT('s'),'before-restore','Device Folder'],
    ['google-drive',CHECKPOINT('t'),'before-restore','Google Drive']
  ],'each version once, read locally when both hold it; each safety version on its own');
  const statusText=(card:FakeNode)=>at(card,1,0,0).textContent,cards=element('managed-version-history-list').children;
  assert.deepEqual(cards.map(statusText).map(text=>text.replace(/^.*?(?= · Only in|$)/u,'')),[' · Only in Google Drive','','',' · Only in Device Folder',' · Only in Google Drive'],'only a version one location holds says where it is');
  assert.match(statusText(required(cards[0])),/^Latest/u);assert.equal(element('managed-version-history-status').textContent,'5 versions.');
  // Restoring a version both hold reads it from the Device Folder.
  chooseMode='replace';restoredCheckpoint='';
  assert.equal(await host.history.recover(click(at(required(cards[2]),1,1,0))),true);assert.equal(restoredCheckpoint,CHECKPOINT('d'));
  // With one location connected, rows do not say where a version is.
  driveConnected=false;await host.history.open();await nextTurn();
  assert.equal(element('managed-version-history-list').children.map(statusText).some(text=>text.includes('Only in')),false);
  // A location that cannot be read is named; the other's versions still list.
  driveConnected=true;driveHistoryNow=freeze({available:false,reason:'permission'});await host.history.open();await nextTurn();
  assert.equal(host.history.entries().length,3);assert.equal(element('managed-version-history-status').textContent,'3 versions. Google Drive needs permission again.');
  deviceHistory=previous;driveHistoryNow=driveHistory;driveConnected=false;host.history.close();
}
// A version this app cannot read shows on its own with Remove. A copy waiting
// for the password gives way to one that can be read, and one with no other
// copy says it is locked. A version the Device Folder cannot read is read from
// Drive instead, but only when nothing changed yet.
{
  const special=(kind:'unreadable'|'locked',letter:string,exportedAt:string,tier:string):Entry=>freeze({logicalId:`${kind}_${CHECKPOINT(letter)}`,logicalFingerprint:'',exportedAt,counts:null,origin:'',...(kind==='unreadable'?{unreadable:true}:{locked:true}),location:freeze({sourceId:'device-folder',sourceLabel:'Device Folder',checkpointId:CHECKPOINT(letter),exportedAt,tier,encrypted:kind==='locked'})});
  const previous=deviceHistory;
  deviceHistory=freeze({...previous,entries:freeze([special('unreadable','u','2026-09-20T13:00:00.000Z','unreadable'),special('locked','l','2026-09-20T10:00:00.000Z','latest'),folder('c','c','2026-09-20T09:00:00.000Z','retained'),special('locked','m','2026-09-20T08:00:00.000Z','retained')])});
  driveHistoryNow=freeze({...driveHistory,entries:freeze([drive('l','l','2026-09-20T10:00:00.000Z','latest'),drive('c','c','2026-09-20T09:00:00.000Z','hourly')])});
  driveConnected=true;await host.history.open();await nextTurn();
  const listed=host.history.entries(),cards=element('managed-version-history-list').children,card=(index:number)=>required(cards[index]);
  assert.deepEqual(listed.map(item=>[where(item).sourceId,where(item).checkpointId,where(item).tier]),[['device-folder',CHECKPOINT('u'),'unreadable'],['google-drive',CHECKPOINT('l'),'latest'],['device-folder',CHECKPOINT('c'),'retained'],['device-folder',CHECKPOINT('m'),'retained']],'an unreadable version is never Latest; a locked copy gives way to Drive’s');
  assert.deepEqual(copiesOf(listed[1]),['device-folder']);assert.deepEqual(copiesOf(listed[2]),['google-drive']);
  assert.equal(element('managed-version-history-status').textContent,'3 versions. 1 can’t be read by this app.');
  assert.equal(at(card(0),0,1).textContent,'Can’t be read by this app');assert.match(at(card(0),1,0,0).textContent,/newer Study Director, or the file is damaged/u);
  const restore=at(card(0),1,1,0),remove=at(card(0),1,1,1);assert.equal(at(card(0),1,1).children.length,2);
  assert.ok(card(0).classList.contains('unreadable')&&card(0).attributes['aria-disabled']==='true','it shows muted');assert.equal(restore.disabled,true,'Restore is there but disabled');assert.equal(restore.textContent,'Restore…');
  assert.equal(remove.dataset['action'],'remove-managed-version');assert.ok(remove.classList.contains('danger')&&!remove.disabled,'Remove is red and enabled');
  assert.match(at(card(3),0,1).textContent,/^Locked: enter the backup password/u);
  // Restore: the Device Folder's read fails before anything changed, so Drive's copy is read.
  let driveRestored='';providerRestoreImpl=async(id,options)=>{driveRestored=`${id}:${jsonString(field(options,'checkpointId'))}`;return freeze({ok:true});};
  chooseMode='replace';deviceRestoreFailure=Object.assign(new Error('Repository object obj_x is unavailable.'),{repositoryReadFailed:true});
  assert.equal(await host.history.recover(click(at(card(2),1,1,0))),true);assert.equal(driveRestored,`google-drive:${CHECKPOINT('c')}`);
  assert.ok(diagnostics.some(row=>row.scope==='backup.version-history-other-copy'));
  // Any other failure is reported, not tried elsewhere.
  const listedCard=(index:number)=>required(element('managed-version-history-list').children[index]);
  await host.history.open();await nextTurn();driveRestored='';deviceRestoreFailure=new Error('This device’s data changed. Nothing was restored.');
  assert.equal(await host.history.recover(click(at(listedCard(2),1,1,0))),false);assert.equal(driveRestored,'');
  // Remove asks first, then removes it from the list.
  await host.history.open();await nextTurn();
  changeRemovalOrigin=true;const removalsBefore=removedVersions.length;
  assert.equal(await host.history.removeVersion(click(at(listedCard(0),1,1,1))),false,'a confirmed choice must not inherit successor ownership');assert.equal(removedVersions.length,removalsBefore);changeRemovalOrigin=false;
  assert.equal(await host.history.removeVersion(click(at(listedCard(0),1,1,1))),true);
  assert.deepEqual(removedVersions.at(-1),['device-folder',CHECKPOINT('u')]);assert.ok(host.history.entries().every(item=>where(item).tier!=='unreadable'));assert.equal(element('managed-version-history-status').textContent,'Version removed.');
  providerRestoreImpl=async()=>freeze({ok:true});deviceHistory=previous;driveHistoryNow=driveHistory;driveConnected=false;host.history.close();
}
// A note's earlier versions combine every connected location: one entry per
// distinct text, newest first, never the note's current text. Labels read in
// plain time, with the time added when two share a date. Review compares that
// one note, by id.
{
  driveConnected=true;const calls:[string,string][]=[];
  const version=(sourceId:string,sourceLabel:string,letter:string,exportedAt:string,text:string)=>freeze({sourceId,sourceLabel,checkpointId:CHECKPOINT(letter),exportedAt,text});
  const covered=freeze({checkpointIds:freeze([CHECKPOINT('c'),CHECKPOINT('d'),CHECKPOINT('e')]),contents:freeze(['c'.repeat(64)])});let driveSkip:unknown=null;
  noteVersionsImpl=async(id,noteId,options)=>{calls.push([id,noteId]);if(id==='google-drive')driveSkip=field(options,'skip')||null;return id==='device-folder'
    ?freeze({available:true,covered,entries:freeze([version('device-folder','Device Folder','c','2026-09-20T12:00:00.000Z','current text'),version('device-folder','Device Folder','d','2026-09-19T12:00:00.000Z','older text'),version('device-folder','Device Folder','e','2026-09-18T09:00:00.000Z','oldest text')])})
    :freeze({available:true,entries:freeze([version('google-drive','Google Drive','f','2026-09-19T18:00:00.000Z','older text'),version('google-drive','Google Drive','g','2026-09-18T20:00:00.000Z','text only on Drive')])});};
  const opened=await host.history.openNote(freeze({id:'n_0123456789abcdef',label:'Ethics',text:'current text',onRestored:()=>{}}));
  assert.equal(bool(field(opened,'opened')),true);await nextTurn();
  assert.deepEqual(calls,[['device-folder','n_0123456789abcdef'],['google-drive','n_0123456789abcdef']],'every connected location is asked for the note by id');
  assert.deepEqual(driveSkip&&{checkpointIds:jsonArray(field(driveSkip,'checkpointIds')).map(jsonString),contents:jsonArray(field(driveSkip,'contents')).map(jsonString)},{checkpointIds:covered.checkpointIds.slice(),contents:covered.contents.slice()},'Drive skips the versions the Device Folder already read');
  const cards=element('managed-version-history-list').children,buttons=cards.map(card=>at(card,0,2)),labels=cards.map(card=>at(card,0,0).textContent);
  assert.deepEqual(buttons.map(button=>button.dataset['versionHistoryCheckpoint']),[CHECKPOINT('f'),CHECKPOINT('g'),CHECKPOINT('e')],'one entry per distinct text, newest first, without the current text');
  assert.deepEqual(buttons.map(button=>button.textContent),['Review','Review','Review'],'a note version offers Review: the differences come before any change');
  assert.equal(required(labels[0]).includes(','),false,'a date with one version shows the day only');assert.ok(required(labels[1]).includes(',')&&required(labels[2]).includes(','),'two versions on one date show their times');
  assert.equal(element('managed-version-history-title').textContent,'Ethics');
  providerBringInResult=freeze({ok:true});
  assert.equal(await host.history.recover(click(buttons[1])),true);
  assert.equal(providerBringInCheckpoint,CHECKPOINT('g'));assert.equal(bringInRequest(lastProviderBringIn).note,'n_0123456789abcdef','Review compares only this note');
  host.history.close();driveConnected=false;
}
// Copies of one version in both locations hold the same data, so a gap any
// copy reports applies to the row, whichever location the list chose for it.
{
 const originalHistory=deviceHistory,complete:Entry=freeze({...deviceEntry,location:freeze({...deviceEntry.location,attachmentsMissing:0})}),copy:Entry=freeze({...deviceEntry,location:freeze({...driveEntry.location,attachmentsMissing:2})});
 deviceHistory=freeze({...originalHistory,entries:freeze([complete])});driveHistoryNow=freeze({...driveHistory,entries:freeze([copy])});driveConnected=true;chooseMode='combine';
 try{
  await host.history.open();await nextTurn();
  const rows=host.historyOfStatus().entries.filter(row=>field(row,'logicalId')===deviceEntry.logicalId),row=required(rows[0]);
  assert.equal(rows.length,1,'both copies of one version are one row');assert.equal(copiesOf(row).length,1);
  const button:Button={dataset:{versionHistorySource:where(row).sourceId,versionHistoryCheckpoint:where(row).checkpointId}};
  assert.equal(await host.history.recover(click(button)),true);
  assert.deepEqual(chosen().choices,['missing','combine'],'a copy reporting missing attachments removes exact replacement for the row');
  assert.ok(chosen().details.some(line=>/^Partial attachment recovery: 2 attachments missing\./u.test(line)));
 }finally{deviceHistory=originalHistory;driveHistoryNow=driveHistory;driveConnected=false;host.history.close();}
}
// The backup source revision is the newest valid save time, whichever of the
// fast localStorage mirror or the in-memory health record is ahead.
{
  const fence=(stored:string,memory:string)=>method(BackupRecoveryHost,'createRevisionFence')(freeze({local:freeze({getJson:()=>freeze({lastLocalSaveAt:stored})}),storageHealthKey:'health',storageHealth:freeze({lastLocalSaveAt:()=>memory}),
    mutationEpoch:freeze({eligible:()=>false,read:async()=>null}),dailyDatasetRevision:()=>0,savedDayDeletions:async()=>[],noteDeletions:async()=>[],attachmentDeletions:async()=>[],
    personalExport:async()=>({}),planInputValue:()=>null,attachmentsList:async()=>[],referenceRevision:()=>0,mutationGeneration:()=>0,diagnostics:freeze({capture(){}})}));
  const sourceRevision=(stored:string,memory:string)=>method(fence(stored,memory),'sourceRevision')();
  assert.equal(sourceRevision('2026-09-20T10:00:00.000Z','2026-09-20T11:00:00.000Z'),'2026-09-20T11:00:00.000Z','a newer in-memory save outranks a stale localStorage mirror');
  assert.equal(sourceRevision('2026-09-20T12:00:00.000Z','2026-09-20T11:00:00.000Z'),'2026-09-20T12:00:00.000Z','a newer mirrored save outranks an older in-memory one');
  assert.equal(sourceRevision('not a date','2026-09-20T11:00:00.000Z'),'2026-09-20T11:00:00.000Z','an unreadable mirror is ignored');
}
// The Backup runtime's persistence adapter passes a strict Active Session read
// through unchanged, so a backup never captures an older rescue copy in place
// of an unreadable canonical session.
{
  const loads:unknown[][]=[];let ports:unknown=null;
  const stub=freeze({}),fn=()=>undefined;
  const module=freeze({format:'study-director.backup-module',contractVersion:1,createRuntime:(input:unknown)=>{ports=field(input,'ports');return freeze({format:'study-director.backup-runtime',contractVersion:1,providers:stub});}});
  method(BackupRecoveryHost,'createRuntime')(freeze({
    module,configuration:stub,journalFence:stub,storageHealthKey:'health',storageGeneration:()=>0,files:stub,processing:stub,protection:stub,backgroundAvailable:()=>true,
    appData:freeze({local:freeze({getJson:()=>null}),mutationEpoch:freeze({eligible:()=>true,read:async()=>null}),dailyRecords:freeze({datasetRevision:()=>0}),deletionRecovery:freeze({savedDays:async()=>[],notes:async()=>[],attachments:async()=>[]}),
      activeSession:freeze({load:async(...args:unknown[])=>{loads.push(args);return freeze({ok:true,value:null,error:null,storage:freeze({idb:true})});}})}),
    storageHealth:freeze({snapshot:()=>freeze({lastLocalSaveAt:null})}),personal:freeze({data:freeze({exportData:async()=>stub}),inputValue:()=>null}),assets:freeze({list:async()=>[]}),
    referenceRevision:()=>0,mutationGeneration:()=>0,baseline:stub,codecs:stub,reconciliation:stub,noteReconciliation:stub,recoveryNotes:stub,session:stub,domain:stub,view:stub,events:stub,
    verifiedRecovery:stub,interactions:stub,operations:stub,environment:stub,diagnostics:freeze({capture:fn})
  }));
  await method(field(ports,'persistence'),'activeSessionLoad')(0,freeze({strict:true}));
  assert.deepEqual(loads,[[0,{strict:true}]],'the Backup runtime adapter forwards a strict Active Session read unchanged');
}
console.log(JSON.stringify({status:'PASS',suite:'backup-recovery-host',oneVersionHistory:true,noteVersionsReadOnce:true,combinedNoteVersions:true,providerScopedRecovery:true,noCrossProviderDiscovery:true,replaceAndCombine:true,durableProviderRetry:true,pendingMutationFailClosed:true,managedRecoveryLifecycle:true,syncKeepsManagedSync:true,closeDoesNotCancel:true,reopenReattaches:true,cancelSourceScoped:true},null,2));
