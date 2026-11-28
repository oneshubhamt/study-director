import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject} from './read-verification.mts';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(HERE,'../../..');
const read=(relative:string)=>readScript(path.join(ROOT,relative));
// Deterministic import-while-Review-open lifecycle fixture.
for(const file of ['source/core/internal.ts','source/core/session-lifecycle.ts'])vm.runInThisContext(read(file),{filename:file});
const Lifecycle=registeredExports(globalThis,'session-lifecycle');
const primary=true;
function revisionOf(value:unknown){const revision=jsonObject(value)['revision'];if(typeof revision!=='number')throw Error('Invalid lifecycle revision');return revision;}
function deferred<T>(){let resolve:(value:T)=>void=()=>{throw Error('Uninitialized gate');};const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}
let repository={Area:{key:'Area',text:'before'}};
const oldField={value:'stale rendered value',bound:true,disabled:false,revision:0};
const currentField={value:'before',bound:true,disabled:false,revision:0};
let lifecycleRevision=0;
const coordinator=method(Lifecycle,'createCoordinator')(Object.freeze({hooks:Object.freeze({
  canMutate:()=>primary,
  flushPending:()=>true,
  prepare:(context:unknown)=>{
    lifecycleRevision=revisionOf(context);
    for(const field of [oldField,currentField]){field.bound=false;field.disabled=true;field.revision=lifecycleRevision;}
  },
  reconcile:(context:unknown)=>{
    currentField.value=repository.Area.text;
    currentField.bound=true;currentField.disabled=false;currentField.revision=revisionOf(context);
  },
  complete:(context:unknown)=>{if(!jsonObject(context)['reconciled'])currentField.disabled=true;},
  capture:()=>false
})}));
method(coordinator,'reconcile')('startup-ready');
const commit=(field:typeof oldField)=>{
  if(method(coordinator,'canWrite')()!==true||!field.bound||field.disabled||field.revision!==lifecycleRevision)return false;
  repository.Area={...repository.Area,text:field.value};return true;
};
oldField.value='stale overwrite';
await method(coordinator,'run')('imported-notes',{},async()=>{
  assert.equal(commit(oldField),false,'retained Review field must be unable to write during import');
  repository={Area:{key:'Area',text:'imported canonical'}};
});
assert.equal(currentField.value,'imported canonical','UI hydrates only after repository import');
assert.equal(commit(oldField),false,'retained pre-import field stays invalid after reconciliation');
currentField.value='valid post-import edit';
assert.equal(commit(currentField),true);
assert.equal(repository.Area.text,'valid post-import edit');

// A failed import must not re-enable a previously bound editor or replace
// the last committed repository state. Retry must hydrate the replacement.
const beforeFailedImport=JSON.stringify(repository);
await assert.rejects(async()=>method(coordinator,'run')('imported-notes',{},async()=>{
  assert.equal(commit(currentField),false);
  throw Error('injected import failure');
}),/injected import failure/);
assert.equal(JSON.stringify(repository),beforeFailedImport);
assert.equal(commit(currentField),false,'failed transition remains non-writable');
await method(coordinator,'run')('imported-notes',{},async()=>{repository={Area:{key:'Area',text:'retried import'}};});
assert.equal(currentField.value,'retried import');assert.equal(commit(oldField),false);assert.equal(commit(currentField),true);

console.log(JSON.stringify({
  status:'PASS',lifecycleScenario:'import while Review open',staleEditorRejected:true,canonicalHydrationAfterImport:true
},null,2));

{
  vm.runInThisContext(read('source/core/backup-actions-host.ts'),{filename:'source/core/backup-actions-host.ts'});
  const Host=registeredExports(globalThis,'backup-actions-host');
  class FileInput{value='';files:Blob[]=[];clicks=0;click(){this.clicks++;}}
  const original=Object.getOwnPropertyDescriptor(globalThis,'HTMLInputElement');
  Object.defineProperty(globalThis,'HTMLInputElement',{configurable:true,value:FileInput});
  try{
    const file=new Blob(['fixture']),node=new FileInput(),calls:Blob[]=[];
    let revision=1,mode='native',deviceConnected=true,deviceBackups=0,driveBackups=0,historyOpens=0;
    let resolvePicker:(file:Blob|null)=>void=()=>{throw Error('No pending picker');};
    let releaseDevice:(value:boolean)=>void=()=>{throw Error('No pending backup');};
    let releasePassword:()=>void=()=>{throw Error('No pending password');};
    // This is the controller's simulated canonical boundary, not a real IDB.
    let canonical='previous bytes';const readCanonical=()=>canonical;
    const freeze=Object.freeze,noop=()=>{},controller=freeze({importLocal:async(event:{target:{files:Blob[]}},assertOrigin:()=>void)=>{assertOrigin();const selected=event.target.files[0];assert.ok(selected);const bytes=await selected.text();assertOrigin();canonical=bytes;calls.push(selected);return {verified:true};},cancelStandalone:()=>true});
    const controlOwner=method(Host,'createControls')(freeze({document:{getElementById:(id:string)=>id==='import-file'?node:null},controller,processing:freeze({open:(input:{click():void})=>{if(mode==='fallback'){input.click();return Promise.resolve(null);}const pending=deferred<Blob|null>();resolvePicker=pending.resolve;return pending.promise;}}),protection:freeze({withPassword:async (open:()=>unknown)=>{const pending=deferred<void>();releasePassword=()=>pending.resolve();await pending.promise;return open();}}),device:()=>({status:()=>({connected:deviceConnected}),backupNow:()=>{deviceBackups++;const pending=deferred<boolean>();releaseDevice=pending.resolve;return pending.promise;}}),providers:freeze({connected:(id:string)=>id==='google-drive',backup:async (id:string)=>{assert.equal(id,'google-drive');driveBackups++;return true;}}),presentation:freeze({condition:noop}),verifiedAt:()=>'',timeLabel:()=>'',capture:noop,captureActionAuthority:()=>{const owner=revision;return()=>{if(owner!==revision)throw Error('owner changed');};},resolveFileOpen:noop,foregroundChanged:noop,scheduleSyncStatus:noop,renderProfile:noop,firstStartOpen:()=>false,renderFirstStart:noop,scheduleUpdate:noop,connectDevice:noop,connectDrive:noop,openHistory:()=>{historyOpens++;return true;}}));
    const controls={
      pickImportFile:async()=>method(controlOwner,'pickImportFile')(),
      importLocal:(event:{target:FileInput})=>method(controlOwner,'importLocal')(event),
      cancelStandalone:()=>method(controlOwner,'cancelStandalone')(),
      backUpEverywhere:async()=>method(controlOwner,'backUpEverywhere')(),
      openHistory:async()=>method(controlOwner,'openHistory')()
    };
    let pick=controls.pickImportFile();revision+=2;resolvePicker(file);assert.equal(await pick,false);assert.equal(calls.length,0);
    assert.equal(readCanonical(),'previous bytes','retired native picker preserves the canonical payload');
    pick=controls.pickImportFile();resolvePicker(file);assert.equal(await pick,true);assert.deepEqual(calls,[file]);assert.equal(readCanonical(),'fixture');
    mode='fallback';await controls.pickImportFile();assert.equal(node.clicks,1);revision+=2;node.files=[file];node.value='selected';assert.equal(controls.importLocal({target:node}),false);assert.equal(node.value,'');assert.equal(calls.length,1);
    await controls.pickImportFile();node.files=[file];assert.equal(jsonObject(await controls.importLocal({target:node}))['verified'],true);assert.equal(calls.length,2);
    assert.equal(controls.importLocal({target:node}),false,'fallback ticket is single-use');
    pick=controls.pickImportFile();controls.cancelStandalone();node.files=[file];await pick;assert.equal(controls.importLocal({target:node}),false);
    let backup=controls.backUpEverywhere();assert.equal(deviceBackups,1);revision+=2;releaseDevice(true);assert.equal(await backup,false);assert.equal(driveBackups,0,'retired Device Folder completion cannot start a Drive backup under its successor');
    backup=controls.backUpEverywhere();releaseDevice(true);assert.equal(await backup,true);assert.equal(driveBackups,1,'both connected locations are backed up by the current click');
    deviceConnected=false;assert.equal(await controls.backUpEverywhere(),true);assert.equal(deviceBackups,2);assert.equal(driveBackups,2);
    let history=controls.openHistory();revision+=2;releasePassword();assert.equal(await history,false);assert.equal(historyOpens,0,'retired password prompt cannot open successor history');
    history=controls.openHistory();releasePassword();assert.equal(await history,true);assert.equal(historyOpens,1);
    console.log('PASS: actual BackupActions native/fallback picker, sequential backup, and password-history origin authority');
  }finally{if(original)Object.defineProperty(globalThis,'HTMLInputElement',original);else Reflect.deleteProperty(globalThis,'HTMLInputElement');}
}
