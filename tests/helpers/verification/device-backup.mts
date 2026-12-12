import {readCoreScript} from '../core-script.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createDeviceFolderWorld,IDENTITIES,MINUTE,DAY} from '../device-folder-world.mts';

// The Device Folder is one location of the shared backup engine; see the
// world helper for what runs for real.
import {method,registeredExports} from '../registered-exports.mts';
import {field} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import {folderStoragePort,deviceControllerPort,deviceRuntimePort} from '../device-folder-ports.mts';
import {deferred} from '../async-tools.mts';
function world(options:Parameters<typeof createDeviceFolderWorld>[0]={}){
 const w=createDeviceFolderWorld(options);
 return {...w,get pickerCalls(){return w.pickerCalls;},controller:deviceControllerPort(w.controller),runtime:deviceRuntimePort(w.runtime),storageFor:(...args:Parameters<typeof w.storageFor>)=>folderStoragePort(w.storageFor(...args)),
 providerConfiguration:()=>{const config=w.providerConfiguration();return {automaticConfigured:()=>method(config,'automaticConfigured')(),authorize:async()=>method(config,'authorize')()};},note:()=>jsonString(w.note())};
}
const cases:string[]=[];
async function test(name:string,run:()=>Promise<void>){await run();cases.push(name);}

// Real host reset recovery must wait for the Device Folder's actual startup
// installation and refreshed permission, or fall through after a bounded wait.
await test('storage reset waits for checked Device Folder readiness, handles denied access and times out safely',async()=>{
  const context=vm.createContext({Object,Symbol,Date,Promise,Error,TypeError,Map,Set,Array,Number,String,Blob,AbortController});
  for(const file of ['internal','backup-recovery-host'])vm.runInContext(readCoreScript(file),context,{filename:file});
  const Recovery=registeredExports(context,'backup-recovery-host'),freeze=Object.freeze;
  function scenario({connected=false}={}){
    let timer:(()=>void)|null=null,refreshes=0,installationCalls=0;const gate=deferred<void>(),diagnostics:unknown[][]=[],state={lastStudyDataSaveAt:null,browserDataClearedAt:null};
    const controller=method(Recovery,'createStorageReset')(freeze({
      authority:freeze({canMutate:()=>true,captureOrigin:()=>()=>{}}),
      canonical:freeze({dailyRecordsList:async()=>[],notesReadFreshPayload:async()=>({}),activeSessionLoad:async()=>({ok:true,value:null,error:null,storage:{idb:true,local:false}}),planDataRead:async()=>({draft:null,savedPlans:[]}),attachmentsList:async()=>[],pendingReviewsList:async()=>[],savedDayDeletions:async()=>[],noteDeletions:async()=>[]}),
      writeback:freeze({installationKeep:()=>true,notesRecover:()=>true,planRewrite:()=>true,settingsFlush:()=>true,hasTasks:()=>false,writeLiveDraft:async()=>({ok:true,value:null,error:null,storage:{idb:true,local:false}})}),
      provider:freeze({history:async()=>({available:false,entries:[]}),restoreRepositoryProviderVersion:async()=>null,bringInRepositoryProvider:async()=>null,syncRepositoryProvider:async()=>null,list:()=>[],locationStatus:()=>null,suspendBackground:()=>({settled:Promise.resolve(),release:()=>true}),connected:()=>false}),
      device:freeze({status:()=>({connected}),connect:async()=>true,install:async()=>{installationCalls++;await gate.promise;},refreshPermission:async()=>{refreshes++;return {};},rememberAfterStorageReset:async()=>true}),
      storage:freeze({health:()=>({...state}),updateHealth:(value:object)=>Object.assign(state,value),storedHealth:()=>({...state}),indexedDbLifecycle:()=>({resets:0,startedFresh:false})}),
      presentation:freeze({restoreChoices:()=> 'a backup',openRestore:()=>false,confirm:async()=>false,notify:()=>{},emit:()=>{},resolve:()=>{},subscribe:()=>()=>{}}),
      ownership:freeze({announceStorageReset:()=>{}}),mutation:freeze({settled:async()=>{}}),background:freeze({wake:()=>{}}),session:freeze({hasBlocking:()=>false,suspend:async()=>{}}),view:freeze({refreshAfterWriteback:()=>{}}),
      readiness:freeze({reconcileStartupChangeClock:async()=>true}),diagnostics:freeze({capture:(...parts:unknown[])=>diagnostics.push(parts)}),
      environment:freeze({now:()=>Date.now(),nowIso:()=>new Date().toISOString(),setTimeout:(callback:()=>void)=>{timer=callback;return 1;},clearTimeout:()=>{timer=null;}})
    }));
    let done=false;const handling=Promise.resolve(method(controller,'handle')({detectedAt:'2026-10-31T02:00:00.000Z'})).then(()=>{done=true;});
    return {handling,done:()=>done,release:()=>gate.resolve(),expire:()=>timer?.(),refreshes:()=>refreshes,installationCalls:()=>installationCalls,diagnostics};
  }
  const delayed=scenario({connected:true});await Promise.resolve();await Promise.resolve();assert.equal(delayed.done(),false,'a pending installation cannot masquerade as Device Folder readiness');
  delayed.release();await delayed.handling;assert.equal(delayed.installationCalls(),1);assert.equal(delayed.refreshes(),1);
  const denied=scenario({connected:false});denied.release();await denied.handling;assert.equal(denied.installationCalls(),1);assert.equal(denied.refreshes(),1,'denied or unchosen folder still completes the bounded permission read');
  const stalled=scenario({connected:true});stalled.expire();await stalled.handling;assert.ok(stalled.diagnostics.some(row=>String(row[0]).includes('device-ready')),'stalled browser readiness is bounded and diagnosed');
  stalled.release();await Promise.resolve();await Promise.resolve();assert.equal(stalled.done(),true,'late permission result does not reopen a timed-out recovery decision');
});

await test('critical Device Folder scans distrust same-size and same-time cached digests',async()=>{
  const w=world(),folder=w.directory(),checkpointId=await w.plant(folder),storage=w.storageFor(()=>folder);
  const before=required((await storage.list({kind:'checkpoint'})).items.find(item=>item.id===checkpointId));
  assert.ok(before?.history,'initial canonical version must be verified for listing');
  const root=await folder.getDirectoryHandle(IDENTITIES.root),directory=await root.getDirectoryHandle(IDENTITIES.checkpoints),handle=await directory.getFileHandle(checkpointId+'.sdcheckpoint');
  const oldText=await (await handle.getFile()).text(),newText=oldText.replace('"version":9','"version":7');
  assert.notEqual(newText,oldText);assert.equal(newText.length,oldText.length);
  const writer=await handle.createWritable({keepExistingData:false});await writer.write(newText);await writer.close();
  const ordinary=required((await storage.list({kind:'checkpoint'})).items.find(item=>item.id===checkpointId));
  assert.equal(ordinary.remoteVersion,before.remoteVersion,'same-timestamp mutation reproduces a metadata cache alias');
  assert.equal(ordinary.digest,before.digest,'ordinary listing is intentionally cached');
  const critical=required((await storage.list({kind:'checkpoint',freshDigests:true})).items.find(item=>item.id===checkpointId));
  assert.notEqual(critical.digest,before.digest,'critical scan must hash current on-disk bytes');
  assert.equal(critical.unreadable,true,'a changed manifest cannot keep its former verified summary');
  await assert.rejects(()=>storage.delete(before),/changed checksum before deletion/u,'stale digest must never authorize deletion');
  let checks=0;const protectedStorage=storage.beginOperation({checkProtection:async()=>{if(++checks===2)throw new Error('QA authority lost before deletion');}});
  await assert.rejects(()=>protectedStorage.delete(critical),/QA authority lost before deletion/u);assert.equal((await storage.list({kind:'checkpoint',freshDigests:true})).items.some(item=>item.id===checkpointId),true,'loss after the file proof must leave the verified file intact');
});

await test('a browser without folder access never registers a location and every backup path stays quiet',async()=>{
  const w=world({supported:false});await w.controller.install();
  assert.equal(w.controller.status()['mode'],'unsupported');assert.equal(w.controller.cancelForeground('unsupported'),false);assert.equal(w.controller.wake(),true);assert.equal(await w.controller.deleteBackups(),'');assert.equal(w.runtime.list({hosted:true}).length,0);
  assert.equal(await w.controller.backupNow(),false);w.change(true);await w.runtime.flushAutomatic('app-hidden');await w.tick(30*MINUTE);
  assert.equal(w.published.length,0);assert.equal(w.runtime.automaticActive(),false);assert.equal(w.runtime.automaticWaiting(),false);assert.equal(w.notices.length,0);
});

await test('choosing an empty folder opens the picker from the click and makes the first backup at once',async()=>{
  const w=world();await w.controller.install();assert.equal(w.controller.status()['mode'],'off');
  assert.equal(w.providerConfiguration().automaticConfigured(),false,'a supported but unchosen Device Folder is not a configured automatic destination');
  const folder=w.directory();w.choose(folder);
  const connecting=w.controller.connect();assert.equal(w.pickerCalls,1,'the picker opens before anything is awaited');
  await connecting;await w.settle();
  assert.equal(w.controller.status()['connected'],true);assert.equal(w.providerConfiguration().automaticConfigured(),true,'a chosen Device Folder remains a configured automatic destination');assert.equal(w.published.length,1,'the first backup is made at once');assert.equal((await w.commits(folder)).length,1);
  assert.equal(field(w.settingsStore.get('deviceFolder'),'directoryHandle'),folder,'the folder is remembered');
  assert.ok(w.controller.status()['lastBackupAt'],'the row shows when it was last verified');assert.deepEqual(await w.locks(folder),[],'no lock files remain');
  assert.equal(w.controller.cancelForeground('No active Device Folder operation.'),false,'Cancel is a quiet no-op when no foreground Device Folder operation is active');
});

await test('automatic backups follow the shared cadence: 20 minutes, seconds after a key moment, at once when hidden',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  const base=w.published.length,start=w.clock.now();
  w.change();await w.tick(10*MINUTE);w.change();await w.tick(9*MINUTE);
  assert.equal(w.published.length,base,'later changes do not restart the countdown, and nothing runs before it ends');
  assert.equal(w.controller.status()['pending'],true,'the row says changes are waiting');
  await w.tick(MINUTE+5000);assert.equal(w.published.length,base+1);assert.ok(required(w.published.at(-1)).at-start<=20*MINUTE+5000);
  w.change(true);await w.tick(5000);assert.equal(w.published.length,base+2,'a key moment backs up within seconds');
  w.change();await w.tick(MINUTE);assert.equal(w.published.length,base+2);await w.runtime.flushAutomatic('app-hidden');await w.settle();
  assert.equal(w.published.length,base+3,'going to the background backs up waiting changes at once');
  assert.equal(w.controller.status()['pending'],false);
});

await test('a folder that already holds backups is not published to on choose; the next change is',async()=>{
  const shared=world(),folder=shared.directory();await shared.controller.install();shared.choose(folder);await shared.controller.connect();await shared.settle();
  assert.equal((await shared.commits(folder)).length,1);
  const w=world({start:'2026-10-06T09:00:00.000Z'});await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  assert.equal(w.published.length,0,'choosing a folder with backups writes nothing');
  assert.match(w.note(),/Existing Study Director backups found/u);assert.equal(w.runtime.automaticWaiting(),false);
  await w.tick(30*MINUTE);assert.equal(w.published.length,0,'no change, no backup');
  w.change();await w.tick(21*MINUTE);assert.equal(w.published.length,1,'this device backs up from its next change');assert.equal((await w.commits(folder)).length,2);
});

await test('a stored folder is prepared in the background only once the shared gate opens',async()=>{
  const w=world(),folder=w.directory();w.store(folder,'2026-10-06T07:00:00.000Z');w.setBlocker('storage-reset');
  await w.controller.install();await w.settle();await w.tick(MINUTE);
  assert.deepEqual([folder.names(),w.controller.status()['repositoryName']],[[],''],'nothing is written to the folder while background work is held');
  w.setBlocker('');w.controller.wake();await w.settle();await w.tick(MINUTE);
  assert.equal(w.controller.status()['repositoryName'],'Study Director - QA - Test Device','the folder is prepared once the gate opens');
});

await test('only the writing tab prepares the folder, under the profile lock',async()=>{
  let held=0;const counting=async(work:()=>unknown)=>{held++;return work();};
  const w=world({lock:counting}),folder=w.directory();w.store(folder,'2026-10-06T07:00:00.000Z');w.setCanMutate(false);
  await w.controller.install();await w.settle();
  assert.equal(await w.controller.backupNow(),false,'a reading tab does not prepare the folder');
  assert.deepEqual(folder.names(),[],'and writes nothing to it');
  w.setCanMutate(true);assert.equal(await w.controller.backupNow(),true,'the writing tab prepares it and backs up');
  assert.equal(held,1,'preparation runs under the profile lock');
});

await test('a stored folder found on start backs up waiting changes only while local data is present',async()=>{
  const w=world(),folder=w.directory();w.store(folder,'2026-10-06T07:00:00.000Z');w.setLocalEmpty(true);
  // The backup folder inside it is settled just after start, in the background.
  await w.controller.install();await w.settle();assert.equal(w.controller.status()['connected'],true);await w.tick(MINUTE);
  assert.equal(w.published.length,0,'an emptied browser never becomes the newest version');
  w.setLocalEmpty(false);w.runtime.wakeBackground('activation');await w.tick(MINUTE);
  assert.equal(w.published.length,1,'with local data present, start-up catches up without waiting for an edit');
});

await test('a folder that needs permission again asks once, never prompts on its own, and catches up after Allow access',async()=>{
  const w=world(),folder=w.directory({permission:'prompt'});w.store(folder,'2026-10-06T07:00:00.000Z');
  await w.controller.install();assert.equal(w.controller.status()['mode'],'permission');assert.equal(folder.requests,0,'start-up never prompts');
  assert.equal(w.permissionNotices().length,1);assert.notEqual(field(w.permissionNotices()[0],'persistent'),true,'the notice can be dismissed');
  await w.controller.refreshPermission();w.change();await w.tick(25*MINUTE);
  assert.equal(w.permissionNotices().length,1,'one notice per launch');assert.equal(w.published.length,0,'nothing is written without permission');
  const allowing=w.controller.connect();assert.equal(folder.requests,1,'the permission prompt opens from the click');await allowing;await w.tick(5000);
  assert.equal(w.controller.status()['connected'],true);assert.equal(w.published.length,1,'changes made meanwhile are backed up');assert.equal(field(w.settingsStore.get('deviceFolder'),'directoryHandle'),folder,'the same folder is kept');
});

await test('denied permission on a remembered folder preserves the connection record and existing backups',async()=>{
  const w=world(),folder=w.directory({grant:'denied'});await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  const commits=await w.commits(folder),root=await folder.getDirectoryHandle(IDENTITIES.root),commitDir=await root.getDirectoryHandle(IDENTITIES.commits);
  const snapshot=async()=>Promise.all(commits.map(async name=>[name,await (await (await commitDir.getFileHandle(name)).getFile()).text()]));
  const priorBytes=await snapshot();folder.permission='prompt';await w.controller.refreshPermission();await w.controller.connect();
  assert.equal(folder.requests,1);assert.equal(w.controller.status()['connected'],false);assert.match(w.note(),/access is blocked by the browser/u);
  assert.equal(field(w.settingsStore.get('deviceFolder'),'directoryHandle'),folder);assert.deepEqual(await w.commits(folder),commits);
  w.change(true);await w.tick(30*MINUTE);assert.equal(w.published.length,1,'denied permission never publishes or discards a backup');
  assert.deepEqual(await snapshot(),priorBytes,'denied permission preserves every committed marker byte');
  const restarted=world();restarted.store(folder);await restarted.controller.install();await restarted.settle();
  assert.equal(restarted.controller.status()['connected'],false,'restart does not invent granted permission');assert.deepEqual(await restarted.commits(folder),commits);assert.deepEqual(await snapshot(),priorBytes);
});

await test('overlapping passive permission queries publish only the newest observation',async()=>{
  const w=world(),folder=w.directory();w.store(folder);await w.controller.install();await w.settle();
  const pending:((value:string)=>void)[]=[];folder.queryPermission=()=>new Promise<string>(resolve=>pending.push(resolve));
  const old=w.controller.refreshPermission(),recent=w.controller.refreshPermission();
  assert.equal(pending.length,2,'independent activation checks can overlap');
  required(pending[1])('denied');await recent;
  assert.equal(w.controller.status()['permission'],'denied');assert.equal(w.controller.status()['connected'],false);
  required(pending[0])('granted');await old;
  assert.equal(w.controller.status()['permission'],'denied','late stale grant cannot resume automatic backup');
  assert.equal(w.controller.status()['stalePermissionResponses'],1);
  assert.equal(folder.requests,0,'passive refresh never prompts the browser');
  const earlier=w.controller.refreshPermission(),newest=w.controller.refreshPermission();
  required(pending[3])('granted');await newest;
  required(pending[2])('denied');await earlier;
  assert.equal(w.controller.status()['permission'],'granted','late stale denial cannot revoke a newer grant');
  assert.equal(w.controller.status()['connected'],true);
  assert.equal(w.controller.status()['stalePermissionResponses'],2);
});

await test('gesture regrant cannot be undone by an earlier permission refresh',async()=>{
  const w=world(),folder=w.directory();w.store(folder);await w.controller.install();await w.settle();
  const oldResult=deferred<string>();folder.queryPermission=()=>oldResult.promise;
  const outdated=w.controller.refreshPermission();
  folder.permission='prompt';
  const regrant=w.controller.connect();
  assert.equal(folder.requests,1,'requestPermission begins synchronously in click activation');
  assert.equal((await w.controller.refreshPermission())['stalePermissionResponses'],0,'passive refresh stays quiet while connecting');
  await regrant;
  oldResult.resolve('denied');await outdated;
  assert.equal(w.controller.status()['permission'],'granted');
  assert.equal(w.controller.status()['connected'],true,'stale denial does not disable the manually regranted folder');
  assert.equal(w.controller.status()['stalePermissionResponses'],1);
  assert.equal(folder.requests,1,'no background prompt was added');
});

await test('a provider authorization cannot be overturned by a prior passive refresh',async()=>{
  const w=world(),folder=w.directory({permission:'prompt'});w.store(folder);await w.controller.install();
  const oldResult=deferred<string>();let checks=0;folder.queryPermission=()=>{
    checks++;
    return checks===1?oldResult.promise:Promise.resolve('prompt');
  };
  const old=w.controller.refreshPermission(),authorized=w.providerConfiguration().authorize();
  await authorized;
  assert.equal(folder.requests,1,'only explicit authorization requests folder access');
  oldResult.resolve('denied');await old;
  assert.equal(w.controller.status()['permission'],'granted');
  assert.equal(w.controller.status()['stalePermissionResponses'],1);
  assert.equal(w.controller.status()['connected'],true);
});

await test('disconnect and folder replacement invalidate an outstanding permission read',async()=>{
  const w=world(),oldFolder=w.directory();w.store(oldFolder);await w.controller.install();await w.settle();
  const oldResult=deferred<string>();oldFolder.queryPermission=()=>oldResult.promise;
  const pending=w.controller.refreshPermission();
  await w.controller.disconnect();
  assert.equal(w.controller.status()['mode'],'off');
  const newFolder=w.directory();newFolder.name='replacement-folder';w.choose(newFolder);
  await w.controller.connect();await w.settle();
  oldResult.resolve('denied');await pending;
  assert.equal(w.controller.status()['connected'],true);
  assert.equal(w.controller.status()['folderName'],'replacement-folder');
  assert.equal(w.controller.status()['permission'],'granted');
  assert.equal(w.controller.status()['stalePermissionResponses'],1);
});

await test('cancelling the picker or refusing permission leaves a clean, unconnected state',async()=>{
  const w=world();await w.controller.install();
  w.choose(Object.assign(new Error('The user aborted a request.'),{name:'AbortError'}));await w.controller.connect();
  assert.equal(w.controller.status()['mode'],'off');assert.equal(w.note(),'Folder selection was cancelled.');assert.equal(w.settingsStore.size,0);
  w.choose(w.directory({permission:'prompt',grant:'denied'}));await w.controller.connect();
  assert.equal(w.controller.status()['connected'],false);assert.match(w.note(),/Write permission was not granted/u);assert.equal(w.settingsStore.size,0);assert.equal(w.published.length,0);
});

await test('a deleted repository folder heals in the next backup; a deleted chosen folder is forgotten cleanly',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  await folder.removeEntry(IDENTITIES.root);w.change(true);await w.tick(10*1000);
  assert.equal((await w.commits(folder)).length,1,'the repository is recreated in the same backup');
  folder.markRemoved();w.change(true);await w.tick(10*1000);
  assert.equal(w.controller.status()['connected'],false);assert.equal(w.controller.status()['mode'],'off');assert.equal(w.settingsStore.size,0,'the dead folder is forgotten');
  assert.match(w.note(),/no longer available/u);
  w.change();await w.tick(30*MINUTE);assert.equal(w.runtime.automaticActive(),false,'nothing keeps trying');
});

await test('Turn off forgets the folder and stops automatic backups; the backups stay in the folder',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  await w.controller.disconnect();assert.equal(w.controller.status()['connected'],false);assert.equal(w.settingsStore.size,0);
  w.change(true);await w.tick(30*MINUTE);assert.equal(w.published.length,1,'no automatic backups after turning off');assert.equal((await w.commits(folder)).length,1,'existing backups are untouched');
  assert.equal(required(w.runtime.list({hosted:true})[0])['connected'],false);
});

await test('after a browser data clear the open tab writes the folder back',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  w.settingsStore.clear();assert.equal(await w.controller.rememberAfterStorageReset(),true);assert.equal(field(w.settingsStore.get('deviceFolder'),'directoryHandle'),folder);
});

await test('a protected safety version is written in the foreground, listed, and removable; retention bounds the folder',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  const safety=await w.runtime.createProtectedSafety('device-folder','before-clear-library');assert.equal(safety.verified,true);assert.equal(required(w.published.at(-1)).role,'before-restore');
  const history=await w.runtime.history('device-folder',{interactive:false});assert.equal(history.available,true);
  const tiers=history.entries.map(entry=>entry.location['tier']);assert.ok(tiers.includes('before-restore'));assert.ok(tiers.includes('latest'));
  const removed=await w.runtime.removeRepositoryProviderVersion('device-folder',safety.checkpointId,w.captureOrigin());assert.equal(removed['removed'],true);
  assert.ok(!(await w.commits(folder)).includes(safety.checkpointId+'.sdcommit'));
  // Forty days of daily backups keep at most 15 ordinary versions once cleanup runs.
  for(let day=0;day<40;day++){await w.tick(DAY);w.change(true);await w.tick(10*1000);}
  await w.tick(2*MINUTE);assert.ok((await w.commits(folder)).length<=15,`retention keeps the folder bounded (${(await w.commits(folder)).length})`);
  assert.deepEqual(await w.locks(folder),[],'no lock files remain after backups and cleanup');
  assert.deepEqual(w.captures.filter(row=>!/integrity/u.test(row.scope)),[],'nothing unexpected was reported');
});

await test('removing a safety version hands what it had to keep to the shared maintenance job, which collects it later',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  // The safety version holds data no other version uses.
  w.change();await w.tick(1000);
  const safety=await w.runtime.createProtectedSafety('device-folder','before-clear-library');assert.equal(safety.verified,true);
  const removed=await w.runtime.removeRepositoryProviderVersion('device-folder',safety.checkpointId,w.captureOrigin());assert.equal(removed['removed'],true);
  assert.match(jsonString(removed['warning']),/retained until a later maintenance pass/u,'the removal had to keep a recent unreferenced object');
  const kept=(await w.objects(folder)).length;
  await w.tick(3*DAY);
  assert.equal((await w.objects(folder)).length,kept-1,'a later maintenance pass collects the object the removal kept');
});

await test('the Before Clear Library safety version waits for a running automatic backup to stop before it writes',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();await w.tick(MINUTE);
  const gate=deferred<void>(),writes:string[]=[];let held=false,safetyStarted=false;
  folder.faults.beforeClose=async(name:string)=>{if(safetyStarted)writes.push(name);if(!held&&name.endsWith('.sdobject')){held=true;await gate.promise;}};
  w.change(true);
  for(let second=0;second<200&&!held;second++){await w.clock.advance(1000);for(let turn=0;turn<50;turn++)await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(held,true,'an automatic backup is writing its object');
  safetyStarted=true;let settled=false;
  const safety=w.runtime.createProtectedSafety('device-folder','before-clear-library');void safety.then(()=>{settled=true;},()=>{settled=true;});
  for(let turn=0;turn<400;turn++)await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(writes,[],'nothing is written while the automatic backup still holds the folder');assert.equal(settled,false);
  gate.resolve();
  assert.equal((await safety).verified,true,'once it has stopped, the safety version is written and verified');
});

await test('retired backup formats are unreadable and stay untouched',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  const retired=await w.plant(folder,{version:5,at:w.clock.now()+MINUTE});
  const history=await w.runtime.history('device-folder',{interactive:false}),entry=history.entries.find(row=>row.location['checkpointId']===retired);
  assert.equal(entry?.location['tier'],'unreadable');assert.equal(required(entry).counts,null);
  assert.ok((await w.commits(folder)).includes(retired+'.sdcommit'),'history does not convert or delete the unsupported checkpoint');
  assert.equal(history.entries.filter(row=>row.location['tier']==='latest').length,1,'current canonical checkpoints remain available');
});

await test('a version this app cannot read is listed with Remove, cleanup goes on around it, and diagnostics count it',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  // A newer Study Director's version (manifest 10), newer than this device's.
  const newer=await w.plant(folder,{version:10,at:w.clock.now()+MINUTE});
  const history=await w.runtime.history('device-folder',{interactive:false}),listed=history.entries.find(entry=>entry.location['checkpointId']===newer);
  assert.equal(listed?.location['tier'],'unreadable','it is listed as unreadable');assert.equal(required(listed).counts,null,'with no counts it cannot know');
  assert.equal(history.entries.filter(entry=>entry.location['tier']==='latest').length,1,'a readable version is still Latest');
  // Twenty days of backups: cleanup removes the readable versions retention
  // drops, and keeps the one it cannot read.
  for(let day=0;day<20;day++){await w.tick(DAY);w.change(true);await w.tick(10*1000);}
  await w.tick(2*MINUTE);
  const kept=await w.commits(folder);assert.ok(kept.includes(newer+'.sdcommit'),'the unreadable version is kept');assert.ok(kept.length<=16,`readable versions were cleaned up around it (${kept.length})`);
  const formats=()=>w.runtime.diagnosticConnections().find(row=>row.id==='device-folder')?.formats;
  assert.equal(field(formats(),'unreadable'),1,'diagnostics count the unreadable version');
  // Remove works only for it; a readable version is refused.
  await assert.rejects(()=>w.runtime.removeRepositoryProviderVersion('device-folder',required(w.published.at(-1)).checkpointId,w.captureOrigin()),/no longer this device's safety version or unreadable/u);
  const removed=await w.runtime.removeRepositoryProviderVersion('device-folder',newer,w.captureOrigin());assert.equal(removed['removed'],true);assert.equal(removed['kind'],'unreadable');
  assert.ok(!(await w.commits(folder)).includes(newer+'.sdcommit'),'its commit is gone');assert.equal(field(formats(),'unreadable'),0);
  const after=await w.runtime.history('device-folder',{interactive:false});assert.ok(after.entries.every(entry=>entry.location['tier']!=='unreadable'));
  assert.deepEqual(await w.locks(folder),[],'no lock files remain');
});

await test('deleting Device Folder backups disconnects first and preserves unrelated folder contents',async()=>{
  const w=world(),folder=w.directory();await w.controller.install();w.choose(folder);await w.controller.connect();await w.settle();
  await folder.getDirectoryHandle('unrelated',{create:true});
  const deleted=await w.controller.deleteBackups();
  assert.equal(deleted,IDENTITIES.root);assert.equal(w.controller.status()['connected'],false);assert.equal(w.settingsStore.size,0);
  await assert.rejects(()=>folder.getDirectoryHandle(deleted),(error:unknown)=>field(error,'name')==='NotFoundError');
  assert.ok(await folder.getDirectoryHandle('unrelated'),'only the profile backup repository is deleted');
  w.change(true);await w.tick(30*MINUTE);assert.equal(w.published.length,1,'deletion leaves automatic backup disconnected');
});

console.log(JSON.stringify({status:'PASS',suite:'device-backup',productionEngine:true,cases},null,2));
