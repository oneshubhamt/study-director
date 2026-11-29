import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readScript} from '../../../build/source-script.mts';
import {APP_META_VALIDATION_OWNERS} from '../../../contracts/data-architecture.mts';
import {createHarness,type RepositoryControls} from '../repository-harness.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {noteKeys,noteId} from '../note-ids.mts';
import {jsonObject,jsonString} from './read-verification.mts';

// The store that keeps what this device last shared through Drive, on the
// production appMeta gateway and restore journal over the in-memory database.
// The store's types need the browser's IndexedDB types, which this Node
// project does not load, so results are decoded where these checks read them.
for(const file of ['source/core/internal.ts','source/core/reconciliation-baseline.ts'])vm.runInThisContext(readScript(file),{filename:file});
const module=registeredExports(globalThis,'reconciliation-baseline');
assert.equal(Reflect.get(jsonObject(module),'format'),'study-director.reconciliation-baseline-module');
const freeze=Object.freeze;
const meta=new Map<string,unknown>(),controls:RepositoryControls={};
const harness=createHarness(new Map(),{area:new Map(),daily:new Map(),summary:new Map(),session:new Map(),meta},controls),gateway=harness.appMetaGateway;
const limits=freeze({maxAreaNameChars:160,maxRichTextBytes:2*1024*1024,maxNotes:1000});
type Note=Readonly<{label:string;text:string}>;
type Row=Record<string,unknown>;
// The journal's write fence (types/mutation-coordinator.ts needs browser lock types).
type Fence=Readonly<{id:string;owner:string;assert():true}>;
const record=(value:unknown):Row|null=>value===null?null:jsonObject(value);
const truth=(value:unknown)=>{assert.equal(typeof value,'boolean','a baseline write answers true or false');return value===true;};
const strings=(value:unknown)=>Object.fromEntries(Object.entries(jsonObject(value)).map(([key,item])=>[key,jsonString(item)]));
const notes=(value:unknown)=>Object.fromEntries(Object.entries(jsonObject(value)).map(([key,item]):[string,Note]=>{const note=jsonObject(item);return [key,{label:jsonString(note['label']),text:jsonString(note['text'])}];}));
const rawCodec=method(module,'createCodec')(freeze({limits,isNoteKey:noteKeys.isKey}));
const codec={
  raw:rawCodec,
  normalizePersonalFields:(value:unknown)=>record(method(rawCodec,'normalizePersonalFields')(value)),
  normalizeHeader:(value:unknown)=>record(method(rawCodec,'normalizeHeader')(value)),
  normalizeNote:(value:unknown,context:unknown)=>record(method(rawCodec,'normalizeNote')(value,context)),
  normalizeDays:(value:unknown,context:unknown)=>record(method(rawCodec,'normalizeDays')(value,context)),
  keyFingerprint:async(keys:readonly string[])=>jsonString(await method(rawCodec,'keyFingerprint')(keys))
};
function required<T>(value:T|null|undefined,message:string):T{assert.ok(value!==null&&value!==undefined,message);return value;}
// A stored appMeta row, as the database holds it.
function row(key:string){const value=meta.get(key);return value===undefined?null:jsonObject(value);}
function rowValue(key:string){return jsonObject(required(row(key),`appMeta row ${key}`)['value']);}
const pause=()=>new Promise<void>(resolve=>{setTimeout(resolve,2);});

// Coercing an array containing a hash must not invent field ancestry.
const hash='a'.repeat(64),plan='plan-canonical1';
const someFields={format:'study-director.reconciliation-personal-fields',version:1,
  preferences:Object.fromEntries(['studentName','theme','presentation','quote','practiceCueMode','fontScale','practiceTargetMs','soundMode'].map(key=>[key,hash])),
  nudge:Object.fromEntries(['present','enabled','sound','nudgeAfter','breakMinutes'].map(key=>[key,hash])),
  draft:hash,defaultId:hash,savedPlanOrder:hash,savedPlans:{[plan]:hash},order:[plan]};
assert.ok(codec.normalizePersonalFields(someFields));
assert.equal(codec.normalizePersonalFields({...someFields,savedPlans:{[plan]:[hash]}}),null,'array values cannot impersonate fingerprint strings');
assert.equal(codec.normalizePersonalFields({...someFields,order:[plan,plan]}),null,'duplicate plan identities cannot establish ancestry');

// The base holds notes under their stored keys (ids).
const E=noteId('Ethics'),P=noteId('Polity'),S=noteId('Essay'),M=noteId('Missing');
const validators:Record<string,(value:unknown,context:unknown)=>boolean>={};for(const name of APP_META_VALIDATION_OWNERS.host)validators[name]=()=>true;
validators['reconciliationBase']=value=>codec.normalizeHeader(value)!==null;
validators['reconciliationBaseNotePrefix']=(value,context)=>codec.normalizeNote(value,context)!==null;
validators['reconciliationBaseDayPrefix']=(value,context)=>codec.normalizeDays(value,context)!==null;
method(gateway,'registerValidators')('host',freeze(validators));
const rawStore=method(module,'createStore')(freeze({codec:rawCodec,meta:method(gateway,'bind')('host'),families:freeze({days:'reconciliationBaseDayPrefix',header:'reconciliationBase',notes:'reconciliationBaseNotePrefix'})}));
const store={
  write:async(checkpointId:string,spec:unknown,assertOrigin?:()=>void)=>truth(await method(rawStore,'write')(checkpointId,spec,assertOrigin)),
  readHeader:async()=>record(await method(rawStore,'readHeader')()),
  readNotes:async(keys:readonly string[])=>notes(await method(rawStore,'readNotes')(keys)),
  readDays:async(dates:readonly string[])=>strings(await method(rawStore,'readDays')(dates)),
  readDayAncestry:async(dates:readonly string[],checkpointId:string)=>Object.fromEntries(Object.entries(jsonObject(await method(rawStore,'readDayAncestry')(dates,checkpointId))).map(([date,item])=>{const pair=jsonObject(item);return [date,{full:jsonString(pair['full']),semantic:jsonString(pair['semantic'])}];})),
  // A staged update is joined to the journal's transaction as the host joins it.
  stage:async(checkpointId:string,spec:unknown)=>{const staged=record(await method(rawStore,'stage')(checkpointId,spec));return staged&&{checkpointId:jsonString(staged['checkpointId']),join:staged['join']};},
  clear:async(assertOrigin:()=>void)=>truth(await method(rawStore,'clear')(assertOrigin))
};
const cp=(n:number)=>'cp_'+String(n).padStart(32,'0');
const h=(c:string)=>c.repeat(64);
const header=async()=>required(await store.readHeader(),'a reconciliation base header');

// Update specs in the current form: each Saved Day and the session carry a
// study-content fingerprint beside the whole-record one.
type Days=Readonly<Record<string,string>>;
type Notes=Readonly<Record<string,Note>>;
const semantic=(days:Days)=>freeze(Object.fromEntries(Object.keys(days).map(date=>[date,h('e')])));
const sessionContent=(session:string|null)=>session===null?null:session?h('f'):'';
function full(input:{noteKeys:readonly string[];updates:Notes;personalFingerprint?:string;sessionFingerprint?:string;days?:Readonly<Record<string,Days>>}){
  const days:Readonly<Record<string,Days>>=input.days??freeze({}),session=input.sessionFingerprint??'';
  return freeze({format:'study-director.reconciliation-base-update',version:4,full:true,baseCheckpointId:'',noteCount:input.noteKeys.length,noteKeyFingerprint:'',
    personalFingerprint:input.personalFingerprint??'',personalFields:null,sessionFingerprint:session,sessionContentFingerprint:session?h('f'):'',
    noteKeys:freeze([...input.noteKeys]),updates:input.updates,deletes:freeze([]),days,semanticDays:freeze(Object.fromEntries(Object.entries(days).map(([month,value])=>[month,semantic(value)])))});
}
async function incremental(base:string,keys:readonly string[],change:{updates?:Notes;deletes?:readonly string[];days?:Readonly<Record<string,Days|null>>;personalFingerprint?:string|null;personalFields?:Row|null;sessionFingerprint?:string|null}={}){
  const days:Readonly<Record<string,Days|null>>=change.days??freeze({}),session=change.sessionFingerprint===undefined?null:change.sessionFingerprint;
  return freeze({format:'study-director.reconciliation-base-update',version:4,full:false,baseCheckpointId:base,noteCount:keys.length,noteKeyFingerprint:await codec.keyFingerprint(keys),
    personalFingerprint:change.personalFingerprint===undefined?null:change.personalFingerprint,personalFields:change.personalFields??null,sessionFingerprint:session,sessionContentFingerprint:sessionContent(session),
    noteKeys:null,updates:change.updates??freeze({}),deletes:change.deletes??freeze([]),days,semanticDays:freeze(Object.fromEntries(Object.entries(days).map(([month,value])=>[month,value===null?null:semantic(value)])))});
}

// The first canonical base is a full write.
const seed=full({noteKeys:[E,P],updates:freeze({[E]:freeze({label:'Ethics',text:'ethics v1'}),[P]:freeze({label:'Polity',text:'polity v1'})})});
assert.equal(await store.write(cp(1),seed),true);
const first=await header();
// A delayed full ancestry update must not clear or replace the successor's
// existing header, notes or month rows after its originating owner retires.
{
  const prior=structuredClone([...meta]);let origin=true;
  const assertOrigin=()=>{if(!origin)throw new Error('ancestry origin retired');};
  controls.onTransactionRead=({store:name,mode})=>{if(name==='meta'&&mode==='readwrite')origin=false;};
  await assert.rejects(store.write(cp(99),seed,assertOrigin),/ancestry origin retired/u);
  delete controls.onTransactionRead;assert.deepEqual([...meta],prior,'lost origin during ancestor reads leaves all existing rows intact');
  let checks=0;
  await assert.rejects(store.write(cp(99),seed,()=>{if(++checks===5)throw new Error('ancestry origin retired');}),/ancestry origin retired/u);
  assert.deepEqual([...meta],prior,'lost origin at the final header request aborts the whole transaction');
}
assert.equal(first['version'],5);assert.equal(first['personalFields'],null,'no per-field ancestry is invented when a verified checkpoint contains no Personal Data');
assert.equal(first['checkpointId'],cp(1));assert.equal(first['noteCount'],2);assert.match(jsonString(first['noteKeyFingerprint']),/^[a-f0-9]{64}$/u);
assert.equal(rowValue('reconciliationBaseNote:'+E)['text'],'ethics v1');assert.equal(rowValue('reconciliationBaseNote:'+E)['label'],'Ethics','the base keeps each note’s title too');
assert.equal(rowValue('reconciliationBaseNote:'+P)['text'],'polity v1');

// An incremental update rewrites only the rows it changes.
const polityEnvelopeBefore=structuredClone(row('reconciliationBaseNote:'+P)),ethicsEnvelopeBefore=structuredClone(row('reconciliationBaseNote:'+E));
await pause();
assert.equal(await store.write(cp(2),await incremental(cp(1),[E,P],{updates:freeze({[E]:freeze({label:'Ethics',text:'ethics v2'})})})),true);
assert.equal((await header())['checkpointId'],cp(2));
assert.equal(rowValue('reconciliationBaseNote:'+E)['text'],'ethics v2');
assert.notEqual(row('reconciliationBaseNote:'+E)?.['updatedAt'],ethicsEnvelopeBefore?.['updatedAt'],'edited note baseline must receive a new envelope');
assert.deepEqual(row('reconciliationBaseNote:'+P),polityEnvelopeBefore,'unchanged note baseline must not be rewritten');

const ethicsEnvelopeAfterEdit=structuredClone(row('reconciliationBaseNote:'+E));
await pause();
assert.equal(await store.write(cp(3),await incremental(cp(2),[E,P])),true);
assert.deepEqual(row('reconciliationBaseNote:'+E),ethicsEnvelopeAfterEdit,'unchanged checkpoint must advance only the tiny header');
assert.deepEqual(row('reconciliationBaseNote:'+P),polityEnvelopeBefore);

assert.equal(await store.write(cp(4),await incremental(cp(3),[E],{deletes:freeze([P])})),true);
assert.equal(meta.has('reconciliationBaseNote:'+P),false,'deleted note must remove only its reconciliation row');assert.equal((await header())['noteCount'],1);

const headerBeforeStale=await header();
assert.equal(await store.write(cp(5),await incremental(cp(2),[E],{updates:freeze({[E]:freeze({label:'Ethics',text:'must not commit'})})})),false,'a stale checkpoint baseline must not overwrite newer reconciliation ancestry');
assert.equal((await header())['checkpointId'],headerBeforeStale['checkpointId']);assert.equal((await store.readNotes([E]))[E]?.text,'ethics v2');

const scansBefore=harness.idbReads.metaGetAll,selected=await store.readNotes([E,M]);
assert.deepEqual({...selected},{[E]:{label:'Ethics',text:'ethics v2'}});assert.equal(harness.idbReads.metaGetAll,scansBefore,'lazy reconciliation reads must use keyed rows, not a full appMeta scan');

const essay=full({noteKeys:[S],updates:freeze({[S]:freeze({label:'Essay',text:'essay baseline'})})});
assert.equal(await store.write(cp(6),essay),true);
assert.deepEqual({...await store.readNotes([S,E])},{[S]:{label:'Essay',text:'essay baseline'}},'rare exact/full baseline replacement must remove obsolete per-note rows atomically');

// A bounded field-hash map is locally stored with the same verified base.
const fields=required(codec.normalizePersonalFields({...someFields,savedPlans:{},order:[]}),'a valid field-hash map');
assert.equal(fields['version'],1);
assert.equal(codec.normalizePersonalFields({...fields,order:['plan-unknown']}),null,'unmatched saved-plan ids cannot prove ancestry');
// Older headers are not read: the compatibility host drops them before the
// app starts (tests/integration/storage/compatibility-host.mjs).
const older={format:'study-director.reconciliation-base',version:3,checkpointId:cp(6),establishedAt:new Date().toISOString(),noteCount:1,
  noteKeyFingerprint:await codec.keyFingerprint([S]),personalFingerprint:h('a'),sessionFingerprint:''};
assert.equal(codec.normalizeHeader(older),null,'a version 3 header is not read');
assert.equal(codec.normalizeHeader({...older,version:4,personalFields:null}),null,'a version 4 header is not read');
assert.equal(codec.normalizeHeader({...older,version:5,personalFields:null,sessionContentFingerprint:null})?.['version'],5,'a version 5 header with unknown study-content and field ancestry is current');

// Plans and settings are one fingerprint: an update that did not read them keeps the base's.
const personalA=h('a'),personalB=h('b');
assert.equal(await store.write(cp(7),{...essay,personalFingerprint:personalA,personalFields:fields}),true);assert.equal((await header())['personalFingerprint'],personalA);
assert.equal(await store.write(cp(8),await incremental(cp(7),[S])),true);
assert.equal((await header())['personalFingerprint'],personalA,'an update that did not read plans and settings keeps their fingerprint');
assert.deepEqual((await header())['personalFields'],fields,'the exact field hashes survive an unrelated Note-only checkpoint');
assert.equal(await store.write(cp(9),await incremental(cp(8),[S],{personalFingerprint:personalB,personalFields:fields})),true);
assert.equal((await header())['personalFingerprint'],personalB);assert.deepEqual((await header())['personalFields'],fields);
assert.equal(await store.write(cp(10),{...essay,personalFingerprint:null}),false,'a full base always states its plans-and-settings fingerprint');

// Saved Days: one fingerprint per day, kept as one row per month.
const sessionA=h('c'),sessionB=h('d');
assert.equal(await store.write(cp(10),{...essay,sessionFingerprint:null,sessionContentFingerprint:null}),false,'a full base always states its session fingerprint');
assert.equal(await store.write(cp(11),full({noteKeys:[S],updates:essay.updates,sessionFingerprint:sessionA,days:freeze({'2026-09':freeze({'2026-09-30':h('1')}),'2026-10':freeze({'2026-10-01':h('2'),'2026-10-02':h('3')})})})),true);
assert.deepEqual({...await store.readDays(['2026-09-30','2026-10-01','2026-10-02','2026-10-03'])},{'2026-09-30':h('1'),'2026-10-01':h('2'),'2026-10-02':h('3')},'a day missing from the base reads as absent');
assert.equal((await header())['sessionFingerprint'],sessionA);
const septemberBefore=structuredClone(row('reconciliationBaseDays:2026-09'));
await pause();
assert.equal(await store.write(cp(12),await incremental(cp(11),[S],{days:freeze({'2026-10':freeze({'2026-10-01':h('4')})})})),true);
assert.deepEqual({...await store.readDays(['2026-10-01','2026-10-02'])},{'2026-10-01':h('4')},'an update replaces the whole month it names');
assert.deepEqual(row('reconciliationBaseDays:2026-09'),septemberBefore,'a month the update does not name is not rewritten');
assert.equal((await header())['sessionFingerprint'],sessionA,'an update that did not read the session keeps its fingerprint');
assert.equal(await store.write(cp(13),await incremental(cp(12),[S],{sessionFingerprint:'',days:freeze({'2026-09':null})})),true);
assert.equal(meta.has('reconciliationBaseDays:2026-09'),false,'a month with no Saved Days left is removed');assert.equal((await header())['sessionFingerprint'],'','no session is a fingerprint too');
assert.equal(await store.write(cp(14),full({noteKeys:[S],updates:essay.updates,sessionFingerprint:sessionB,days:freeze({'2026-11':freeze({'2026-11-01':h('5')})})})),true);
assert.equal(meta.has('reconciliationBaseDays:2026-10'),false,'a full base removes months it does not hold');assert.deepEqual({...await store.readDays(['2026-11-01'])},{'2026-11-01':h('5')});
const misfiled=full({noteKeys:[S],updates:essay.updates,days:freeze({'2026-11':freeze({'2026-12-01':h('6')})})});
assert.equal(await store.write(cp(15),misfiled),false,'a day filed under another month is refused');
assert.equal(await store.write(cp(15),{...essay,version:1}),false,'only the current update format is written');
const {sessionContentFingerprint:_omitSession,semanticDays:_omitDays,...withoutContent}=essay;
assert.equal(await store.write(cp(15),{...withoutContent,version:3}),false,'the update form without study-content fingerprints is refused');
assert.equal(codec.normalizeHeader({...await header(),version:2}),null,'an older base header is not read');

// Each Saved Day row holds both fingerprints for the same dates.
assert.equal((await header())['sessionContentFingerprint'],h('f'),"the session's study-content fingerprint is recorded with the base");
assert.deepEqual({...await store.readDayAncestry(['2026-11-01'],cp(14))},{'2026-11-01':{full:h('5'),semantic:h('e')}},'a Saved Day reads with both fingerprints');
assert.equal(codec.normalizeDays({format:'study-director.reconciliation-base-days',version:1,month:'2026-11',days:{'2026-11-01':h('5')}},{suffix:'2026-11'}),null,'a version 1 Saved Day row without study-content fingerprints is not read');
const v5={...full({noteKeys:[S],updates:essay.updates,sessionFingerprint:sessionB}),sessionContentFingerprint:h('e'),
  days:freeze({'2026-11':freeze({'2026-11-01':h('5'),'2026-11-02':h('6')}),'2026-12':freeze({'2026-12-01':h('7')})}),
  semanticDays:freeze({'2026-11':freeze({'2026-11-01':h('8'),'2026-11-02':h('9')}),'2026-12':freeze({'2026-12-01':h('a')})})};
assert.equal(await store.write(cp(15),v5),true,'the versioned header and Day hashes commit atomically');
assert.equal((await header())['version'],5);
assert.equal((await header())['sessionFingerprint'],sessionB,'old full-session hash is unchanged');
assert.equal((await header())['sessionContentFingerprint'],h('e'),'the separate session content ancestor is recorded');
assert.deepEqual({...await store.readDays(['2026-11-01','2026-11-02','2026-12-01'])},{'2026-11-01':h('5'),'2026-11-02':h('6'),'2026-12-01':h('7')},'full Day hashes retain their exact old meaning');
const semanticOf=async(dates:readonly string[],checkpointId:string)=>Object.fromEntries(Object.entries(await store.readDayAncestry(dates,checkpointId)).map(([date,value])=>[date,value.semantic]));
assert.deepEqual(await semanticOf(['2026-11-01','2026-11-02','2026-12-01'],cp(15)),{'2026-11-01':h('8'),'2026-11-02':h('9'),'2026-12-01':h('a')},'the new semantic Day hashes are paired with full hashes in one verified read');
assert.equal(rowValue('reconciliationBaseDays:2026-11')['version'],2,'new semantics live alongside original days in a versioned month row');
const novemberUnchanged=structuredClone(row('reconciliationBaseDays:2026-11'));
const noteOnly={...await incremental(cp(15),[S],{personalFingerprint:''}),noteKeyFingerprint:(await header())['noteKeyFingerprint']};
assert.equal(await store.write(cp(16),noteOnly),true,'an unrelated incremental checkpoint reuses proven semantic ancestry');
assert.equal((await header())['sessionContentFingerprint'],h('e'));
assert.deepEqual(row('reconciliationBaseDays:2026-11'),novemberUnchanged,'an unchanged month is not rewritten');
const updatedMonth={...noteOnly,baseCheckpointId:cp(16),days:freeze({'2026-12':freeze({'2026-12-01':h('b')})}),semanticDays:freeze({'2026-12':freeze({'2026-12-01':h('c')})})};
assert.equal(await store.write(cp(17),updatedMonth),true);
assert.deepEqual(await semanticOf(['2026-11-01','2026-12-01'],cp(17)),{'2026-11-01':h('8'),'2026-12-01':h('c')},'only the changed month gets fresh semantic ancestry');
assert.deepEqual(row('reconciliationBaseDays:2026-11'),novemberUnchanged);
const beforeBad=await header();
assert.equal(await store.write(cp(18),{...updatedMonth,baseCheckpointId:cp(17),semanticDays:freeze({'2026-12':freeze({'2026-12-02':h('c')})})}),false,'misaligned semantic/full Day dates cannot be accepted');
assert.equal(await store.write(cp(18),{...updatedMonth,baseCheckpointId:cp(17),sessionFingerprint:h('d'),sessionContentFingerprint:''}),false,'present session cannot have absent semantic content');
assert.equal(await store.write(cp(18),{...noteOnly,baseCheckpointId:cp(15)}),false,'stale base id cannot overwrite semantic ancestry');
assert.deepEqual(await header(),beforeBad,'invalid or stale writes preserve the last verified semantic baseline');
await assert.rejects(store.readDayAncestry(['2026-11-01'],cp(16)),/ancestor changed/u,'reads with an obsolete checkpoint id cannot reuse newer semantic ancestry');
assert.equal(codec.normalizeHeader({...await header(),sessionContentFingerprint:'bad'}),null,'corrupt semantic hashes fail validation');

// Guard is checked inside the real metadata transaction, not only before awaiting it.
await assert.rejects(store.clear(()=>{throw new Error('retired Drive binding');}),/retired Drive binding/u);
assert.deepEqual(await header(),beforeBad);
assert.equal(await store.clear(()=>{}),true);assert.equal(await store.readHeader(),null);
assert.deepEqual(row('reconciliationBaseDays:2026-11'),novemberUnchanged,'clearing only the verified header leaves inactive rows for the next full rewrite');

// The base a sync leaves behind commits in the same transaction as the
// verified phase of its restore journal, or not at all. Startup rolls back
// a journal that is not verified and only retires a verified one, so the
// data and the base agree however the page closes.
{
  const journal=jsonObject(harness.app)['restoreJournal'];
  const mark=async(id:string,phase:string,fence?:Fence,companion?:unknown)=>method(journal,'mark')(id,phase,fence,companion);
  const phase=async()=>{const value=await method(journal,'read')();return value===null?null:jsonString(jsonObject(jsonObject(value)['state'])['phase']);};
  const restoreId='restore_qa-durable-base-0001';
  await method(journal,'prepare')(freeze({id:restoreId,blob:new Blob(['safety copy']),filename:'qa.sdbackup',savedDayDeletions:freeze([]),noteDeletions:freeze([]),attachmentDeletions:freeze([])}));
  await mark(restoreId,'verifying');
  const shared=full({noteKeys:[E],updates:freeze({[E]:freeze({label:'Ethics',text:'shared after sync'})}),sessionFingerprint:sessionA});
  const staged=required(await store.stage(cp(30),shared),'a valid update is staged');
  assert.equal(staged.checkpointId,cp(30));
  assert.equal(await store.stage(cp(31),{...shared,version:1}),null,'a refused update is not staged');
  const baseRows=()=>structuredClone([...meta].filter(([key])=>key.startsWith('reconciliationBase'))),unchanged=baseRows();

  controls.failNextMetaRequest={operation:'put',key:'reconciliationBase'};
  await assert.rejects(mark(restoreId,'verified',undefined,staged.join),/injected appMeta request failure/u,'a base that fails to commit fails the phase');
  assert.equal(await phase(),'verifying','a base that fails to commit leaves the journal unverified');
  assert.deepEqual(baseRows(),unchanged,'and the base as it was');

  controls.failNextMetaRequest={operation:'put',key:'restoreJournalState'};
  await assert.rejects(mark(restoreId,'verified',undefined,staged.join),/injected appMeta request failure/u,'a phase that fails to commit fails the base');
  assert.equal(await phase(),'verifying','a phase that fails to commit is not marked');
  assert.deepEqual(baseRows(),unchanged,'and takes the base with it');

  const unheld:Fence=freeze({id:'mutation_qa-durable-base',owner:'tab_qa-durable-base',assert:()=>true as const});
  await assert.rejects(mark(restoreId,'verified',unheld,staged.join),/durable mutation lease is unavailable/u);
  assert.equal(await phase(),'verifying');assert.deepEqual(baseRows(),unchanged,'the base waits for the journal’s own lease');

  let commits=0;controls.onTransactionComplete=({stores,mode})=>{if(stores==='meta'&&mode==='readwrite')commits++;};
  await mark(restoreId,'verified',undefined,staged.join);
  delete controls.onTransactionComplete;
  assert.equal(commits,1,'the phase and the base commit in one transaction');
  assert.equal(await phase(),'verified');
  assert.equal((await header())['checkpointId'],cp(30),'the verified journal holds the base its data was merged against');
  assert.equal(meta.has('reconciliationBaseDays:2026-11'),false,'a full base removes the months it does not hold');
  assert.deepEqual({...await store.readNotes([E,S])},{[E]:{label:'Ethics',text:'shared after sync'}});
  await method(journal,'clear')(restoreId);
}

console.log(JSON.stringify({status:'PASS',suite:'reconciliation-baseline-v2',unchangedCheckpoint:'header-only',editedNote:'one-row',deletedNote:'one-row-delete',lazyReads:'keyed-only',staleBase:'fail-closed',days:'month-rows',session:'fingerprint',verifiedJournal:'one-transaction'},null,2));
