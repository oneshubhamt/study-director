import assert from 'node:assert/strict';
import {readCoreScript} from '../core-script.mjs';
import {registeredExports,method} from '../registered-exports.mts';
import {jsonObject,jsonArray,jsonString} from './read-verification.mts';
import {required} from '../repository-note-ports.mts';
import type {ProfilesInput,ProfileEntry} from '../../../types/profiles.ts';
import {bool,errorMessage} from '../repository-safety-ports.mts';
import vm from 'node:vm';

// Profiles (5.3): the device list of people, each with storage of their own.
// Every page is one profile; the list is shared by every page on the device.
const context=vm.createContext({console,Error,TypeError,Object,Array,String,Number,Map,Set,JSON,Date,Math,Symbol,Promise,RegExp});
Reflect.set(context,'globalThis',context);
for(const file of ['internal','profiles'])vm.runInContext(readCoreScript(file),context,{filename:file});
const module=registeredExports(context,'profiles');
function profile(value:unknown):ProfileEntry {
  const row=jsonObject(value),{from:origin}=row;
  return {id:jsonString(row['id']),scope:jsonString(row['scope']),name:jsonString(row['name']),email:jsonString(row['email']),folder:jsonString(row['folder']),createdAt:jsonString(row['createdAt']),fresh:bool(row['fresh']),from:origin===null?null:jsonString(origin)};
}
function createController(input:Readonly<ProfilesInput>){
  const owner=method(module,'createController')(input),call=(name:string,...args:unknown[])=>method(owner,name)(...args);
  return {current:()=>{const row=call('current');return row===null?null:profile(row);},list:()=>jsonArray(call('list')).map(profile),ensure:(name:string,options?:{fresh?:boolean})=>profile(call('ensure',name,options)),rename:(name:string)=>profile(call('rename',name)),renew:()=>profile(call('renew')),finishFirstStart:()=>profile(call('finishFirstStart')),setAccount:(account:{email?:unknown;folder?:unknown})=>call('setAccount',account),adopt:(id:string)=>bool(call('adopt',id)),bindAccount:(id:string,account:{email:unknown;folder:unknown})=>bool(call('bindAccount',id,account)),add:()=>bool(call('add')),switchTo:(id:string)=>bool(call('switchTo',id)),remove:()=>bool(call('remove')),watch:()=>call('watch'),unsupported:()=>bool(call('unsupported')),collect:async()=>{const row=jsonObject(await call('collect'));return {removed:bool(row['removed']),error:row['error']};}};
}
type Fault={database?:boolean;directory?:string|null;key?:string|null};
const freeze=Object.freeze,REGISTRY='studyDirector.profiles.v1',pattern=/^prof_[a-z0-9]{1,24}_[a-z0-9]{6,12}_[a-f0-9]{8}$/u;

function device(fault:Fault={}){
  const store=new Map<string,string>(),events={reloads:0,databases:[] as string[],directories:[] as string[]},listeners=new Set<(key:string|null)=>void>();let clock=Date.UTC(2026,9,18,9,0,0),counter=0;
  function page(scope=''){
    return createController(freeze({ports:freeze({
      scope:freeze({pattern,registryKey:REGISTRY,scope,separator:'~'}),
      storage:freeze({keys:()=>[...store.keys()],read:()=>store.get(REGISTRY)??null,remove:(key:string)=>{if(fault.key===key)return false;return store.delete(key);},write:(text:string)=>{store.set(REGISTRY,text);for(const listener of listeners)listener(REGISTRY);return true;}}),
      names:freeze({database:'sdmLocalAppDB.v1',directories:freeze(['study-director-assets-v2','study-director-backup-files-v1']),keys:freeze(['studyDirector.theme.v1','studyDirector.noteRescue.v1'])}),
      platform:freeze({deleteDatabase:async (name:string)=>{events.databases.push(name);if(fault.database)throw new Error('QA profile database is blocked');return true;},listen:(handler:(key:string|null)=>void)=>{listeners.add(handler);return ()=>listeners.delete(handler);},now:()=>clock,random:(bytes:number)=>(++counter).toString(16).padStart(bytes*2,'0'),reload:()=>{events.reloads+=1;},removeDirectory:async (name:string)=>{events.directories.push(name);if(fault.directory===name)throw new Error('QA profile directory deletion failed');}}),
      limits:freeze({maxName:60})
    })}));
  }
  return {store,events,listeners,page,list:()=>{const row=jsonObject(JSON.parse(required(store.get(REGISTRY))) as unknown);return {active:jsonString(row['active']),profiles:jsonArray(row['profiles']).map(profile),removing:jsonArray(row['removing']).map(jsonString)};},tick:(ms:number)=>{clock+=ms;}};
}

{
  // Someone new: profile identity is allocated once; naming only changes the label.
  const d=device(),first=d.page('');
  assert.equal(first.current(),null,'no profile before the first start');
  const made=first.ensure('',{fresh:true});
  assert.match(made.id,/^prof_profile_[a-z0-9]{6,12}_[a-f0-9]{8}$/u);assert.equal(made.scope,'','the first profile keeps the plain storage names');assert.equal(made.fresh,true);
  assert.equal(d.list().active,made.id);
  const named=first.rename('  Ana   María ');assert.equal(named.name,'Ana María');assert.equal(named.id,made.id,'renaming never changes profile identity');assert.equal(named.scope,'');
  assert.equal(d.list().active,made.id,'the active profile keeps the same identity after rename');
  first.setAccount({email:' Ana@Example.COM ',folder:'folder-1'});assert.equal(required(first.current()).email,'ana@example.com');assert.equal(required(first.current()).folder,'folder-1');
  assert.equal(first.rename('Ana M').id,named.id,'once a Drive library knows the profile, its id stays');
  assert.equal(first.finishFirstStart().fresh,false);
  first.setAccount({});assert.equal(first.rename('Ana').id,named.id,'after the first start the id never changes with the name');
  assert.equal(first.ensure('Someone else').id,named.id,'ensure keeps an existing profile');
}
{
  // Existing data on a device without a list: its profile is made at once, first start done.
  const d=device(),made=d.page('').ensure('Ben');
  assert.equal(made.fresh,false);assert.equal(made.from,null);assert.match(made.id,/^prof_ben_/u);
  d.store.set(REGISTRY,'{not json');assert.equal(d.page('').current(),null);assert.equal(d.page('').unsupported(),true,'an unreadable profile registry is unsupported, never equivalent to an empty registry');
  d.store.set(REGISTRY,JSON.stringify({version:1,active:'x',profiles:[{id:'bad',scope:''},{id:made.id,scope:'',name:'Ben'},{id:made.id,scope:'prof_dup_mve00000_00000001',name:'Dup'}],removing:[]}));
  assert.deepEqual([...d.page('').list()].map(row=>row.id),[made.id],'known entries remain readable for diagnosis');assert.equal(required(d.page('').current()).name,'Ben');assert.equal(d.page('').unsupported(),true,'a malformed current registry is read-only instead of being normalized on the next write');assert.throws(()=>d.page('').rename('Changed'),/cannot be changed safely|recover the browser profile data/);
}
{
  // Add profile, Cancel (remove) back to where it was added from, and the removed data is deleted.
  const d=device(),first=d.page('');const ana=first.ensure('Ana');
  d.tick(1000);assert.equal(first.add(),true);assert.equal(d.events.reloads,1,'Add profile opens the new profile');
  const added=required(d.list().profiles[1]);assert.equal(added.scope,added.id,'a later profile is scoped by its first id');assert.equal(added.fresh,true);assert.equal(added.from,'','Cancel goes back to the profile that added it');assert.equal(d.list().active,added.id);
  const second=d.page(added.scope);assert.equal(required(second.current()).id,added.id);
  const renamed=second.rename('Ben');assert.equal(renamed.id,added.id,'a fresh added profile keeps its allocated identity when named');assert.equal(renamed.scope,added.scope,'its storage scope stays fixed across rename');
  d.store.set('studyDirector.theme.v1~'+added.scope,'light');d.store.set('studyDirector.theme.v1','dark');
  assert.equal(second.remove(),true);assert.equal(d.events.reloads,2);
  assert.deepEqual(d.list().profiles.map(row=>row.id),[ana.id]);assert.equal(d.list().active,ana.id);assert.deepEqual(d.list().removing,[added.scope]);
  const collected=await first.collect();assert.equal(collected.removed,true);assert.equal(collected.error,null);
  assert.equal(d.store.has('studyDirector.theme.v1~'+added.scope),false,'the removed profile browser storage is deleted');assert.equal(d.store.get('studyDirector.theme.v1'),'dark','the open profile keeps its own');
  assert.deepEqual(d.events.databases,['sdmLocalAppDB.v1~'+added.scope]);assert.deepEqual(d.events.directories,['study-director-assets-v2~'+added.scope,'study-director-backup-files-v1~'+added.scope]);
  assert.deepEqual(d.list().removing,[],'nothing is left to delete');
  assert.equal((await first.collect()).removed,false,'collect runs once per removal');
}
{
  // Switching, and every tab following another tab's switch.
  const d=device(),first=d.page('');const ana=first.ensure('Ana');first.add();const ben=required(d.list().profiles[1]);
  const second=d.page(ben.scope);second.finishFirstStart();
  const reloadsBefore=d.events.reloads;first.watch();second.watch();
  assert.equal(second.switchTo(ben.id),false,'switching to the open profile does nothing');
  assert.equal(second.switchTo(ana.id),true);assert.equal(d.list().active,ana.id);
  assert.equal(d.events.reloads,reloadsBefore+2,'the switching tab reloads, and so does every other tab not on the active profile');
  assert.equal(first.switchTo('prof_nobody_mve00000_00000000'),false,'an unknown profile cannot be opened');
}
{
  // The first profile removed: its plain names, database, folders and the old attachment folder go.
  const d=device(),first=d.page('');const ana=first.ensure('Ana');first.add();const ben=required(d.list().profiles[1]);
  const second=d.page(ben.scope);second.finishFirstStart();second.switchTo(ana.id);
  d.store.set('studyDirector.theme.v1','dark');d.store.set('studyDirector.installationId.v1','inst_iphone_safari_mve00000_abcdef01');d.store.set('studyDirector.noteRescue.v1~'+ben.scope,'{}');
  assert.equal(first.remove(),true);assert.equal(d.list().active,ben.id,'with nothing to go back to, another profile opens');
  await second.collect();
  assert.equal(d.store.has('studyDirector.theme.v1'),false);assert.equal(d.store.has('studyDirector.installationId.v1'),true,'device-wide names stay');assert.equal(d.store.has('studyDirector.noteRescue.v1~'+ben.scope),true,'the open profile keeps its own');
  assert.deepEqual(d.events.databases,['sdmLocalAppDB.v1']);assert.deepEqual(d.events.directories,['study-director-assets-v2','study-director-backup-files-v1']);
}
{
  // Adopting a Drive library id: never another local profile's.
  const d=device(),first=d.page('');first.ensure('Ana');first.add();const ben=required(d.list().profiles[1]),second=d.page(ben.scope);
  const libraryId='prof_ana_mvd00000_0000abcd';
  assert.equal(second.adopt(required(d.list().profiles[0]).id),false,'another local profile id is refused');
  assert.equal(second.adopt('not-an-id'),false);
  assert.equal(second.adopt(libraryId),true);assert.equal(required(second.current()).id,libraryId);assert.equal(required(second.current()).scope,ben.scope,'its storage stays where it is');assert.equal(d.list().active,libraryId);
  assert.equal(second.adopt(libraryId),true,'adopting the id it has changes nothing');
  first.setAccount({email:'other@example.com',folder:'folder-other'});
  const before=d.list();assert.throws(()=>second.bindAccount(libraryId,{email:'other@example.com',folder:'folder-other'}),/another profile/);assert.deepEqual(d.list(),before);
  const newId='prof_new_mvd00000_0000abcd';let writes=0;const observed:ProfileEntry[]=[];d.listeners.add(()=>{writes++;observed.push(required(d.list().profiles.find(row=>row.scope===ben.scope)));});
  assert.equal(second.bindAccount(newId,{email:'new@example.com',folder:'folder-new'}),true);assert.equal(writes,1);assert.deepEqual([required(observed[0]).id,required(observed[0]).email,required(observed[0]).folder],[newId,'new@example.com','folder-new']);assert.equal(d.list().active,newId);
}
{
  // A random collision must never make the registry self-invalidating.
  const d=device(),first=d.page(''),ana=first.ensure('Ana');
  const originalId=ana.id,originalRandomTail=originalId.slice(-8);
  let attempts=0;
  const collisionPage=createController(freeze({ports:freeze({
    scope:freeze({pattern,registryKey:REGISTRY,scope:'',separator:'~'}),
    storage:freeze({keys:()=>[...d.store.keys()],read:()=>d.store.get(REGISTRY)??null,remove:(key:string)=>d.store.delete(key),write:(text:string)=>{d.store.set(REGISTRY,text);return true;}}),
    names:freeze({database:'sdmLocalAppDB.v1',directories:freeze([]),keys:freeze([])}),
    platform:freeze({deleteDatabase:async()=>true,listen:()=>()=>{},now:()=>Date.parse(ana.createdAt),random:()=>{attempts++;return attempts===1?originalRandomTail:'deadbeef';},reload:()=>{},removeDirectory:async()=>true}),
    limits:freeze({maxName:60})
  })}));
  const renewed=collisionPage.renew();
  assert.notEqual(renewed.id,originalId,'renew retries when its first generated identity collides with an existing profile');
  assert.match(renewed.id,/_deadbeef$/u);assert.equal(attempts,2);
  assert.equal(collisionPage.unsupported(),false,'collision recovery leaves the registry canonical');
}

{
  // A new profile's id also becomes its storage scope. After renew/adoption,
  // existing ids and scopes can differ, so allocation must avoid both plus
  // scopes whose deletion is still pending.
  const d=device(),first=d.page('');first.ensure('Ana');first.add();
  const added=required(d.list().profiles[1]),second=d.page(added.scope),renewed=second.renew();
  assert.notEqual(renewed.id,added.scope);assert.equal(renewed.scope,added.scope);
  const parts=added.scope.split('_'),creationMs=parseInt(required(parts[2]),36),scopeTail=required(parts[3]);
  let attempts=0;
  const collisionPage=createController(freeze({ports:freeze({
    scope:freeze({pattern,registryKey:REGISTRY,scope:added.scope,separator:'~'}),
    storage:freeze({keys:()=>[...d.store.keys()],read:()=>d.store.get(REGISTRY)??null,remove:(key:string)=>d.store.delete(key),write:(text:string)=>{d.store.set(REGISTRY,text);return true;}}),
    names:freeze({database:'sdmLocalAppDB.v1',directories:freeze([]),keys:freeze([])}),
    platform:freeze({deleteDatabase:async()=>true,listen:()=>()=>{},now:()=>creationMs,random:()=>{attempts++;return attempts===1?scopeTail:'feedbeef';},reload:()=>{},removeDirectory:async()=>true}),
    limits:freeze({maxName:60})
  })}));
  assert.equal(collisionPage.add(),true);
  const newest=required(d.list().profiles.at(-1));
  assert.notEqual(newest.scope,added.scope,'allocation retries rather than reusing an existing storage scope');
  assert.match(newest.id,/_feedbeef$/u);assert.equal(collisionPage.unsupported(),false);
}

{
  // At most twelve profiles on one device.
  const d=device(),first=d.page('');first.ensure('Ana');
  for(let index=1;index<12;index++){d.tick(1);first.add();}
  assert.equal(d.list().profiles.length,12);assert.throws(()=>first.add(),/most profiles/u);
}
{
  // The last profile: a new, empty profile replaces it, and its data is deleted.
  const d=device(),first=d.page('');const ana=first.ensure('Ana');d.store.set('studyDirector.theme.v1','dark');
  d.tick(1000);assert.equal(first.remove(),true);assert.equal(d.events.reloads,1);
  const fresh=required(d.list().profiles[0]);assert.equal(d.list().profiles.length,1);assert.notEqual(fresh.id,ana.id);
  assert.equal(fresh.scope,fresh.id,'the new profile has storage of its own');assert.equal(fresh.fresh,true);assert.equal(fresh.from,null,'its first start has nothing to cancel back to');
  assert.equal(d.list().active,fresh.id);assert.deepEqual(d.list().removing,['']);
  await d.page(fresh.scope).collect();
  assert.equal(d.store.has('studyDirector.theme.v1'),false,'the deleted profile data goes');assert.deepEqual(d.events.databases,['sdmLocalAppDB.v1']);assert.deepEqual(d.list().removing,[]);
}
{
  // Kept on this device after it was deleted elsewhere: a new id, no Google account, the same storage.
  const d=device(),first=d.page('');first.ensure('Ana');first.setAccount({email:'ana@example.com',folder:'folder-1'});const before=required(first.current());
  d.tick(1000);const kept=first.renew();
  assert.notEqual(kept.id,before.id);assert.match(kept.id,/^prof_ana_/u);assert.equal(kept.scope,before.scope);assert.equal(kept.email,'');assert.equal(kept.folder,'');assert.equal(d.list().active,kept.id);
}
{
  // Clearing the browser's site data empties the list: the page puts back the
  // list it last saw (no reload), so the profile keeps its id and the app's
  // own recovery writes back the rest.
  const d=device(),first=d.page('');first.ensure('Ana');first.setAccount({email:'ana@example.com',folder:'folder-1'});const before=required(first.current());first.watch();
  const reloads=d.events.reloads;d.store.clear();for(const listener of d.listeners)listener(null);
  assert.equal(d.events.reloads,reloads,'a site-data clear does not reload the page');
  assert.deepEqual(first.current(),before,'the profile keeps its id, account and library');
}

{
  // An interrupted removal keeps the only local rescue copy until persistent
  // database AND attachment/backup directories have actually been retired.
  const fault:Fault={database:true},d=device(fault),first=d.page('');first.ensure('Primary');first.add();
  const removed=required(d.list().profiles[1]),second=d.page(removed.scope),key='studyDirector.noteRescue.v1~'+removed.scope;
  d.store.set(key,'unsaved large Note');
  d.store.set('studyDirector.theme.v1','primary-preserved');
  assert.equal(second.remove(),true);
  const databaseFailure=await first.collect();
  assert.equal(databaseFailure.removed,false);assert.match(errorMessage(databaseFailure.error),/database is blocked/u);
  assert.equal(d.store.get(key),'unsaved large Note','a blocked IndexedDB deletion cannot discard the rescue copy');
  assert.deepEqual(d.list().removing,[removed.scope],'failed cleanup remains durably pending');
  const durableIntent=required(d.store.get(REGISTRY));
  const reopened=d.page('');assert.equal(reopened.unsupported(),false);assert.equal(d.store.get(REGISTRY),durableIntent,'reopening must preserve pending removal bytes');
  fault.database=false;fault.directory='study-director-assets-v2~'+removed.scope;
  const directoryFailure=await reopened.collect();
  assert.equal(directoryFailure.removed,false);assert.match(errorMessage(directoryFailure.error),/directory deletion failed/u);
  assert.equal(d.store.get(key),'unsaved large Note','a failed OPFS cleanup cannot discard the rescue copy');
  fault.directory=null;fault.key=key;
  const localFailure=await reopened.collect();
  assert.equal(localFailure.removed,false);assert.match(errorMessage(localFailure.error),/recovery storage could not be cleared/u);
  assert.equal(d.store.get(key),'unsaved large Note','a rejected rescue-key removal is not ignored');
  fault.key=null;
  assert.equal((await reopened.collect()).removed,true,'retry safely finishes removal');
  assert.equal(d.store.has(key),false);assert.deepEqual(d.list().removing,[]);
  assert.equal(d.store.get('studyDirector.theme.v1'),'primary-preserved','another profile remains untouched');
}

// A malformed deletion intent must never coerce to the unscoped first profile.
{
  const d=device(),first=d.page('');first.ensure('Ana');first.add();
  const active=required(d.list().profiles[1]),second=d.page(active.scope),rescue='studyDirector.noteRescue.v1';
  d.store.set(rescue,'unscoped recovery must survive');
  for(const malformed of [null,false,0,[],{},[active.scope]]){
    d.store.set(REGISTRY,JSON.stringify({version:1,active:active.id,profiles:[active],removing:[malformed]}));
    assert.equal(second.unsupported(),true,'non-string deletion intent must fail closed: '+JSON.stringify(malformed));
    assert.equal((await second.collect()).removed,false);
    assert.equal(d.store.get(rescue),'unscoped recovery must survive');
    assert.deepEqual(d.events.databases,[]);assert.deepEqual(d.events.directories,[]);
  }
}
console.log(JSON.stringify({status:'PASS',suite:'profiles',malformedDeletionIntentFailsClosed:true,cases:['stable identity through first-start naming','existing data','add, cancel and delete','switch and follow','first profile removed','adopt a library id','twelve at most','the last profile is replaced by a new one','kept after a deletion elsewhere','kept through a site-data clear']},null,2));
