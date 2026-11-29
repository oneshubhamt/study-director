import {readRuntimeSource} from '../runtime-source.mts';
import {method,registeredExports} from '../registered-exports.mts';
import {jsonObject} from './read-verification.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';

function first<T>(values:readonly T[]):T{const value=values[0];assert.ok(value!==undefined,'Missing fixture observation');return value;}
function field(value:unknown,key:string):unknown{return value!==null&&typeof value==='object'?jsonObject(value)[key]:undefined;}
function errorField(value:unknown,key:string):unknown{return value!==null&&typeof value==='object'?Reflect.get(value,key):undefined;}
function defer(){let resolve:()=>void=()=>{throw Error('Uninitialized gate');};const promise=new Promise<void>(done=>{resolve=done;});return {promise,resolve};}
type Origin=()=>void;
type SessionStub={date:string;status?:string;snapshot:{contentRevision?:number;savedRevision?:number;date?:string;timerRuntime?:null}};
type DayStub={date:string;recordKind:string;reflection:string};
type FixtureOptions={savedRevision?:number;tasks?:{kind:string}[];active?:SessionStub|null;panel?:string;liveSnapshot?:unknown;canMutate?:boolean;hydrate?:boolean;activeInIdb?:boolean;dayRecord?:DayStub|null;verifyFailure?:boolean;pendingReviews?:unknown[];coverage?:(record:DayStub|null|undefined,subject:unknown)=>boolean;writeFailure?:boolean;mismatchedWrite?:boolean;clearFailure?:boolean;saveResult?:boolean;rolloverResult?:boolean};
function loadReviewHost(){
  class FakeInput{value:string;constructor(value=''){this.value=value;}}
  const context=vm.createContext({console,Object,Array,Set,Map,WeakMap,Promise,Date,Number,String,Boolean,Math,JSON,Error,TypeError,RangeError,Symbol,HTMLInputElement:FakeInput});
  vm.runInContext(readRuntimeSource('source/core/internal.ts'),context,{filename:'source/core/internal.ts'});
  vm.runInContext(readRuntimeSource('source/core/review-host.ts'),context,{filename:'source/core/review-host.ts'});
  return {module:registeredExports(context,'review-host'),FakeInput};
}
const {module:ReviewHost,FakeInput}=loadReviewHost();
const date='2026-08-27';
function fixture(options:FixtureOptions={}){
  const input=new FakeInput(date),title={textContent:''},document={getElementById:(id:string)=>id==='day-date'?input:id==='review-date'?title:null};
  const timerState={studyDate:date,contentRevision:7,savedRevision:options.savedRevision??0},tasks=options.tasks??[{kind:'work'}];
  const day=method(ReviewHost,'createDayState')(Object.freeze({
    document,timerState,tasks:()=>tasks,isTrackableBlock:(task:{kind?:string}|null)=>task?.kind==='work',isValidIsoDate:(value:unknown)=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')),
    todayISO:()=>date,fullWeekdayNames:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
  }));
  let stored:SessionStub|null=options.active===undefined?{date,snapshot:{contentRevision:7,savedRevision:0},status:'active'}:options.active;
  const events:unknown[][]=[],panel=options.panel||'none';let panelMode=panel,safety='',clears=0,writes=0,life=1;
  const owner=method(ReviewHost,'createSavedDayCoordinator')(Object.freeze({
    document,day,
    runtime:Object.freeze({
      tasks:()=>tasks,timerState,isTrackableBlock:(task:{kind?:string}|null)=>task?.kind==='work',captureSessionSnapshot:()=>options.liveSnapshot??null,
      appliedScheduleText:()=> 'valid plan',appCanMutate:()=>options.canMutate!==false,ownershipRevision:()=>1,lifecycleRevision:()=>life,panelMode:()=>panelMode,
      safetyMessage:()=>safety,setSafetyMessage:(value:string)=>{safety=value;},isSuspended:(session:SessionStub|null)=>session?.status==='suspended',
      activeSessionSnapshot:(session:SessionStub|null)=>session?.snapshot||null,
      applyStoredSessionSnapshot:(session:unknown,snapshot:unknown,applyOptions:unknown)=>{events.push(['hydrate',session,snapshot,applyOptions]);life++;return options.hydrate!==false;},
      setPanelMode:(mode:string,session:unknown)=>{panelMode=mode;events.push(['panel',mode,session]);},
      setTimerDone:()=>events.push(['done']),updateSessionControls:()=>events.push(['controls'])
    }),
    repositories:Object.freeze({
      loadActiveSession:async()=>({ok:true,value:stored,error:null,storage:{idb:options.activeInIdb!==false,local:true}}),
      dailyDocuments:async()=>options.dayRecord?[options.dayRecord]:[],
      verifyDaily:async (record:unknown)=>{events.push(['verify',record]);if(options.verifyFailure)throw new Error('canonical verification failed');return true;},
      pendingReviews:async()=>options.pendingReviews||[]
    }),
    codecs:Object.freeze({
      sanitizeSession:(value:unknown)=>value,
      savedDayCoversSessionEvidence:(record:DayStub|null|undefined,subject:unknown,coverageOptions:{allowAdvances:boolean})=>{assert.equal(coverageOptions.allowAdvances,true);return options.coverage?options.coverage(record,subject):!!record;}
    }),
    session:Object.freeze({
      writeCanonicalNow:async(label:string,writeOptions:{markChanged:boolean;assertOrigin:Origin})=>{
        writes++;assert.equal(label,'acknowledging the Saved Day');assert.equal(writeOptions.markChanged,false);
        writeOptions.assertOrigin();if(options.writeFailure)throw new Error('IndexedDB unavailable');
        const savedRevision=options.mismatchedWrite?Math.max(0,timerState.savedRevision-1):timerState.savedRevision;
        stored={...stored,date,snapshot:{...(stored?.snapshot||{}),savedRevision}};
        return {ok:true,value:stored,storage:{idb:true}};
      },
      clearCanonicalAfterSavedDay:async({expectedCanonical,assertOrigin}:{expectedCanonical:unknown;assertOrigin:Origin})=>{assertOrigin();assert.deepEqual(expectedCanonical,stored);clears++;if(options.clearFailure)throw new Error('IndexedDB unavailable');stored=null;return true;},
      clearSafetyMessage:(prefix:string)=>{if(safety.startsWith(prefix))safety='';}
    }),
    review:Object.freeze({
      saveService:Object.freeze({
        saveToday:async (saveOptions:unknown)=>{events.push(['save',saveOptions]);return options.saveResult!==false;},
        handleRollover:async()=>options.rolloverResult!==false,hasSaveableDay:()=>true,isRolledOver:()=>true,status:()=>({rolloverSaveInProgress:false,saveDayInProgress:false,activeSessionPersistenceBlocked:false})
      }),
      editor:Object.freeze({selectDate:()=>{events.push(['date']);return true;}}),closeReflectionEditor:()=>events.push(['close-editor'])
    }),
    view:Object.freeze({
      prettyDate:(value:string)=>value,refreshStorageWarning:()=>{},notifyUser:()=>{},setStatus:(...args:unknown[])=>events.push(['status',...args]),openDetails:()=>{},
      diagnostics:(...args:unknown[])=>events.push(['diagnostic',...args]),staleSaveStatus:()=>true
    }),
    activation:Object.freeze({publishRollover:()=>events.push(['rollover'])})
  }));
  const coordinator={
    acknowledgeSavedStudyDay:async(date:string,revision:number)=>method(owner,'acknowledgeSavedStudyDay')(date,revision),
    clearCanonicalSessionAfterSavedDay:async(options:{expectedCanonical:unknown;assertOrigin:Origin})=>method(owner,'clearCanonicalSessionAfterSavedDay')(options),
    savedRecordExistsForDate:async(date:string)=>method(owner,'savedRecordExistsForDate')(date),
    handleStudyDayRollover:async()=>method(owner,'handleStudyDayRollover')(),
    saveDayRecord:async()=>method(owner,'saveDayRecord')()
  };
  return {coordinator,day,timerState,events,state:()=>({stored,panelMode,safety,clears,writes})};
}


// The Review subsystem receives the checked strict canonical Active Session
// writer. Close/rollover publication therefore cannot silently degrade to the
// best-effort flush path that persistence blocking suppresses.
{
  const host=readRuntimeSource('source/host/main.ts');
  assert.match(host,/writeCanonicalNow:\(operation,options\)=>requireActiveSessionRuntime\(\)\.writeCanonicalNow\(operation,options\),writeLiveDraftNow/u);
  const review=readRuntimeSource('source/core/review.ts');
  assert.match(review,/await flushFinalActiveSessionCheckpoint\('saving the Study Day Active Session checkpoint',assertOrigin\);\s*if\(closesSession\)holdSessionWrites\(\);/u);
  assert.match(review,/await flushFinalActiveSessionCheckpoint\('saving the rollover Active Session checkpoint',assertOrigin\);[\s\S]*?await runLifecycle\('study-day-rollover'[\s\S]*?holdSessionWrites\(\);/u);
  assert.equal((review.match(/clearCanonicalSessionAfterSavedDay\(\{expectedCanonical:checkpoint,assertOrigin:check\}\)/gu)||[]).length,2,'both closing paths use the original verified checkpoint');
  assert.doesNotMatch(review,/(?:activeSessionPersistenceBlocked=true|holdSessionWrites\(\));\s*stopTimerExecution\(\);\s*cancelPendingLiveDraftSave\(\)/u,'Save Today holds session writes only after its verified final checkpoint');
}

// Saved-Day acknowledgement advances the session receipt only after the strict
// canonical session write succeeds. Failure restores the previous revision.
{
  const good=fixture();assert.equal(await good.coordinator.acknowledgeSavedStudyDay(date,7),true);
  assert.equal(good.timerState.savedRevision,7);assert.equal(good.state().writes,1);assert.equal(good.state().stored?.snapshot.savedRevision,7,'acknowledged revision is present in the stored session');
  for(const fault of ['writeFailure','mismatchedWrite'] as const){
    const trial=fixture({[fault]:true});
    await assert.rejects(trial.coordinator.acknowledgeSavedStudyDay(date,7),/IndexedDB unavailable|acknowledgement was not saved/u);
    assert.equal(trial.timerState.savedRevision,0,fault+' must not mark the session saved');
  }
  const cleared=fixture();await cleared.coordinator.clearCanonicalSessionAfterSavedDay({expectedCanonical:cleared.state().stored,assertOrigin:()=>{}});assert.equal(cleared.state().clears,1);
  const failed=fixture({clearFailure:true});await assert.rejects(failed.coordinator.clearCanonicalSessionAfterSavedDay({expectedCanonical:failed.state().stored,assertOrigin:()=>{}}),/IndexedDB unavailable/u);
}

// Reminder checks reread canonical storage. A prior positive result cannot hide
// a later replacement/deletion, and rescue-only Active Session evidence is not
// a canonical receipt.
{
  const current={date,recordKind:'study',reflection:'Saved'};
  const trial=fixture({savedRevision:7,active:{date,status:'active',snapshot:{contentRevision:7,savedRevision:7}},dayRecord:current,
    coverage:(record)=>record?.reflection==='Saved'});
  const original=trial.coordinator;
  assert.equal(await original.savedRecordExistsForDate(date),true);
  // Recreate against changed canonical providers: there is deliberately no positive cache.
  const changed=fixture({savedRevision:7,active:{date,status:'active',snapshot:{contentRevision:7,savedRevision:7}},dayRecord:{...current,reflection:'Other'},
    coverage:(record)=>record?.reflection==='Saved'});
  assert.equal(await changed.coordinator.savedRecordExistsForDate(date),false);
  const rescue=fixture({savedRevision:7,active:{date,status:'active',snapshot:{contentRevision:7,savedRevision:7}},activeInIdb:false,dayRecord:current,
    coverage:()=>true});
  assert.equal(await rescue.coordinator.savedRecordExistsForDate(date),false);
}


// Execute the actual erased Review save and rollover functions with controlled
// async boundaries. The fixture preserves the real flow's checkpoint/commit/
// lifecycle calls, but supplies deterministic persistence and runtime ports.
{
  const source=readRuntimeSource('source/core/review.ts');
  const take=(start:string,end:string)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);};
  const code=take('function holdSessionWrites(){','function sessionWritesHeld()')
    +take('function captureStudySaveOrigin(){','function projectDailyRecord(')
    +take('async function commitDailyRecord(','async function saveReflectionOnlyRecord(')
    +take('async function saveDayRecord(','/* ROLLOVER SAVE ORCHESTRATION */')
    +take('function hasSaveableStudyDay(){','function reviewRichInputPlain(')
    +'\nObject.assign(globalThis,{saveDayRecord,handleStudyDayRollover});';
  type Checkpoint={date:string;revision:number;snapshot:{contentRevision:number}};
  type Evidence={date:string;contentRevision:number};
  function harness({boundary='',close=true,rollover=false,change='owner',fallback=false}={}){
    const today='2026-08-28',day=close||rollover?'2026-08-27':today,entered=defer(),gate=defer();
    let owner=1,life=1,reviewDate=day,stored:Checkpoint|null=null,committed:unknown=null,clears=0,resets=0,saves=0,ack=0,safety='';
    const session={studyDate:day,contentRevision:7},events:unknown[][]=[];
    async function hold(name:string){if(boundary===name){entered.resolve();await gate.promise;}}
    const check=(fn:Origin|undefined)=>{if(fn)fn();};
    const context=vm.createContext({
      Error,Number,Object,Date,Promise,freeze:Object.freeze,document:{querySelector:()=>null,getElementById:()=>null},
      SessionState:session,TASKS:[{kind:'work'}],getReviewDate:()=>reviewDate,getOwnershipRevision:()=>owner,getLifecycleRevision:()=>life,appCanMutate:()=>true,
      cleanDayRevision:Number,todayISO:()=>today,reviewHasStudyDay:()=>true,isTrackableBlock:()=>true,isLiveTrackableTimer:()=>false,
      SessionEvidenceGateway:{snapshot:()=>({date:session.studyDate,contentRevision:session.contentRevision})},
      ReviewView:{refresh:()=>({evidence:{date:session.studyDate,contentRevision:session.contentRevision}}),sync(){}},
      currentReviewState:()=>({reflection:''}),projectDailyRecord:(e:Evidence)=>({date:e.date,sourceRevision:e.contentRevision,reflection:'',recordKind:'study'}),materializeDailyRecordView:(r:unknown)=>r,
      AppData:{dailyRecords:{get:async()=>{await hold('read');return null;},save:async(doc:unknown,{assertOrigin}:{assertOrigin:Origin})=>{await hold('write');check(assertOrigin);saves++;if(fallback)return {storage:'fallback'};committed=doc;return {storage:'indexeddb'};},verifyCanonical:async()=>{await hold('verify');}},activeSession:{load:async()=>({ok:true,value:stored,storage:{idb:true}})}},
      writeCanonicalNow:async(_operation:string,{assertOrigin}:{assertOrigin:Origin})=>{await hold('checkpoint');check(assertOrigin);stored={date:session.studyDate,revision:7,snapshot:{contentRevision:session.contentRevision}};return {ok:true,value:stored,storage:{idb:true}};},
      reflectionLane:{pending:()=>false,cancel(){}},clearCanonicalSessionAfterSavedDay:async({expectedCanonical,assertOrigin}:{expectedCanonical:unknown;assertOrigin:Origin})=>{await hold('clear');check(assertOrigin);if(stored!==expectedCanonical)throw Error('Active Session changed');stored=null;clears++;},
      acknowledgeSavedStudyDay:async()=>{ack++;},refreshLibraryAfterSave:()=>hold('refresh'),
      runLifecycle:async(_name:string,_options:unknown,run:(value:{revision:number})=>unknown)=>{await hold('lifecycle');life++;return run({revision:life});},
      resetRuntimeSessionState:()=>{resets++;session.studyDate=today;},inputById:()=>null,syncReviewDateMode:()=>{reviewDate=today;},
      Runtime:{setSafetyMessage:(value:string)=>{safety=value;},currentIndex:()=>0},PracticePacer:{finalizeForDayClose(){}},
      captureTodayState(){},captureReviewInputs(){},syncUnfinishedNoteDraft(){},saveReviewState(){},stopTimerExecution(){},cancelPendingLiveDraftSave(){},
      markStorageHealthTimestamp(){},clearSaveReminder(){},setSessionPanelMode(){},refreshPlanAfterSessionReset(){},setPlanStatus(){},refreshStorageFallbackWarning(){},
      markDayContentSaved(){},notifyUser(){},syncReviewSurfaceMode(){},setStatus(){},prettyDate:(x:string)=>x,durationLabel:()=>'',displayPercent:()=>'',errorMessage:(e:unknown)=>String(errorField(e,'message')||e),errorCode:(e:unknown)=>String(errorField(e,'code')||''),
      notifications:{begin:()=>({finish:(kind:unknown,message:unknown)=>events.push([kind,message])})},AppDiagnostics:{capture(){}},
      saveDayInProgress:false,rolloverSaveInProgress:false,activeSessionPersistenceBlocked:false,sessionWriteHold:null
    });
    vm.runInContext(code,context);
    const run=async()=>rollover?method(context,'handleStudyDayRollover')():method(context,'saveDayRecord')({closeSession:close});
    return {run,entered:entered.promise,release:gate.resolve,mutate(){
      if(change==='owner')owner+=2;
      else if(change==='lifecycle')life++;
      else if(change==='date'){reviewDate=today;session.studyDate=today;}
      else if(change==='progress')session.contentRevision++;
      else if(change==='successor')stored={date:today,revision:99,snapshot:{contentRevision:99}};
    },state:()=>({stored,committed,clears,resets,saves,ack,safety,events})};
  }
  for(const rollover of [false,true]){
    for(const boundary of ['checkpoint','read','write','verify','clear','lifecycle',...(!rollover?['refresh']:[])]){
      const t=harness({rollover,boundary,change:'owner'}),pending=t.run();await t.entered;t.mutate();t.release();
      assert.equal(await pending,false,rollover+' '+boundary);
      assert.equal(t.state().resets,0,'retired save must not reset a successor');
      assert.equal(t.state().clears,boundary==='lifecycle'&&!rollover?1:0,'retired operation cannot clear a successor');
    }
    for(const change of ['progress','successor']){
      const t=harness({rollover,boundary:'clear',change}),pending=t.run();await t.entered;t.mutate();t.release();
      assert.equal(await pending,false);assert.equal(t.state().clears,0);assert.ok(t.state().stored);
      if(change==='successor')assert.deepEqual(t.state().stored,{date:'2026-08-28',revision:99,snapshot:{contentRevision:99}},'stale retirement preserves the exact successor checkpoint');
    }
    const normal=harness({rollover});assert.equal(await normal.run(),true);assert.equal(normal.state().clears,1);assert.equal(normal.state().resets,1);
    const rescue=harness({rollover,fallback:true});assert.equal(await rescue.run(),false);assert.equal(rescue.state().clears,0);assert.ok(rescue.state().stored);
  }
  const continuing=harness({close:false,boundary:'write',change:'progress'}),pending=continuing.run();await continuing.entered;continuing.mutate();continuing.release();
  assert.equal(await pending,true);assert.equal(continuing.state().ack,1);assert.equal(continuing.state().clears,0);
}

// Repository canonical receipts normalize a materialized Saved-Day view, reject
// conflicting rescue/deletion state, and verify physical deletion rather than a
// recovery-shadowed interactive read.
{
  const repo=readRuntimeSource(new URL('../../../source/core/repositories.ts',import.meta.url));
  function production(name:string,next:string){
    const start=repo.indexOf(name),end=repo.indexOf(next,start);assert.ok(start>=0&&end>start,name+' missing');return repo.slice(start,end);
  }
  const verify=production('async function verifyCanonicalDailyRecord(record','async function verifyCanonicalDailyRecordAbsent');
  const absent=production('async function verifyCanonicalDailyRecordAbsent(date','async function storeDailyRecord(');
  const record={date,recordKind:'study',sourceRevision:7,reflection:'Saved'};
  for(const spec of [
    {label:'canonical',actual:record,fallback:[],deleting:false,ok:true},
    {label:'different canonical',actual:{...record,reflection:'Other'},fallback:[],deleting:false,ok:false},
    {label:'conflicting rescue',actual:record,fallback:[{...record,reflection:'Newer rescue'}],deleting:false,ok:false},
    {label:'pending deletion',actual:record,fallback:[],deleting:true,ok:false}
  ]){
    const context=vm.createContext({
      storedDailyRecordFields:(value:unknown)=>value,sanitizeCurrentDailyRecord:(value:unknown)=>value,idbGetRecord:async()=>spec.actual,readableDailyRecord:(value:unknown)=>value,
      fallbackDailyRecordsRawGet:()=>spec.fallback,pendingDeletionShadowsEntity:()=>spec.deleting,sameDataValue:(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b),
      pendingDeletionEntries:()=>spec.deleting?[{kind:'dailyRecord',id:date}]:[],isValidIsoDate:()=>true,Error
    });
    vm.runInContext(verify+'\n'+absent+'\nglobalThis.verify=verifyCanonicalDailyRecord;globalThis.absent=verifyCanonicalDailyRecordAbsent;',context);
    if(spec.ok)assert.equal(await method(context,'verify')(record),true,spec.label);else await assert.rejects(async()=>method(context,'verify')(record),/read-back/u,spec.label);
  }
  for(const spec of [{stored:null,fallback:[],deletion:[],ok:true},{stored:record,fallback:[],deletion:[],ok:false},{stored:null,fallback:[record],deletion:[],ok:false},{stored:null,fallback:[],deletion:[{kind:'dailyRecord',id:date}],ok:false}]){
    const context=vm.createContext({idbGetRecord:async()=>spec.stored,readableDailyRecord:(value:unknown)=>value,fallbackDailyRecordsRawGet:()=>spec.fallback,pendingDeletionEntries:()=>spec.deletion,isValidIsoDate:()=>true,Error});
    vm.runInContext(absent+'\nglobalThis.absent=verifyCanonicalDailyRecordAbsent;',context);
    if(spec.ok)assert.equal(await method(context,'absent')(date),true);else await assert.rejects(async()=>method(context,'absent')(date),/deletion did not pass/u);
  }
}

// Daily Reflection and Diary persistence cannot report Saved on rescue-only
// writes or failed canonical verification; study evidence is preserved and a
// stale ownership binding cannot write after authority changes.
{
  class FakeTextArea{
    dataset:Record<string,string>={};value='';maxLength=0;isConnected=true;
    setAttribute(){}
  }
  const context=vm.createContext({console,Object,Array,Set,Map,WeakMap,Promise,Date,Number,String,Boolean,Math,JSON,Error,TypeError,RangeError,Symbol,HTMLTextAreaElement:FakeTextArea});
  vm.runInContext(readRuntimeSource('source/core/internal.ts'),context,{filename:'source/core/internal.ts'});
  vm.runInContext(readRuntimeSource('source/core/review-persistence.ts'),context,{filename:'source/core/review-persistence.ts'});
  const module=registeredExports(context,'review-persistence');
  const stamp='2026-08-27T12:00:00.000Z';
  const study={version:16,recordKind:'study',date,savedAt:stamp,updatedAt:stamp,sourceRevision:7,reflection:'Old',quote:'',studyQuality:4,realTimeSnapshot:null,schedule:[],results:{kept:{completion:50}},practiceRuns:[],carryForwardDraft:'keep'};
  type RecordStub=DayStub&{version:number;savedAt:string;updatedAt:string;sourceRevision:number;results?:unknown};
  type WriteOptions={backupCapture?:boolean;expectedCanonical?:unknown;assertOrigin?:Origin};
  let current:RecordStub|null=study,receipt='indexeddb',verifyFailure=false,verifyAbsentFailure=false,ownerRevision=1,saveCalls:[RecordStub,WriteOptions][]=[],removeCalls:WriteOptions[]=[],verifyCalls=0,absentCalls=0,recordReads=0,onRecordRead:((count:number)=>void)|null=null;
  const records={
    get:async()=>{recordReads++;onRecordRead?.(recordReads);return current;},
    save:async(value:RecordStub,options:WriteOptions)=>{saveCalls.push([structuredClone(value),options]);if(receipt==='indexeddb')current=value;return {ok:true,storage:receipt};},
    remove:async(_date:string,options:WriteOptions)=>{removeCalls.push(options);current=null;return true;},
    verifyCanonical:async()=>{verifyCalls++;if(verifyFailure)throw new Error('read-back failed');return true;},
    verifyCanonicalAbsent:async()=>{absentCalls++;if(verifyAbsentFailure)throw new Error('absence failed');return true;},
    timestamp:(value:RecordStub|null)=>Date.parse(value?.updatedAt||value?.savedAt||'')||0
  };
  const laneFactory=(input:{onState:(state:string,error:unknown)=>unknown;write:(value:unknown,options:unknown)=>unknown})=>{
    let pending=false,value:unknown;
    return Object.freeze({
      schedule(next:unknown){value=next;pending=true;input.onState('saving',null);return true;},
      async flush(options={}){if(!pending)return;pending=false;return input.write(value,options);},
      cancel(){pending=false;},pending:()=>pending,writing:()=>false,tail:()=>Promise.resolve(),settled:()=>Promise.resolve(true),failure:()=>null
    });
  };
  const persistence=method(module,'createPersistence')(Object.freeze({
    configuration:Object.freeze({limits:{maxReflectionChars:5000,maxRichTextWords:1000},dataContract:{schemas:{DailyRecord:{version:16}}}}),
    records,
    codec:Object.freeze({createDiaryRecord:(day:string,reflection:string,options:{savedAt?:string;sourceRevision?:number}={})=>({version:16,recordKind:'diary',date:day,savedAt:options.savedAt||stamp,updatedAt:stamp,sourceRevision:options.sourceRevision||0,reflection})}),
    ownership:Object.freeze({canMutate:()=>true,revision:()=>ownerRevision}),
    text:Object.freeze({clampEditorContent:(value:unknown)=>String(value??''),editorContentWithinLimits:()=>true,plain:(value:unknown)=>String(value??''),isRich:()=>false}),
    richText:Object.freeze({closeField:()=>{},syncField:()=>{},validatedInput:()=>null}),
    dates:Object.freeze({isSupported:()=>true,insights:()=>({dayOfWeek:4,dayName:'Thursday'})}),
    saveLane:Object.freeze({createLane:laneFactory,failureMessage:(_label:string,error:unknown)=>String(errorField(error,'message')||error),DELAY_MS:250,RETRY_DELAYS_MS:[],onBeforeFlush:()=>{},prepareFlush:()=>{},format:'study-director.save-lane-module',contractVersion:1}),
    environment:Object.freeze({nowIso:()=>stamp,queueMicrotask:(fn:()=>void)=>fn(),setTimeout:()=>1,clearTimeout:()=>{}})
  }));
  const reflection=field(persistence,'DailyReflectionPersistence'),diary=field(persistence,'DiaryEditor');
  const commit=async(day:string,value:string,options:unknown)=>method(reflection,'commit')(day,value,options);
  const deleteEntry=async(day:string,options?:unknown)=>method(diary,'deleteEntry')(day,options);
  receipt='fallback';
  await assert.rejects(commit(date,'Fallback only',{expectedCanonical:'Old'}),/emergency recovery storage/u);
  assert.equal(verifyCalls,0,'fallback receipt is refused before canonical verification');
  receipt='indexeddb';current=study;verifyFailure=true;
  await assert.rejects(commit(date,'Committed but unverified',{expectedCanonical:'Old'}),(error:unknown)=>errorField(error,'code')==='DAILY_RECORD_COMMITTED_UNVERIFIED'&&/read-back failed/u.test(String(errorField(errorField(error,'cause'),'message')||'')));
  assert.equal(current.reflection,'Committed but unverified','read-back failure does not undo the canonical write');
  assert.deepEqual(current.results,study.results,'the committed reflection retains Study Day evidence');
  verifyFailure=false;current=study;saveCalls=[];
  const updated=await commit(date,'New',{expectedCanonical:'Old',backupCapture:true});
  assert.equal(field(updated,'canonical'),'New');assert.deepEqual(first(saveCalls)[0].results,study.results,'Diary editing a study day preserves richer study evidence');
  assert.equal(first(saveCalls)[1].backupCapture,true);
  current=null;saveCalls=[];
  const diaryCreated=await commit(date,'Diary only',{expectedCanonical:'',backupCapture:true});
  assert.equal(field(diaryCreated,'recordKind'),'diary','a reflection-only date creates a Diary record, not a synthetic study day');
  assert.equal(first(saveCalls)[0].recordKind,'diary');
  current={version:16,recordKind:'diary',date,savedAt:stamp,updatedAt:stamp,sourceRevision:0,reflection:'Diary'};removeCalls=[];
  await commit(date,'',{expectedCanonical:'Diary',backupCapture:true});
  assert.equal(first(removeCalls).backupCapture,true);assert.equal(absentCalls,1,'Diary deletion requires canonical absence verification');
  current=study;verifyCalls=0;
  await commit(date,'Old',{expectedCanonical:'Old'});
  assert.equal(verifyCalls,1,'no-op Saved state is still proven against canonical storage');
  current=null;absentCalls=0;
  assert.equal(await deleteEntry(date),true);
  assert.equal(absentCalls,1,'an apparently empty Diary date still requires canonical absence proof');

  // The confirmed record is not an authorization to delete a replacement.
  const confirmedDiary={version:16,recordKind:'diary',date,savedAt:stamp,updatedAt:stamp,sourceRevision:0,reflection:'Old'};
  for(const replacement of [{...confirmedDiary,reflection:'Newer reflection'},study]){
    current=replacement;saveCalls=[];removeCalls=[];
    await assert.rejects(deleteEntry(date,{expectedRecord:confirmedDiary}),/changed after confirmation/u);
    assert.deepEqual(current,replacement);assert.equal(saveCalls.length+removeCalls.length,0);
  }
  current=confirmedDiary;recordReads=0;saveCalls=[];removeCalls=[];
  onRecordRead=count=>{if(count===2)current=study;};
  await assert.rejects(deleteEntry(date,{expectedRecord:confirmedDiary}),/changed record type/u);
  onRecordRead=null;assert.deepEqual(current,study);assert.equal(saveCalls.length+removeCalls.length,0,'a Diary-to-Study successor is not cleared by a stale deletion');
  current=confirmedDiary;
  assert.equal(await deleteEntry(date,{expectedRecord:confirmedDiary}),true);
  assert.equal(current,null,'a matching confirmed Diary can still be deleted');

  const editorField=new FakeTextArea();current=study;ownerRevision=1;
  method(diary,'bind')(editorField,date,study);
  ownerRevision=2;
  assert.equal(method(diary,'schedule')(editorField,'stale'),false,'ownership turnover invalidates a bound Diary editor');
  await assert.rejects(async()=>method(diary,'flush')(editorField),/no longer active/u);
}

// BF-1R1: execute the real common Saved-Day evidence predicate and the
// previous-day retirement gate together. Revisions across devices are not
// content ancestry, and no local rescue copy is a canonical Saved Day.
{
  const sourceCodec=readRuntimeSource(new URL('../../../source/core/record-codecs.ts',import.meta.url));
  const start=sourceCodec.search(/function savedDayCoversSessionEvidence\(record\s*,session\s*,\{allowAdvances=false\}\s*=\{\}\)\s*\{/u),end=start<0?-1:sourceCodec.indexOf('\n}',start);
  assert.ok(start>=0&&end>start,'production Saved-Day coverage predicate must exist');
  for(const file of ['source/core/internal.ts','source/core/session-actions.ts'])vm.runInThisContext(readRuntimeSource(file),{filename:file});
  const actions=registeredExports(globalThis,'session-actions');
  const src=sourceCodec.slice(start,end+2);
  const date='2026-08-27';
  const row={start:'07:00',duration:60,name:'Ethics',kind:'work',area:'Ethics',measure:'units',target:1,id:'ethics-1'};
  const task={completion:50,completionSource:'manual',progress:{done:1,total:2},actual:{seconds:300}};
  const snapshot={contentRevision:7,savedRevision:7,review:{reflection:'Reviewed',studyQuality:4},latestCarryForward:'',taskState:{'ethics-1':task},practice:{runs:[]}};
  const saved={recordKind:'study',date,sourceRevision:7,schedule:[row],practiceRuns:[],reflection:'Reviewed',studyQuality:4,carryForwardDraft:'',results:{'ethics-1':{completion:50,completionSource:'manual',done:1,total:2,actualSeconds:300}}};
  const session={date,scheduleText:'07:00 | 60 | Ethics | work | Ethics | units | 1',snapshot};
  const createContext=(record:unknown,snap:unknown,{rejectRead=false}={})=>{
    let checked=0;
    const ctx=vm.createContext({
      isPreviousActiveSessionRecord:()=>true,activeSessionSnapshot:()=>snap,
      AppData:{dailyRecords:{
        documents:async()=>record?[record]:[],
        verifyCanonical:async (value:unknown)=>{checked++;if(rejectRead)throw new Error('IndexedDB unavailable');assert.equal(value,record);return true;}
      }},
      AppDiagnostics:{capture:()=>{}},
      ScheduleModel:{
        parseText:()=>({ok:true,parsed:[{...row,dur:row.duration}]}),
        fingerprint:(rows:{start:string;dur:number;name:string;kind:string;area:string;measure:string;target:number}[])=>rows.map(r=>[r.start,r.dur,r.name,r.kind,r.area,r.measure,r.target].join('|')).join('|')
      },
      TimeModel:{studyMinuteToHHMM:()=> '08:00'},
      sameDataValue:(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b),
      Number,Object,Array
    });
    vm.runInContext(src+'\nglobalThis.covered=savedDayCoversSessionEvidence;',ctx);
    const covered=(...args:unknown[])=>method(ctx,'covered')(...args);
    const controller=method(actions,'createController')({runtime:{TimerEngine:{}},state:{},ActiveSessionRuntime:{classify:()=> 'previous',sessionSnapshot:()=>snap},ActiveSessionCodec:{sanitizeCurrent:(v:unknown)=>v},AppData:field(ctx,'AppData'),DailyRecordCodec:{savedDayCoversSessionEvidence:covered},AppDiagnostics:field(ctx,'AppDiagnostics')});
    return {ctx:{covers:async(value:unknown)=>method(controller,'savedDayCoversActiveSession')(value),covered},checks:()=>checked};
  };
  const cases:[string,unknown,unknown,boolean][]=[
    ['exact',saved,snapshot,true],
    ['different reflection',{...saved,reflection:'Different'},snapshot,false],
    ['different focus',{...saved,results:{'ethics-1':{...saved.results['ethics-1'],actualSeconds:200}}},snapshot,false],
    ['different saved-day revision',{...saved,sourceRevision:8},snapshot,true],
    ['later preserved progress',{...saved,sourceRevision:99,results:{'ethics-1':{...saved.results['ethics-1'],completion:75,done:2,actualSeconds:500}}},snapshot,true],
    ['different applied schedule',{...saved,schedule:[{...row,name:'Other Work'}]},snapshot,false],
    ['different practice evidence',saved,{...snapshot,practice:{runs:[{id:'unrecorded'}]}},false],
    ['unacknowledged session',saved,{...snapshot,savedRevision:6},false],
    ['unrecorded schedule adjustment',saved,{...snapshot,scheduleAdjustments:{'ethics-1':{startMin:240}}},false],
    ['covered schedule adjustment',{...saved,results:{'ethics-1':{...saved.results['ethics-1'],adjustedStart:'08:00'}}},{...snapshot,scheduleAdjustments:{'ethics-1':{startMin:240}}},true],
    ['unrecorded wall-clock evidence',saved,{...snapshot,taskState:{'ethics-1':{...task,actual:{...task.actual,clock:{startedAt:'2026-08-27T07:00:00.000Z'}}}}},false],
    ['missing day',null,snapshot,false]
  ];
  for(const [label,record,snap,expected] of cases){
    const {ctx,checks}=createContext(record,snap);
    assert.equal(await ctx.covers({...session,snapshot:snap}),expected,label);
    assert.equal(checks(),expected?1:0,label+' strict canonical receipt');
  }
  const verified=createContext(saved,snapshot,{rejectRead:true});
  assert.equal(await verified.ctx.covers(session),false,'emergency-only Saved Day cannot retire prior work');
  const richer={...saved,sourceRevision:99,results:{'ethics-1':{...saved.results['ethics-1'],completion:75,done:2,actualSeconds:500}}};
  const advanced=createContext(richer,snapshot);
  assert.equal(advanced.ctx.covered(richer,session,{allowAdvances:true}),true,'a genuinely continuing session may exceed the shared evidence without matching unrelated revisions');
  assert.equal(advanced.ctx.covered({...richer,results:{'ethics-1':{...richer.results['ethics-1'],actualSeconds:100}}},session,{allowAdvances:true}),false,'a Saved Day that drops previously recorded work does not cover the old session');
  assert.equal(advanced.ctx.covered({...richer,schedule:[{...row,name:'Different plan'}]},session,{allowAdvances:true}),false,'a same-date Saved Day for another schedule is not a safe retirement receipt');

  // BF-C6.2 (G): a verified Day may contain later finish time only when
  // the original start is unchanged AND the actual focus seconds increased.
  const clockStart='2026-08-27T07:00:00.000Z',clockEnd='2026-08-27T07:05:00.000Z';
  const timedSnapshot={...snapshot,taskState:{'ethics-1':{...task,actual:{
    seconds:300,clock:{startedAt:clockStart,endedAt:clockEnd}}}}};
  const extendedDay={...saved,results:{'ethics-1':{...saved.results['ethics-1'],
    actualStart:clockStart,actualEnd:'2026-08-27T07:09:00.000Z',actualSeconds:540}}};
  const timed=createContext(extendedDay,timedSnapshot);
  const oldTimedSession={...session,snapshot:timedSnapshot};
  assert.equal(timed.ctx.covered(extendedDay,oldTimedSession,{allowAdvances:true}),true,
    'an actual longer focus interval with the same start is covered');
  assert.equal(timed.ctx.covered({...extendedDay,results:{'ethics-1':{
    ...extendedDay.results['ethics-1'],actualSeconds:300}}},oldTimedSession,{allowAdvances:true}),false,
    'moving only the wall clock is not evidence of extended focus');
  assert.equal(timed.ctx.covered({...extendedDay,results:{'ethics-1':{
    ...extendedDay.results['ethics-1'],actualStart:'2026-08-27T07:01:00.000Z'}}},oldTimedSession,{allowAdvances:true}),false,
    'a changed start remains a different recorded interval');
  assert.equal(timed.ctx.covered({...extendedDay,results:{'ethics-1':{
    ...extendedDay.results['ethics-1'],actualEnd:'2026-08-27T07:04:00.000Z'}}},oldTimedSession,{allowAdvances:true}),false,
    'an earlier end is not a safe continuation');

  // A partial Practice Pacer record can grow into a completed run only with
  // an exact unit-prefix and identical identity, target and plan metadata.
  const priorRun={targetMs:60000,unitMs:[61000],partial:true,taskId:'ethics-1',totalUnits:3};
  const laterRun={targetMs:60000,unitMs:[61000,59000],taskId:'ethics-1',totalUnits:3};
  const practiceSnap={...snapshot,practice:{runs:[priorRun]}};
  const practiceDay={...saved,practiceRuns:[laterRun]};
  const practice=createContext(practiceDay,practiceSnap);
  const practiceSession={...session,snapshot:practiceSnap};
  assert.equal(practice.ctx.covered(practiceDay,practiceSession,{allowAdvances:true}),true,
    'later completed practice runs preserve prior partial units');
  assert.equal(practice.ctx.covered({...practiceDay,practiceRuns:[{...laterRun,unitMs:[62000,59000]}]},practiceSession,{allowAdvances:true}),false,
    'rewritten practice units never count as a continuation');
  assert.equal(practice.ctx.covered({...practiceDay,practiceRuns:[{...laterRun,targetMs:70000}]},practiceSession,{allowAdvances:true}),false,
    'a different practice pacing target is not the same run');
  const doubled={...snapshot,practice:{runs:[priorRun,priorRun]}};
  assert.equal(practice.ctx.covered(practiceDay,{...session,snapshot:doubled},{allowAdvances:true}),false,
    'one saved run cannot cover two distinct earlier records');
  // Exact matches are reserved ahead of overlapping partial prefixes, or
  // the first partial can steal the only complete-run match unnecessarily.
  const completedRun={...laterRun};
  const longerRun={...laterRun,unitMs:[61000,59000,57000]};
  const overlappingDay={...saved,practiceRuns:[completedRun,longerRun]};
  const overlappingSnap={...snapshot,practice:{runs:[priorRun,completedRun]}};
  assert.equal(practice.ctx.covered(overlappingDay,{...session,snapshot:overlappingSnap},{allowAdvances:true}),true,
    'exact-first matching avoids a spurious conflict between overlapping practice prefixes');
}

// A Saved Day suppresses a reminder only when current canonical/live evidence is covered.
{
  for(const spec of [
    {label:'canonical covered session',activeInIdb:true,coverage:true,expected:true},
    {label:'different study evidence',activeInIdb:true,coverage:false,expected:false},
    {label:'local-only session',activeInIdb:false,coverage:true,expected:false},
    {label:'missing day',activeInIdb:true,coverage:true,missing:true,expected:false},
    {label:'failed canonical verification',activeInIdb:true,coverage:true,verifyFailure:true,expected:false}
  ]){
    const dayRecord=spec.missing?null:{date,recordKind:'study',reflection:'Saved'};
    const trial=fixture({savedRevision:7,active:{date,status:'active',snapshot:{contentRevision:7,savedRevision:7}},activeInIdb:spec.activeInIdb,dayRecord,
      verifyFailure:spec.verifyFailure===true,coverage:()=>spec.coverage});
    assert.equal(await trial.coordinator.savedRecordExistsForDate(date),spec.expected,spec.label);
  }
}

// Historical Review must never reach automatic rollover finalization.
{
  const previous=fixture({panel:'previous',rolloverResult:true});
  assert.equal(await previous.coordinator.handleStudyDayRollover(),false);
  assert.equal(previous.events.some(event=>event[0]==='save'),false);
  assert.equal(previous.events.some(event=>event[0]==='rollover'),false);
}

// Suspended Review delegates canonical finalization to ReviewSaveService and
// never performs a second Active Session write.
{
  for(const [hasTasks,success] of [[false,true],[false,false],[true,true],[true,false]] as const){
    const suspended={date,status:'suspended',snapshot:{date,contentRevision:7,savedRevision:0,timerRuntime:null}};
    const trial=fixture({tasks:hasTasks?[{kind:'work'}]:[],active:suspended,panel:'suspended',saveResult:success});
    assert.equal(await trial.coordinator.saveDayRecord(),success);
    assert.equal(trial.events.some(event=>event[0]==='hydrate'),!hasTasks);
    assert.deepEqual(trial.events.filter(event=>event[0]==='save').map(event=>field(event[1],'closeSession')),[true]);
    assert.equal(trial.events.some(event=>event[0]==='done'),success);
    assert.equal(trial.state().panelMode,success?'none':'suspended');
    assert.equal(trial.state().writes,0,'suspended Save Today must not write a second Active Session acknowledgement');
  }
}

console.log(JSON.stringify({status:'PASS',suite:'session-persistence-safety',canonicalSavedDay:true,previousDayRetirement:true,productionFunctions:true}));
