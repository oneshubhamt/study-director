import assert from 'node:assert/strict';
import vm from 'node:vm';
import type {RepositoryBackgroundModule} from '../../../source/core/repository-background.ts';
import type {LifecycleModule,RepositoryPolicyModule} from '../../../types/lifecycle.ts';
import {coreScriptPath,readCoreScript} from '../core-script.mts';
import {createFakeClock} from '../fake-clock.mts';
import {method,registeredExports,registeredModule} from '../registered-exports.mts';
import {jsonArray,jsonObject,jsonString} from './read-verification.mts';
import {required} from '../repository-note-ports.mts';

// Automatic Google Drive backups run through the production engine on a fake
// clock: the same cadence as the Device Folder, an early run before the
// sign-in ends, catch-up on the next sign-in, and one quiet expiry notice
// only for people who back up to Drive.
const freeze=Object.freeze,noop=()=>{},MINUTE=60*1000;
// The provider, recovery-host, presentation and notice types reach DOM-only
// types (the rich-text editor, notification sounds), so those modules cross
// the VM boundary untyped and are decoded here.
type RepositoryKind='object'|'checkpoint'|'commit'|'session-claim';
type DriveItem=Readonly<{kind:RepositoryKind;id:string;name:string;size:number;createdAt:string;modifiedAt:string;remoteId:string}>;
type Listing=(options:{kind:RepositoryKind})=>Promise<{items:readonly DriveItem[];overflow:boolean;ignored:number}>;
type Options={covered?:string;signedIn?:boolean;expiresInMs?:number;both?:boolean;shared?:boolean;driveList?:Listing|null;driveDownload?:((item:unknown,options:unknown)=>Promise<never>)|null;sharedBase?:()=>Promise<unknown>;share?:()=>boolean|string;manual?:boolean;localEmpty?:boolean;pendingReadFails?:()=>boolean};
const unexpected=():never=>{throw new Error('Unexpected executor in the automatic backup test');};
// A Drive history row of the kind the transport lists.
const driveItem=(id:string,kind:RepositoryKind,remoteId:string):DriveItem=>freeze({kind,id,name:id+(kind==='commit'?'.sdcommit':'.sdcheckpoint'),size:100,createdAt:'2026-10-06T07:30:00.000Z',modifiedAt:'2026-10-06T07:30:00.000Z',remoteId});
const networkDown=()=>Object.assign(new Error('network down'),{code:'DRIVE_NETWORK'});

// both: a Device Folder too, with Drive as the shared location, as on a
// computer that uses both.
// shared, driveList, driveDownload and sharedBase: Drive as the shared
// location with versions of its own, for the sync catch-up.
// share: whether this device may upload to the shared location (no while it
// holds data from a newer version).
function fixture({covered='',signedIn=true,expiresInMs=59*MINUTE,both=false,shared=both,driveList=null,driveDownload=null,sharedBase=async()=>null,share=()=>true,manual=false,localEmpty=false,pendingReadFails=()=>false}:Options={}){
  const clock=createFakeClock('2026-10-06T08:00:00.000Z'),emitted:Readonly<Record<string,unknown>>[]=[],publishedAt:number[]=[],publishedBy:{by:string;at:number}[]=[],diagnosticStarts:{name:string;label:string;details:unknown}[]=[],coveredBy=new Map<string,string>(),importsCancelled:number[]=[];
  let current=new clock.Date().toISOString(),authorized=signedIn,expiresAt=clock.now()+expiresInMs,listener:(()=>void)|null=null,publicationHook:(options:unknown)=>unknown=noop,durable:unknown=null;
  const context=vm.createContext({Object,Symbol,TypeError,Error,Date:clock.Date,AbortController,Blob,Promise,Map,Set,TextEncoder,Uint8Array,console,setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout});Reflect.set(context,'globalThis',context);
  for(const name of ['internal','operation-lifecycle','repository-policy','repository-background','backup-provider','backup-recovery-host','notice-coordinator','backup-presentation'])vm.runInContext(readCoreScript(name),context,{filename:coreScriptPath(name)});
  const module=<T extends Readonly<{format:string;contractVersion:number}>>(name:string,format:T['format'],input?:unknown)=>registeredModule<T>(context,name,{format,contractVersion:1},input);
  const lifecycle=module<LifecycleModule>('operation-lifecycle','study-director.operation-lifecycle'),policy=module<RepositoryPolicyModule>('repository-policy','study-director.repository-policy-module');
  const background=module<RepositoryBackgroundModule>('repository-background','study-director.repository-background-module',freeze({lifecycle}));
  const coordinator=method(registeredExports(context,'notice-coordinator'),'createCoordinator')(freeze({setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout}));
  const notifications=freeze({...jsonObject(coordinator),emit:(raw:unknown)=>{emitted.push(jsonObject(raw));return method(coordinator,'emit')(raw);}});
  const presentation=method(registeredExports(context,'backup-presentation'),'createPresentation')(freeze({notifications}));
  const pending=method(registeredExports(context,'backup-recovery-host'),'createPendingStore')(freeze({sourceRevision:()=>current,diagnostics:freeze({capture:noop}),storage:freeze({read:async()=>{if(pendingReadFails())throw new Error('pending retry state unreadable');return durable;},write:async(value:unknown)=>{durable=value;},remove:async()=>{durable=null;}})}));
  // The pipeline and ports are a deliberately partial fake: these scenarios only
  // publish, read the shared base and mark completion; anything else throws.
  // They cross the VM boundary untyped, and every result is decoded on return.
  const pipeline=freeze({noteObject:unexpected,readNote:unexpected,readSession:unexpected,createPublication:unexpected,publishInline:unexpected,inspectManifest:unexpected,inspect:unexpected,bringIn:unexpected,restoreVersion:unexpected,verifyCheckpoint:unexpected,sharedBase,establishBase:unexpected,verifyObject:unexpected,inspectCommit:unexpected,
    publish:async(_history:unknown,options:Readonly<{interactive?:boolean;shared?:boolean}>,executor:unknown)=>{
      const expectedInteractive=manual&&publishedAt.length===0;
      assert.equal(options.interactive,expectedInteractive,expectedInteractive?'the first publication in the manual-turn case must use the foreground interactive path':'automatic convergence publications never prompt');
      const captured=current;publishedAt.push(clock.now());publishedBy.push(freeze({by:both&&options.shared!==true?'device-folder':'google-drive',at:clock.now()}));await publicationHook(options);
      await method(executor,'onCommitted')(freeze({sourceRevision:captured,exportedAt:captured}));
      return {checkpointId:'cp_'+'a'.repeat(32),sourceRevision:captured,publication:{name:'cp_'+'a'.repeat(32)},manifest:{objects:[]}};
    },
    scrub:async()=>({status:'completed',complete:true}),cleanup:async()=>({gcPending:false}),retention:freeze({}),validatePolicy:noop,classifyState:()=>({committed:[],uncommitted:[],orphanCommits:[],invalidPairs:[]}),activeProtected:()=>null,selectRetention:()=>({retained:[],remove:[]}),projectHistory:()=>[],
    markCompleted:({copy}:Readonly<{copy?:Readonly<{source:string;sourceRevision:string}>|null}>)=>{if(copy)coveredBy.set(copy.source,copy.sourceRevision);}});
  const raw=method(registeredExports(context,'backup-provider',freeze({repositoryPolicy:policy})),'createRuntime')(freeze({background:freeze({format:background.format,contractVersion:1,createCoordinator:background.createCoordinator,maintenance:background.maintenance,maintenanceActionable:background.maintenanceActionable}),repository:pipeline,ports:freeze({
    configuration:freeze({appVersion:'qa'}),controller:freeze({beginImport:()=>freeze({cancel:()=>{importsCancelled.push(clock.now());}}),cancelImport:noop,finishImport:noop}),
    exports:freeze({followProtection:async()=>false,protect:async(file:unknown)=>{const value:unknown=typeof file==='function'?await Reflect.apply(file,undefined,[]):file;return freeze({...jsonObject(value),encrypted:false,protectionId:'',checkProtection:async()=>{}});},unprotect:async(blob:unknown)=>freeze({blob,encrypted:false}),run:unexpected}),
    domain:freeze({clampText:(value:unknown)=>String(value||'')}),view:freeze({presentation}),
    ownership:freeze({canShare:()=>share(),canRunBackground:()=>true,requireMutationControl:noop,runExclusive:async(_kind:string,operation:()=>Promise<unknown>)=>operation()}),environment:freeze({setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout}),diagnostics:freeze({capture:noop,start:(name:string,label:string,details:unknown)=>{diagnosticStarts.push(freeze({name,label,details}));return 'trace';},mark:noop,finish:noop,fail:noop})
  })}));
  const call=(name:string,...args:unknown[])=>method(raw,name)(...args);
  const runtime=freeze({
    noteChange:(change:Readonly<{urgent:boolean}>)=>call('noteChange',change),flushAutomatic:async(reason:string)=>call('flushAutomatic',reason),automaticWaiting:()=>call('automaticWaiting'),
    backup:async(id:string)=>call('backup',id),scheduleSharedSync:(id:string,reason:string)=>call('scheduleSharedSync',id,reason),wakeBackground:(reason:string)=>call('wakeBackground',reason),
    backgroundStatus:()=>jsonArray(call('backgroundStatus')).map(row=>jsonObject(row)),diagnosticSync:()=>jsonArray(call('diagnosticSync')).map(row=>jsonObject(row)),
    suspend:(reason:string,options:Readonly<{preserveManagedSync?:boolean}>={})=>{const held=call('suspendBackground',reason,freeze({...options}));return ()=>method(held,'release')();}
  });
  const connected=()=>authorized&&clock.now()<expiresAt;
  const emptyList=async()=>({items:[],overflow:false,ignored:0});
  if(both)call('register',freeze({id:'device-folder',label:'Device Folder',connected:()=>true,backgroundAvailable:()=>true,
    repository:freeze({scope:async()=>'folder-scope',list:emptyList,upload:unexpected,download:unexpected,delete:unexpected})}));
  call('register',freeze({id:'google-drive',label:'Google Drive',...(shared?{shared:true}:{}),connected,backgroundAvailable:connected,connectionExpiresAt:()=>connected()?expiresAt:0,subscribeConnection:(fn:()=>void)=>{listener=fn;},
    repository:freeze({scope:async()=>'repo-scope',list:driveList??emptyList,upload:unexpected,download:driveDownload??unexpected,delete:unexpected})}));
  call('configurePendingBackupRetry',pending);
  call('configureAutomaticBackup',freeze({covered:(id:string)=>coveredBy.get(id)??covered,current:()=>current,ready:async()=>!localEmpty}));
  const driveStatus=()=>jsonObject(call('locationStatus','google-drive')),driveSync=()=>jsonObject(driveStatus()['sync']);
  const syncLabel=(status:unknown)=>jsonString(method(presentation,'syncLabel')(status));
  return {
    clock,runtime,syncLabel,policy:policy.protocol,importsCancelled,publishedAt,publishedBy,diagnosticStarts,driveStatus,driveSync,onPublication:(fn:(options:unknown)=>unknown)=>{publicationHook=fn;},
    change:(urgent=false)=>{current=new clock.Date(clock.now()).toISOString();runtime.noteChange({urgent});},
    expire:()=>{expiresAt=clock.now();listener?.();},
    signIn:(lifetime=59*MINUTE)=>{authorized=true;expiresAt=clock.now()+lifetime;listener?.();},
    notices:(id='permission')=>emitted.filter(raw=>raw['source']==='google-drive'&&raw['id']===id),
    noticeEvent:(id='permission')=>jsonArray(jsonObject(method(coordinator,'eventStatus')())['events']).map(row=>jsonObject(row)).find(row=>row['source']==='google-drive'&&row['id']===id)
  };
}
type Fixture=ReturnType<typeof fixture>;
const triggered=(t:Fixture,trigger:string)=>t.diagnosticStarts.some(row=>row.name==='provider-convergence'&&typeof row.details==='object'&&row.details!==null&&Reflect.get(row.details,'trigger')===trigger);
// Small steps, so work started by a timer finishes before the clock moves on.
async function tick(t:Fixture,ms:number){for(let left=ms;left>0;left-=5000){await t.clock.advance(Math.min(5000,left));await t.clock.drainMicrotasks(240);}}
const cases:string[]=[];
{
  const t=fixture();assert.equal(t.policy.automaticQuietMs,20*MINUTE,'automatic backups follow the 20-minute cadence');
  await tick(t,1000);t.change();t.change();await tick(t,2*MINUTE);t.change();await tick(t,4*60*MINUTE);t.expire();await tick(t,MINUTE);
  assert.equal(t.publishedAt.length,0,'a device that never backed up to Drive never backs up to it on its own');
  assert.equal(t.notices().length,0,'and is never told about the sign-in ending');
  cases.push('never used: no automatic backups, no notices');
}
{
  const t=fixture({covered:'2026-10-06T07:00:00.000Z'});await tick(t,1000);assert.equal(t.publishedAt.length,1,'signing in catches up on changes made since the last Drive backup');
  const start=t.clock.now();t.change();await tick(t,10*MINUTE);t.change();await tick(t,9*MINUTE);
  assert.equal(t.publishedAt.length,1,'later changes do not restart the countdown, and nothing runs before it ends');
  await tick(t,1*MINUTE+1000);assert.equal(t.publishedAt.length,2);const second=required(t.publishedAt[1]);assert.ok(second-start>=20*MINUTE&&second-start<=20*MINUTE+5000,'a backup within 20 minutes of the first change');
  await tick(t,60*MINUTE);assert.equal(t.publishedAt.length,2,'no changes, no further backups');
  assert.ok(triggered(t,'automatic'),'ordinary cadence must retain its automatic trigger');
  cases.push('20-minute cadence from the first change');
}
{
  const t=fixture({covered:'2026-10-06T08:00:00.000Z'});await tick(t,1000);t.change();await tick(t,MINUTE);
  const before=t.publishedAt.length;t.change(true);await tick(t,t.policy.automaticUrgentMs+1000);
  assert.equal(t.publishedAt.length,before+1,'a key moment (finishing the day) backs up within seconds');
  assert.ok(triggered(t,'important-change'),'urgent work must retain its important-change trigger rather than being mislabeled managed recovery');
  cases.push('key moments back up within seconds, correctly attributed in diagnostics');
}
{
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',expiresInMs:12*MINUTE});await tick(t,1000);
  const start=t.clock.now();t.change();await tick(t,8*MINUTE);
  assert.equal(t.publishedAt.length,1,'changes back up before the sign-in ends instead of waiting for the next one');
  assert.ok(required(t.publishedAt[0])-start<=7*MINUTE+5000,'five minutes before the sign-in ends');
  cases.push('backs up before the sign-in expires');
}
{
  const t=fixture({covered:'2026-10-06T08:00:00.000Z'});await tick(t,1000);t.change();await tick(t,MINUTE);t.expire();await tick(t,1000);
  assert.equal(t.notices().length,1,'one notice when the sign-in ends');
  const notice=required(t.notices()[0]),action=notice['action'];assert.equal(notice['surface'],'toast');assert.notEqual(notice['persistent'],true,'the notice closes on its own and can be dismissed');assert.equal(notice['lifecycle'],'succeeded');assert.equal(typeof action==='object'&&action!==null?jsonObject(action)['label']:undefined,undefined,'the app supplies the Reconnect action');
  for(let i=0;i<5;i++){t.change(i%2===0);await tick(t,30*MINUTE);t.expire();}
  assert.equal(t.notices().length,1,'changes and later checks while signed out never repeat it');
  assert.equal(t.publishedAt.length,0,'nothing is backed up while signed out');
  t.signIn();await tick(t,2000);assert.equal(t.publishedAt.length,1,'the next sign-in backs up what changed while signed out');
  assert.equal(t.noticeEvent(),undefined,'signing in clears the notice');
  t.expire();await tick(t,1000);assert.equal(t.notices().length,2,'a later sign-in that ends is mentioned once again');
  cases.push('one dismissible expiry notice per sign-in, catch-up on reconnect');
}
{
  const t=fixture({covered:'2026-10-06T08:00:00.000Z'});await tick(t,1000);let release:()=>void=noop;
  t.change(true);t.onPublication(()=>new Promise<void>(resolve=>{release=resolve;}));await tick(t,5000);
  t.change();t.onPublication(noop);release();await tick(t,MINUTE);
  assert.equal(t.publishedAt.length,1,'a change during a backup waits for the normal cadence, not a failure retry');
  await tick(t,20*MINUTE);assert.equal(t.publishedAt.length,2);
  cases.push('changes during a backup wait for the next cadence');
}
{
  const t=fixture({covered:'2026-10-06T08:00:00.000Z'});await tick(t,1000);t.change();await tick(t,MINUTE);
  assert.equal(t.publishedAt.length,0);const flushed=t.runtime.flushAutomatic('app-hidden');await tick(t,5000);await flushed;
  assert.equal(t.publishedAt.length,1,'going to the background backs up waiting changes at once');
  await t.runtime.flushAutomatic('app-update');await tick(t,5000);assert.equal(t.publishedAt.length,1,'nothing waiting, nothing backed up');
  assert.equal(t.runtime.automaticWaiting(),false);t.change();assert.equal(t.runtime.automaticWaiting(),true);
  cases.push('backs up at once when the app goes to the background or updates');
}
{
  // A computer with both locations publishes the same canonical local state
  // independently to each destination. Neither location waits for or copies
  // a checkpoint from the other.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',both:true});await tick(t,1000);t.publishedBy.length=0;
  t.change();await tick(t,MINUTE);assert.equal(t.publishedBy.length,0);
  const start=t.clock.now();await t.runtime.flushAutomatic('app-hidden');await tick(t,30*1000);
  const folder=t.publishedBy.find(row=>row.by==='device-folder'),drive=t.publishedBy.find(row=>row.by==='google-drive');
  assert.ok(folder&&folder.at-start<=5000,'the Device Folder backs up at once');
  assert.ok(drive&&drive.at-start<=5000,'Drive independently backs up the same local state at once');
  // The next urgent round independently reaches both locations again; order is
  // deliberately not part of the contract.
  t.publishedBy.length=0;t.change(true);await tick(t,t.policy.automaticUrgentMs+30*1000);
  assert.equal(t.publishedBy.length,2);assert.deepEqual(new Set(t.publishedBy.map(row=>row.by)),new Set(['device-folder','google-drive']));
  cases.push('both locations: each publishes canonical local state independently');
}
{
  // A new empty device must still inspect Drive when its automatic upload
  // is correctly skipped. It must neither publish an empty checkpoint nor
  // report success without performing the catch-up.
  const id='cp_'+'c'.repeat(32),reads:number[]=[];
  const clock={now:()=>0};
  let t=fixture({shared:true,localEmpty:true,driveList:async({kind})=>({items:kind==='checkpoint'||kind==='commit'?[driveItem(id,kind,kind+'-1')]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{reads.push(clock.now());throw networkDown();}});
  clock.now=()=>t.clock.now();
  await tick(t,10*1000);
  assert.ok(reads.length>0,'an empty device discovers Drive history on sign-in');
  assert.equal(t.publishedAt.length,0,'an empty device does not overwrite Drive');
  t=fixture({shared:true,localEmpty:true});await tick(t,10*1000);
  assert.ok(t.driveSync()['syncedAt'],'when Drive is also empty, its sync completes');
  assert.equal(t.publishedAt.length,0,'an empty device publishes nothing');
  cases.push('empty device: Drive catch-up or verified in-sync, never empty publication');
}
{
  // Drive holds a version this device has not taken in. A catch-up that fails
  // is tried again on the backoff (30 seconds, then 2 and 10 minutes), not at
  // the next 20-minute check; after four failures the notice speaks of
  // syncing, and it goes once Drive is in step again.
  const id='cp_'+'b'.repeat(32),reads:number[]=[],clock={now:()=>0};let inStep=false;
  const t=fixture({covered:'2026-10-06T09:00:00.000Z',shared:true,sharedBase:async()=>inStep?freeze({checkpointId:id}):null,
    driveList:async({kind})=>({items:kind==='checkpoint'||kind==='commit'?[driveItem(id,kind,kind+'-1')]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{reads.push(clock.now());throw networkDown();}});
  clock.now=()=>t.clock.now();
  const start=t.clock.now(),attempts=()=>[...new Set(reads.map(at=>Math.round((at-start)/1000)))];
  await tick(t,10*1000);assert.equal(attempts().length,1,'signing in catches up at once');
  assert.equal(t.driveSync()['failed'],true,'a failed sync is known');
  assert.match(t.syncLabel({...t.driveStatus(),sync:{...t.driveSync(),syncedAt:'2026-10-06T07:00:00.000Z'}}),/^Last synced /u,'so the sidebar says "Last synced", not "Synced"');
  await tick(t,40*1000);assert.equal(attempts().length,2,'a failed catch-up is tried again within a minute');
  assert.ok(triggered(t,'catch-up-failed'),'when catch-up failure backoff owns the next run, diagnostics preserve its exact trigger');
  await tick(t,2*MINUTE);assert.equal(attempts().length,3,'then after two minutes');
  assert.ok(required(attempts().at(-1))<5*MINUTE,'long before the next 20-minute check');
  await tick(t,11*MINUTE);assert.equal(attempts().length,4,'then after ten');
  const failing=t.notices('retry-exhausted');assert.equal(failing.length,1,'four failures in a row are mentioned once');
  assert.match(String(required(failing[0])['message']||''),/^Syncing with Google Drive keeps failing/u,'in words about syncing, not backing up');
  inStep=true;await tick(t,31*MINUTE);
  assert.equal(attempts().length,4,'once Drive is in step nothing more is read');
  assert.equal(t.noticeEvent('retry-exhausted'),undefined,'and the notice goes');
  assert.equal(t.driveSync()['failed'],false,'and the sidebar says "Synced" again');
  cases.push('a failed sync catch-up retries on the backoff, not the 20-minute check');
}
{
  // Force a sync-only catch-up first, then create an urgent canonical edit
  // inside that catch-up. Its failure belongs to the older attempt revision,
  // so that backoff must not replace the newer edit's urgent deadline.
  const id='cp_'+'d'.repeat(32),reads:number[]=[],live:{t:Fixture|null}={t:null};let changed=false,changedAt=NaN;
  const t=fixture({covered:'2026-10-06T07:00:00.000Z',shared:true,
    driveList:async({kind})=>({items:kind==='checkpoint'||kind==='commit'?[driveItem(id,kind,kind+'-revision')]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{const own=required(live.t);reads.push(own.clock.now());if(!changed){changed=true;await own.clock.advance(1);changedAt=own.clock.now();own.change(true);}throw networkDown();}});
  live.t=t;
  assert.equal(t.runtime.scheduleSharedSync('google-drive','revision-aware-catch-up'),true);
  await tick(t,t.policy.automaticUrgentMs+7000);
  assert.ok(Number.isFinite(changedAt),'the canonical edit must occur inside the first catch-up attempt');
  // The change is asynchronous and may occur at the end of the first fake-clock
  // advance. Give its own urgent deadline time to become eligible.
  await tick(t,t.policy.automaticUrgentMs+1000);
  // FakeClock finishes its advance before microtasks can arm a timer that is
  // already due. Flush that same instant once, matching the browser's next task.
  await t.clock.advance(0);await t.clock.drainMicrotasks(240);
  const distinctReads=[...new Set(reads)];
  assert.ok(distinctReads.some(at=>at>changedAt&&at<=changedAt+t.policy.automaticUrgentMs+1000),'the newer revision must get another catch-up opportunity inside its urgent window rather than inherit the older attempt\'s backoff');
  const afterUrgent=distinctReads.length;await tick(t,10*1000);
  assert.equal([...new Set(reads)].length,afterUrgent,'once the newer revision\'s own catch-up attempt fails, its normal retry backoff may govern');
  cases.push('catch-up failure backoff is revision-aware');
}
{
  // A catch-up whose restore fails and rolls back (Entry 022). The rollback
  // writes local data, so it reports a change, with an urgent change already
  // waiting. That report is not a new edit: the same Drive version waits for
  // the backoff instead of being taken in and rolled back every few seconds.
  const head='f',reads:{at:number;head:string}[]=[],live:{t:Fixture|null}={t:null};
  const t=fixture({covered:'2026-10-06T07:00:00.000Z',shared:true,
    driveList:async({kind})=>({items:kind==='checkpoint'||kind==='commit'?[driveItem('cp_'+head.repeat(32),kind,kind+'-'+head)]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{const own=required(live.t);reads.push(freeze({at:own.clock.now(),head}));await own.clock.advance(1);own.change(false);throw Object.assign(new Error('Pending-review reconciliation commit did not match the resolved state.'),{backupStage:'restore-pending-reviews'});}});
  live.t=t;
  t.change(true);
  const start=t.clock.now(),attempts=(of:string)=>[...new Set(reads.filter(row=>row.head===of).map(row=>Math.round((row.at-start)/1000)))];
  await tick(t,10*MINUTE);
  assert.ok(attempts('f').length<=5,`a rolled-back catch-up follows its backoff, not each rollback (${attempts('f').join(',')} s)`);
  assert.ok(attempts('f').length>=3,'and is still retried on that backoff');
  assert.equal(t.driveSync()['failed'],true,'the failure stays visible');
  cases.push('a rolled-back catch-up waits for its backoff, not for each rollback');
}
{
  // A manual shared upload that loses its turn may discover a newer local edit
  // during the attempt. That edit keeps its urgent deadline.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true,manual:true});await tick(t,1000);let first=true;
  // Give Back up now real canonical work. The publication hook then creates a
  // second urgent revision inside that in-flight attempt before simulating turn loss.
  t.change();
  t.onPublication(async()=>{if(!first)return;first=false;await t.clock.advance(1000);t.change(true);throw Object.assign(new Error('another device is publishing'),{code:'REPOSITORY_SYNC_TURN'});});
  assert.equal(await t.runtime.backup('google-drive'),false);
  assert.equal(first,false,'manual turn regression must reach the publication hook');
  assert.equal(t.publishedAt.length,1,'manual turn regression must exercise exactly one publication attempt before checking its retry deadline');
  const pending=t.runtime.backgroundStatus().find(row=>row['job']==='google-drive convergence'),dueAt=Date.parse(String(pending?.['nextEligibleAt']||''));
  assert.ok(Number.isFinite(dueAt)&&dueAt<=t.clock.now()+t.policy.automaticUrgentMs+1000,'manual turn backoff must not push the newer canonical revision behind its urgent deadline');
  await tick(t,t.policy.automaticUrgentMs+5000);assert.ok(t.publishedAt.length>=2,'newer local work must run before the turn retry deadline');
  cases.push('manual shared turn backoff preserves a newer canonical revision');
}
{
  // Drive's newest version is one this app cannot read (from a newer Study
  // Director, or damaged). Sync reads it once, then waits: no retry ladder,
  // one notice, "Needs app update", and no upload over it. Once that version
  // is gone, the regular check takes sync up again and the notice goes.
  const id='cp_'+'c'.repeat(32),reads:number[]=[],clock={now:()=>0};let present=true;
  const t=fixture({covered:'2026-10-06T09:00:00.000Z',shared:true,
    driveList:async({kind})=>({items:present&&(kind==='checkpoint'||kind==='commit')?[driveItem(id,kind,kind+'-2')]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{reads.push(clock.now());throw Object.assign(new Error('Repository checkpoint manifest version is not supported.'),{repositoryUnreadable:true});}});
  clock.now=()=>t.clock.now();
  await tick(t,10*1000);assert.equal(reads.length>0,true,'signing in tries to catch up');
  const firstReads=reads.length;
  t.change();await tick(t,15*MINUTE);
  assert.equal(reads.length,firstReads,'a version this app cannot read is not retried');
  assert.equal(t.notices('retry-exhausted').length,0,'waiting for an update is not a failure');
  assert.equal(t.notices('sync-newer').length,1,'the person is told once');
  assert.match(String(required(t.notices('sync-newer')[0])['message']||''),/can’t read/u);
  assert.equal(t.driveSync()['newer'],true,'the sync status says it needs an app update');
  assert.equal(t.syncLabel(t.driveStatus()),'Needs app update');
  assert.equal(required(t.runtime.diagnosticSync()[0])['needsUpdate'],true,'and diagnostics too');
  assert.equal(t.publishedAt.length,0,'nothing is uploaded over a version this app cannot read');
  present=false;await tick(t,25*MINUTE);
  assert.equal(t.driveSync()['newer'],false,'once that version is gone sync carries on');
  assert.equal(t.noticeEvent('sync-newer'),undefined,'and the notice goes');
  cases.push('a Drive version this app cannot read makes sync wait for an update');
}
{
  // Coming back to the app checks Drive when the last check is a minute or
  // more old, not at the next 20-minute check; sooner than that it waits.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true});await tick(t,10*1000);
  const checked=()=>required(t.runtime.diagnosticSync()[0])['checkedAt'],first=checked();
  assert.ok(first,'signing in checks Drive');
  await tick(t,20*1000);t.runtime.wakeBackground('activation');await tick(t,5000);
  assert.equal(checked(),first,'a return within a minute does not check again');
  await tick(t,40*1000);t.runtime.wakeBackground('activation');await tick(t,5000);
  assert.notEqual(checked(),first,'a return after a minute checks Drive at once');
  cases.push('coming back to the app after a minute checks Drive at once');
}
{
  // While this device holds data from a newer version, it uploads nothing to
  // Drive: a version without that data would read as its deletion elsewhere.
  let allowed=false;
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true,share:()=>allowed?true:'unsupported-data'});await tick(t,1000);t.publishedAt.length=0;
  t.change();await tick(t,25*MINUTE);
  assert.equal(t.publishedAt.length,0,'no Drive upload while newer data is held');
  allowed=true;t.change();await tick(t,25*MINUTE);
  assert.ok(t.publishedAt.length>0,'uploads resume once it may share again');
  cases.push('no Drive upload while this device holds data from a newer version');
}
{
  // A new canonical revision gets its own urgent deadline even if the
  // preceding revision fails, while a repeated signal for the same revision
  // must not defeat the failed work's backoff.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z'});await tick(t,1000);
  let attempts=0;t.onPublication(()=>{attempts++;if(attempts===1){t.change(true);throw new Error('Simulated provider outage');}});
  t.change(true);await tick(t,t.policy.automaticUrgentMs+1000);
  assert.equal(attempts,1,'the first urgent attempt failed');
  assert.equal(t.runtime.backgroundStatus().find(row=>row['job']==='google-drive convergence')?.['reason'],'important-change','a newer revision keeps its urgent trigger');
  await tick(t,t.policy.automaticUrgentMs+1000);
  assert.equal(attempts,2,'a new revision must not be delayed by the previous revision backoff');
  cases.push('new canonical revision retains urgent scheduling through failed attempt');
}
{
  const t=fixture({covered:'2026-10-06T08:00:00.000Z'});await tick(t,1000);
  let attempts=0;t.onPublication(()=>{attempts++;if(attempts===1){t.runtime.noteChange({urgent:true});throw new Error('Simulated provider outage');}});
  t.change(true);await tick(t,t.policy.automaticUrgentMs+1000);
  assert.equal(attempts,1);
  assert.equal(t.runtime.backgroundStatus().find(row=>row['job']==='google-drive convergence')?.['reason'],'retry-failure','a failed publication retries as a failure, not as managed recovery');
  await tick(t,20*1000);assert.equal(attempts,1,'same-revision urgency cannot bypass backoff');
  await tick(t,12*1000);assert.equal(attempts,2,'same failed revision retries on the governed backoff');
  cases.push('same-revision urgency obeys backoff');
}
{
  // A manual Device Folder backup owns the provider engine. Drive's urgent
  // automatic backup that falls due meanwhile waits for it instead of
  // publishing alongside, and keeps its provider-busy provenance.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',both:true,manual:true});await tick(t,1000);
  let release=noop;const held=new Promise<void>(resolve=>{release=resolve;});
  t.onPublication(async()=>{if(t.publishedAt.length===1)await held;});
  t.change();const manual=t.runtime.backup('device-folder');await tick(t,1000);
  assert.deepEqual(t.publishedBy.map(row=>row.by),['device-folder'],'the manual Device Folder backup is publishing');
  t.change(true);await tick(t,t.policy.automaticUrgentMs+5000);
  assert.deepEqual(t.publishedBy.map(row=>row.by),['device-folder'],'Drive publishes nothing while the manual backup owns the engine');
  release();await manual;await tick(t,30*1000);
  assert.equal(t.publishedBy.filter(row=>row.by==='google-drive').length,1,'the waiting change reaches Drive once the engine is free');
  assert.ok(triggered(t,'provider-busy'),'and its deferral keeps provider-busy provenance');
  cases.push('an automatic backup waits while a manual one owns the provider');
}
for(const [code,trigger,within] of [['REPOSITORY_SYNC_TURN','sync-turn',16*1000],['REPOSITORY_SYNC_BEHIND','shared-behind',2000]] as const){
  // A manual Drive backup that finds another device saving, or Drive ahead,
  // hands the work to sync: the retry keeps the exact reason it was queued.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true,manual:true});await tick(t,1000);let first=true;
  t.change();t.onPublication(()=>{if(!first)return;first=false;throw Object.assign(new Error('Drive is not ready for this backup'),{code});});
  assert.equal(await t.runtime.backup('google-drive'),false,'the manual backup hands over to sync');
  assert.equal(t.runtime.backgroundStatus().find(row=>row['job']==='google-drive convergence')?.['reason'],trigger,`the queued retry is labelled ${trigger}`);
  await tick(t,within);
  assert.equal(t.publishedAt.length,2,`the ${trigger} retry runs`);
  assert.ok(triggered(t,trigger),`and its run keeps the ${trigger} provenance`);
  cases.push(`a manual backup that meets ${trigger} retries with that reason`);
}
{
  // During a manual Drive attempt a person makes an urgent edit whose
  // deadline passes while the attempt still runs; the attempt then loses its
  // turn. That edit is newer than the failed attempt, so it is not held
  // behind the turn backoff.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true,manual:true});await tick(t,1000);let first=true;
  t.change();t.onPublication(async()=>{if(!first)return;first=false;await t.clock.advance(1000);t.change(true);await t.clock.advance(t.policy.automaticUrgentMs+2000);await t.clock.drainMicrotasks(240);throw Object.assign(new Error('another device is publishing'),{code:'REPOSITORY_SYNC_TURN'});});
  assert.equal(await t.runtime.backup('google-drive'),false,'the manual attempt lost its turn');
  await tick(t,10*1000);
  assert.equal(t.publishedAt.length,2,'the newer edit is backed up before the 15-second turn backoff');
  assert.ok(triggered(t,'important-change'),'as the urgent change it is');
  cases.push('a lost turn does not hold back an edit newer than the attempt');
}
{
  // Drive is ahead and catching up keeps failing. An urgent edit made just
  // before a catch-up retry falls due while that slow retry runs. The failure
  // replaces only the opportunity it attempted: the edit keeps its own prompt
  // run instead of waiting out the two-minute catch-up backoff.
  const id='cp_'+'7'.repeat(32),live:{t:Fixture|null}={t:null},slow={next:false};
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true,
    driveList:async({kind})=>({items:kind==='checkpoint'||kind==='commit'?[driveItem(id,kind,kind+'-7')]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{const own=required(live.t);if(slow.next){slow.next=false;await own.clock.advance(10*1000);await own.clock.drainMicrotasks(240);}throw networkDown();}});
  live.t=t;const syncs=()=>t.diagnosticStarts.filter(row=>row.name==='provider-sync').length;
  await tick(t,10*1000);assert.equal(syncs(),1,'signing in tries to catch up, and fails');
  const retryAt=Date.parse(String(t.runtime.backgroundStatus().find(row=>row['job']==='google-drive convergence')?.['nextEligibleAt']||''));
  await t.clock.advance(retryAt-1000-t.clock.now());await t.clock.drainMicrotasks(240);t.change(true);slow.next=true;
  await tick(t,50*1000);
  assert.equal(syncs(),3,'after the slow retry fails, the edit gets its own run within seconds, not after the two-minute catch-up backoff');
  assert.equal(Reflect.get(Object(t.diagnosticStarts.filter(row=>row.name==='provider-convergence').at(-1)?.details),'trigger'),'important-change','and runs as the urgent change it is');
  cases.push('a failed catch-up keeps an urgent edit that fell due while it ran');
}
{
  // As above, but the catch-up retry falls due while an app update holds
  // background work, and only starts after the urgent edit's deadline. It was
  // eligible before that deadline, so its failure still leaves the edit its
  // own prompt run: eligibility, not the late start, decides.
  const id='cp_'+'6'.repeat(32);
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true,
    driveList:async({kind})=>({items:kind==='checkpoint'||kind==='commit'?[driveItem(id,kind,kind+'-6')]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{throw networkDown();}});
  const syncs=()=>t.diagnosticStarts.filter(row=>row.name==='provider-sync').length;
  await tick(t,10*1000);assert.equal(syncs(),1,'signing in tries to catch up, and fails');
  const retryAt=Date.parse(String(t.runtime.backgroundStatus().find(row=>row['job']==='google-drive convergence')?.['nextEligibleAt']||''));
  await t.clock.advance(retryAt-1000-t.clock.now());await t.clock.drainMicrotasks(240);t.change(true);
  const release=t.runtime.suspend('pwa-update');await tick(t,10*1000);
  assert.equal(syncs(),1,'the retry waits while the update holds background work');
  release();await tick(t,30*1000);
  const runs=t.diagnosticStarts.filter(row=>row.name==='provider-convergence').map((row):unknown=>Reflect.get(Object(row.details),'trigger'));
  assert.equal(syncs(),3,'the late retry fails and the edit still gets its own prompt run');
  assert.deepEqual(runs.slice(-2),['catch-up-failed','important-change'],'in that order, the edit as the urgent change it is');
  cases.push('a held retry eligible before an urgent deadline leaves that deadline its own run');
}
{
  // Going to the background flushes changes early; Drive answers that it
  // needs an app update. That backoff (20 minutes from the flush) must not
  // push back the change's own automatic deadline, which the flush did not use.
  const t=fixture({covered:'2026-10-06T08:00:00.000Z'});await tick(t,1000);let refused=true;
  t.onPublication(()=>{if(refused)throw Object.assign(new Error('Drive holds a newer version'),{code:'REPOSITORY_SYNC_NEEDS_UPDATE'});});
  const start=t.clock.now();t.change();await tick(t,MINUTE);
  await t.runtime.flushAutomatic('pagehide');await t.clock.drainMicrotasks(240);refused=false;
  assert.equal(t.publishedAt.length,2,'both flush rounds were refused');
  await tick(t,20*MINUTE);
  assert.equal(t.publishedAt.length,3,'the change still backs up at its own 20-minute deadline');
  assert.ok(required(t.publishedAt[2])-start<=20*MINUTE+5000,'not 20 minutes after the refused flush');
  cases.push('a refused early flush keeps the automatic deadline it did not use');
}
{
  // The pending-retry state cannot be read when an urgent backup falls due.
  // An unknown state is not an absent one: the run retries as such, then backs up.
  let unreadable=true;
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',pendingReadFails:()=>unreadable});await tick(t,1000);
  t.change(true);await tick(t,t.policy.automaticUrgentMs+1000);
  assert.equal(t.publishedAt.length,0,'nothing is published on an unknown retry state');
  assert.equal(t.runtime.backgroundStatus().find(row=>row['job']==='google-drive convergence')?.['reason'],'state-read-failed','the run retries as an unreadable state, not as managed recovery');
  unreadable=false;await tick(t,3*MINUTE);
  assert.equal(t.publishedAt.length,1,'once readable, the change backs up on the retry ladder');
  cases.push('an unreadable retry state retries under its own reason');
}
for(const [reason,preserveManagedSync,kept] of [['sync',true,true],['sync',false,false],['pwa-update',true,false]] as const){
  // Managed recovery started by a sync holds background work with
  // preserveManagedSync, and that sync's own catch-up survives the hold.
  // Without the flag, or under any other hold (an app update), it is cancelled.
  const id='cp_'+'5'.repeat(32),gate={open:noop,waiting:false};
  const t=fixture({covered:'2026-10-06T08:00:00.000Z',shared:true,
    driveList:async({kind})=>({items:kind==='checkpoint'||kind==='commit'?[driveItem(id,kind,kind+'-5')]:[],overflow:false,ignored:0}),
    driveDownload:async()=>{if(!gate.waiting){gate.waiting=true;await new Promise<void>(resolve=>{gate.open=resolve;});}throw networkDown();}});
  await tick(t,10*1000);
  assert.ok(gate.waiting&&t.importsCancelled.length===0,'a catch-up is running');
  const release=t.runtime.suspend(reason,{preserveManagedSync});await t.clock.drainMicrotasks(240);
  assert.equal(t.importsCancelled.length,kept?0:1,kept?'the sync that began managed recovery keeps running under its own hold':`a ${reason} hold${preserveManagedSync?'':' without preserveManagedSync'} cancels the running sync`);
  gate.open();release();await tick(t,5000);
  cases.push(`a ${reason} hold ${preserveManagedSync?'preserving':'without preserving'} managed sync ${kept?'keeps':'cancels'} the catch-up`);
}
assert.equal(cases.length,29,'every scenario ran');
console.log(JSON.stringify({status:'PASS',suite:'automatic-provider-backup',productionRuntime:true,cases},null,2));
