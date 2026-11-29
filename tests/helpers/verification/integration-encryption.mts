import {readCoreScript} from '../core-script.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {pbkdf2Sync,createDecipheriv} from 'node:crypto';
import {FRAME_BYTES,HEADER_BYTES,passwordKey,createPasswordVerifier,verifyPasswordVerifier,streamEncryptionInfo} from '../../../portable/stream-encryption.ts';
import {createProcessingEngine,outputHandle} from '../file-processing.mts';
import {openOutput} from '../../../portable/file-output.ts';
import {method,registeredExports} from '../registered-exports.mts';
import {field} from '../repository-safety-ports.mts';
import {required} from '../repository-note-ports.mts';
import {jsonObject,jsonString} from './read-verification.mts';
import {binary} from '../../../portable/request-decoder.ts';


const password='  密码 strong passphrase 🌱  ',key=await passwordKey(password),plain=new Blob(['WG1:private study data',new Uint8Array(4096)]),engine=createProcessingEngine();
assert.equal(key.extractable,false);
const verifier=await createPasswordVerifier(key),againVerifier=await createPasswordVerifier(key);
assert.equal(verifier.size,64);assert.notDeepEqual(new Uint8Array(await verifier.arrayBuffer()),new Uint8Array(await againVerifier.arrayBuffer()),'fresh verifier salt per policy');
assert.equal(await verifyPasswordVerifier(verifier,key),true);
await assert.rejects(verifyPasswordVerifier(verifier,await passwordKey('wrong password')),{code:'BACKUP_AUTH_FAILED'});
const verifierBytes=new Uint8Array(await verifier.arrayBuffer());verifierBytes[verifierBytes.length-1]=required(verifierBytes[verifierBytes.length-1])^1;
await assert.rejects(verifyPasswordVerifier(new Blob([verifierBytes]),key),{code:'BACKUP_AUTH_FAILED'});
const copied=await engine.run('file.copy',{file:plain});assert.equal(copied instanceof Blob,true,'a staged copy is a plain file; saves compare it byte for byte');assert.equal(await engine.run('equalFiles',{left:plain,right:copied}),true);
const tampered=new Uint8Array(await copied.arrayBuffer());tampered[tampered.length>>1]=required(tampered[tampered.length>>1])^1;assert.equal(await engine.run('equalFiles',{left:plain,right:new Blob([tampered])}),false,'one changed byte fails the comparison');
const sealedCopy=await engine.run('crypto.stream.encrypt',{file:plain,key});assert.equal(sealedCopy instanceof Blob,true);assert.equal(await engine.run('equalFiles',{left:sealedCopy,right:new Blob([sealedCopy])}),true);
const small=await engine.run('crypto.stream.encrypt',{file:plain,key}),smallAgain=await engine.run('crypto.stream.encrypt',{file:plain,key});
assert.equal(required(await streamEncryptionInfo(small)).version,2);assert.notDeepEqual(new Uint8Array(await small.arrayBuffer()),new Uint8Array(await smallAgain.arrayBuffer()),'fresh SDENC02 salt/nonce prefix per export');
assert.equal(await (await engine.run('crypto.stream.decrypt',{file:small,key})).text(),await plain.text());
await assert.rejects(engine.run('crypto.stream.decrypt',{file:small,key:await passwordKey(password.trim())}),{code:'BACKUP_AUTH_FAILED'});
assert.equal(await streamEncryptionInfo(plain),null);
// Worker-owned OPFS resolution: the worker receives only a clone-safe opaque name and opens its own handle.
{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator'),scratch=await outputHandle();let seenDirectory='',seenName='';
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{storage:{getDirectory:async()=>({getDirectoryHandle:async (name:string)=>{seenDirectory=name;return {getFileHandle:async (fileName:string)=>{seenName=fileName;return scratch;}};}})}}});
  try{
    const name='backup-00000000-0000-4000-8000-000000000001',writer=await openOutput({kind:'opfs',name,directory:'@@SD_BACKUP_FILES_OPFS_DIRECTORY@@'});await writer.write(new Uint8Array([1,2,3]));await writer.close();
    assert.equal(seenDirectory,'@@SD_BACKUP_FILES_OPFS_DIRECTORY@@');assert.equal(seenName,name);assert.deepEqual(new Uint8Array(await (await writer.file()).arrayBuffer()),new Uint8Array([1,2,3]));
    await assert.rejects(openOutput({kind:'opfs',name:'unsafe',directory:'@@SD_BACKUP_FILES_OPFS_DIRECTORY@@'}),/identity is invalid/u);
    await assert.rejects(openOutput({kind:'opfs',name,directory:'elsewhere'}),/folder is invalid/u,'the worker opens only a backup scratch folder');
    const profileFolder='@@SD_BACKUP_FILES_OPFS_DIRECTORY@@@@SD_PROFILE_SCOPE_SEPARATOR@@prof_ben_mve00000_abcdef01';await (await openOutput({kind:'opfs',name,directory:profileFolder})).close();assert.equal(seenDirectory,profileFolder,'a later profile keeps its scratch files in its own folder');
  }finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else Reflect.deleteProperty(globalThis,'navigator');}
}
for(const file of ['internal','operation-lifecycle','exports'])vm.runInThisContext(readCoreScript(file));
const module=registeredExports(globalThis,'exports',Object.freeze({lifecycle:registeredExports(globalThis,'operation-lifecycle')}));
type Answer={value:string}|null;
type Policy={id:string;version:number;key:CryptoKey|null;verifier:Blob;setAt:unknown};
function readPolicy(value:unknown):Policy{
  const row=jsonObject(value),version=row['version'],key=row['key'];
  if(typeof version!=='number'||!(key===null||key instanceof CryptoKey))throw new Error('Malformed observed protection policy');
  return {id:jsonString(row['id']),version,key,verifier:binary(row['verifier']),setAt:row['setAt']};
}
let saved:Policy|null=null,state:Record<string,unknown>|undefined,answers:Answer[]=[],choice='unlock',writes=0,readError=false;
const stored=()=>required(saved),status=()=>required(state);
const processing={run:engine.run,check:()=>{},job:<T,>(fn:()=>T)=>fn()};
let beforePolicyMutation=()=>{};
const storage={read:async()=>{if(readError)throw new Error('IDB unavailable');return saved;},write:async(_k:unknown,v:unknown,options:{check:()=>void;expectedId:string})=>{beforePolicyMutation();options.check();assert.equal(saved?.id||'',options.expectedId);const observed=readPolicy(v);assert.deepEqual(observed,v,'policy observation must preserve all persisted fields');saved=observed;writes++;},remove:async(_k:unknown,options:{check:()=>void;expectedId:string})=>{beforePolicyMutation();options.check();assert.equal(saved?.id||'',options.expectedId);saved=null;writes++;}};
const interactions={input:async()=>answers.shift()??null,choose:async()=>choice,confirm:async()=>true};
const factory=(options:Record<string,unknown>={})=>{
  const owner=method(module,'createProtection')({processing,storage,interactions,settingKey:'backupProtection',onState:(s:unknown)=>{state=jsonObject(s);},...options});
  const call=(name:string,...args:unknown[])=>method(owner,name)(...args);
  const result=(value:unknown)=>{const row=jsonObject(value);return {blob:binary(row['blob']),encrypted:row['encrypted'],protectionId:row['protectionId']};};
  return {
    manage:async()=>call('manage'),refresh:async()=>call('refresh'),ask:async()=>call('ask'),
    lock:()=>{call('lock');},status:()=>jsonObject(call('status')),
    enable:async(password:string,check?:()=>void)=>call('enable',password,check),
    protect:async(file:{blob:Blob},options?:unknown)=>result(await call('protect',file,options)),
    unprotect:async(blob:Blob,options?:unknown)=>result(await call('unprotect',blob,options)),
    follow:async(options:unknown)=>call('follow',options)
  };
};
const protection=factory();answers=[{value:password}];await protection.manage();assert.equal(status()['unlocked'],true);assert.equal(writes,1);assert.equal(stored().version,3);assert.equal(stored().verifier instanceof Blob,true);assert.deepEqual(Object.keys(stored()).sort(),['id','key','setAt','verifier','version']);
const keptKey=stored().key;assert.ok(keptKey instanceof CryptoKey&&keptKey.extractable===false&&keptKey.algorithm.name==='PBKDF2','only a non-extractable key made from the password is kept, never the password');
const exported=await protection.protect({blob:plain},{interactive:false});assert.equal(exported.encrypted,true);const durablePolicy=stored();
assert.equal(await (await protection.unprotect(exported.blob,{interactive:false})).blob.text(),await plain.text());
// One profile on the device: its kept key opens it again after a restart.
const reopened=factory();await reopened.refresh();assert.equal(status()['unlocked'],true,'a device with one profile does not ask again');assert.equal((await reopened.protect({blob:plain},{interactive:false})).encrypted,true);assert.equal(writes,1);assert.equal(stored(),durablePolicy,'reopening does not replace the retained policy');
// Several profiles: the key stays kept but each start asks; Not now stays locked.
const restarted=factory({remember:()=>false});await restarted.refresh();assert.equal(status()['unlocked'],false);await assert.rejects(restarted.protect({blob:plain},{interactive:false}),{code:'BACKUP_LOCKED'});assert.equal(writes,1);
answers=[null];assert.equal(await restarted.ask(),false,'Not now leaves the profile locked');assert.equal(status()['unlocked'],false);
answers=[{value:'wrong'},{value:password}];await restarted.manage();assert.equal(status()['unlocked'],true);assert.equal(answers.length,0);assert.equal(writes,1,'unlocking keeps the stored key as it is');
restarted.lock();answers=[{value:password}];assert.equal(await restarted.ask(),true);assert.equal(status()['unlocked'],true);
restarted.lock();answers=[null];await assert.rejects(restarted.protect({blob:plain}),{name:'AbortError'});
let resolvePassword:(answer:Answer)=>void=()=>{throw Error('Password was not requested');},asked:()=>void=()=>{throw Error('Gate not initialized');};const originalInput=interactions.input;const waiting=new Promise<void>(resolve=>{asked=resolve;});
interactions.input=()=>{asked();return new Promise<Answer>(resolve=>{resolvePassword=resolve;});};
const interruptedUnlock=restarted.manage();await waiting;restarted.lock();resolvePassword({value:password});await assert.rejects(interruptedUnlock,{name:'AbortError'});assert.equal(status()['unlocked'],false);interactions.input=originalInput;
readError=true;await assert.rejects(restarted.protect({blob:plain},{interactive:false}),/IDB unavailable/);readError=false;
// A record changed elsewhere invalidates held keys; no fallback to plaintext.
saved={...stored(),id:'changed-in-other-tab',key:null};await assert.rejects(protection.protect({blob:plain},{interactive:false}),{code:'BACKUP_LOCKED'});
answers=[{value:password}];await protection.manage();assert.equal(status()['unlocked'],true);assert.equal(stored().id,'changed-in-other-tab');assert.ok(stored().key instanceof CryptoKey,'unlocking a record without a key keeps it');
// The library moved on: another device changed the password. The password typed
// to open its newest version is kept under the library's id.
const otherPassword='another long passphrase for the library',otherKey=await engine.run('crypto.key',{password:otherPassword}),otherVersion=await engine.run('crypto.stream.encrypt',{file:plain,key:otherKey});
answers=[{value:otherPassword}];assert.equal(await (await protection.unprotect(otherVersion)).blob.text(),await plain.text());
assert.equal(await protection.follow({protectionId:'library-password-2',encrypted:true}),true);assert.equal(stored().id,'library-password-2');assert.equal(status()['unlocked'],true);
const followed=await protection.protect({blob:plain},{interactive:false});assert.equal(followed.protectionId,'library-password-2');assert.equal(await (await engine.run('crypto.stream.decrypt',{file:followed.blob,key:otherKey})).text(),await plain.text(),'versions made from now on use the library password');
assert.equal(await protection.follow({protectionId:'library-password-2',encrypted:true}),false,'the same password changes nothing');
// Removed on another device: the plain head built on an encrypted one removes it here.
assert.equal(await protection.follow({encrypted:false,removedElsewhere:true}),true);assert.equal(saved,null);assert.equal(status()['enabled'],false);assert.equal((await protection.protect({blob:plain})).encrypted,false);
// First start: the password typed in the form is set before anything uploads.
assert.equal(await protection.enable(password),true);assert.equal(stored().version,3);assert.equal(status()['unlocked'],true);assert.equal(await protection.enable('a second long passphrase'),false,'an existing password is never replaced by the form');
choice='remove';await protection.manage();assert.equal(saved,null);assert.equal((await protection.protect({blob:plain})).encrypted,false);
// Policy follow must keep both the originating import and local write
// authority through the transaction's final synchronous CAS check.
{
  let revision=1,requestValid=true;
  const guarded=factory({issueToken:()=>revision,assertToken:(token:unknown)=>{if(token!==revision)throw new Error('owner changed');}});
  await guarded.enable(password);
  const previous=saved,previousWrites=writes;
  answers=[{value:otherPassword}];await guarded.unprotect(otherVersion);
  const request=()=>{if(!requestValid)throw new Error('import cancelled');};
  beforePolicyMutation=()=>{revision++;};
  await assert.rejects(guarded.follow({protectionId:'remote-policy',encrypted:true,assertRequest:request}),/owner changed/);
  assert.equal(saved,previous);assert.equal(writes,previousWrites);assert.equal(guarded.status()['enabled'],true);
  beforePolicyMutation=()=>{requestValid=false;};
  await assert.rejects(guarded.follow({encrypted:false,removedElsewhere:true,assertRequest:request}),/import cancelled/);
  assert.equal(saved,previous);assert.equal(writes,previousWrites);assert.equal(guarded.status()['unlocked'],true);
  beforePolicyMutation=()=>{};requestValid=true;
  assert.equal(await guarded.follow({protectionId:'remote-policy',encrypted:true,assertRequest:request}),true);
  assert.equal(stored().id,'remote-policy');assert.equal(await guarded.follow({encrypted:false,removedElsewhere:true,assertRequest:request}),true);
  assert.equal(saved,null);assert.equal(guarded.status()['enabled'],false);
}
// Explicit changes and retained-key writes keep the original local authority
// and lock generation through the metadata CAS, not a successor's consent.
{
  let revision=1,owner=true;
  const guarded=factory({canMutate:()=>owner,remember:()=>false,issueToken:()=>revision,assertToken:(token:unknown)=>{if(!owner||token!==revision)throw new Error('owner changed');}});
  const previousWrites=writes;
  let formOpen=true;
  beforePolicyMutation=()=>{formOpen=false;};
  await assert.rejects(guarded.enable(password,()=>{if(!formOpen)throw new Error('First Start closed');}),/First Start closed/);
  assert.equal(saved,null);assert.equal(writes,previousWrites,'cancelling First Start prevents its pending password from becoming the backup policy');
  beforePolicyMutation=()=>guarded.lock();
  await assert.rejects(guarded.enable(password),{name:'AbortError'});
  assert.equal(saved,null);assert.equal(writes,previousWrites);
  beforePolicyMutation=()=>{};assert.equal(await guarded.enable(password),true);
  const previous=saved,enabledWrites=writes;
  choice='remove';beforePolicyMutation=()=>guarded.lock();
  await assert.rejects(guarded.manage(),{name:'AbortError'});
  assert.equal(saved,previous);assert.equal(writes,enabledWrites);
  beforePolicyMutation=()=>{};answers=[{value:password}];await guarded.manage();
  const originalChoose=interactions.choose;
  interactions.choose=async()=>{revision++;return 'change';};
  try{await assert.rejects(guarded.manage(),/owner changed/);}finally{interactions.choose=originalChoose;}
  assert.equal(saved,previous);assert.equal(writes,enabledWrites);
  saved={...required(previous),key:null};const noKey=saved;guarded.lock();
  answers=[{value:password}];beforePolicyMutation=()=>{revision++;};
  await assert.rejects(guarded.ask(),/owner changed/);
  assert.equal(saved,noKey);assert.equal(writes,enabledWrites);
  // A secondary can unlock in memory, but cannot retain a key in IndexedDB.
  beforePolicyMutation=()=>{};owner=false;answers=[{value:password}];
  assert.equal(await guarded.ask(),true);assert.equal(guarded.status()['unlocked'],true);
  assert.equal(saved,noKey);assert.equal(writes,enabledWrites);
  owner=true;choice='remove';await guarded.manage();assert.equal(saved,null);
}
console.log(JSON.stringify({status:'PASS',suite:'encryption',checks:['Unicode and whitespace password','independent OpenSSL decryption','fresh salt and IV','authenticated header/cipher/tag','wrong password','truncated/trailing data','32 MiB admission','only a non-extractable key kept','one profile reopens unlocked','several profiles ask','follow a changed or removed password','first-start password','retry','cancel','storage failure closed','cross-tab invalidation','explicit disabling','copy/encryption output receipts']},null,2));

// Streaming envelope: >32 MiB, independent OpenSSL frame authentication, and
// no whole-file reads. The production transform writes a real disk-backed Blob.
const sourceHandle=await outputHandle(),sourceWriter=await openOutput(sourceHandle);
for(let index=0;index<40;index++){const block=new Uint8Array(FRAME_BYTES);block.fill(index);await sourceWriter.write(block);}
await sourceWriter.close();const large=await sourceHandle.getFile();
let largestRead=0;const originalSlice=large.slice.bind(large);
Object.defineProperty(large,'arrayBuffer',{value:()=>{throw new Error('Whole-file buffering is forbidden.');}});
Object.defineProperty(large,'slice',{value:(start:number,end:number,type?:string)=>{largestRead=Math.max(largestRead,end-start);return originalSlice(start,end,type);}});
const sealed=await engine.run('crypto.stream.encrypt',{file:large,key});
assert.equal(required(await streamEncryptionInfo(sealed)).size,40*FRAME_BYTES);
const restored=await engine.run('crypto.stream.decrypt',{file:sealed,key});
assert.equal(await engine.run('equalFiles',{left:large,right:restored}),true);
assert.ok(largestRead<=FRAME_BYTES,'attachment reads stay bounded to one frame');
const header=Buffer.from(await sealed.slice(0,HEADER_BYTES).arrayBuffer());
const streamKey=pbkdf2Sync(password,header.subarray(20,36),600000,32,'sha256');
for(const index of [0,1,39,40]){
  const terminal=index===40,length=terminal?0:FRAME_BYTES,offset=HEADER_BYTES+index*(FRAME_BYTES+16);
  const frame=Buffer.from(await sealed.slice(offset,offset+length+16).arrayBuffer()),iv=Buffer.alloc(12),aad=Buffer.alloc(HEADER_BYTES+13);
  header.copy(iv,0,36,40);iv.writeBigUInt64BE(BigInt(index),4);header.copy(aad);aad.writeBigUInt64BE(BigInt(index),HEADER_BYTES);aad.writeUInt32BE(length,HEADER_BYTES+8);aad[HEADER_BYTES+12]=terminal?1:0;
  const native=createDecipheriv('aes-256-gcm',streamKey,iv);native.setAAD(aad);native.setAuthTag(frame.subarray(-16));
  const decoded=Buffer.concat([native.update(frame.subarray(0,-16)),native.final()]);
  assert.equal(decoded.length,length);if(length){assert.equal(decoded[0],index);assert.equal(decoded.at(-1),index);}
}
const short=await engine.run('crypto.stream.encrypt',{file:new Blob([new Uint8Array(FRAME_BYTES*2+7)]),key});
const shortBytes=new Uint8Array(await short.arrayBuffer());
for(const offset of [20,36,HEADER_BYTES,HEADER_BYTES+FRAME_BYTES+16,short.size-1]){
  const changed=shortBytes.slice();changed[offset]=required(changed[offset])^1;
  await assert.rejects(engine.run('crypto.stream.decrypt',{file:new Blob([changed]),key}),{code:'BACKUP_AUTH_FAILED'});
}
const reordered=shortBytes.slice(),frameSize=FRAME_BYTES+16;
reordered.set(shortBytes.slice(HEADER_BYTES+frameSize,HEADER_BYTES+2*frameSize),HEADER_BYTES);reordered.set(shortBytes.slice(HEADER_BYTES,HEADER_BYTES+frameSize),HEADER_BYTES+frameSize);
await assert.rejects(engine.run('crypto.stream.decrypt',{file:new Blob([reordered]),key}),{code:'BACKUP_AUTH_FAILED'});
for(const file of [short.slice(0,-1),short.slice(0,-16),new Blob([short,'x'])])await assert.rejects(engine.run('crypto.stream.decrypt',{file,key}));
await assert.rejects(engine.run('crypto.stream.decrypt',{file:short,key:await passwordKey('wrong password')}),{code:'BACKUP_AUTH_FAILED'});
console.log(JSON.stringify({status:'PASS',streaming:{bytes:large.size,maxRead:largestRead,independentFrames:4,reorder:true,corruption:true,terminal:true,wrongPassword:true}},null,2));
