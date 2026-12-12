import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {BROWSER_TEST_MANIFEST} from './browser-tests.mts';
import {ownerOf,readCheckLedger} from './check-ledger.mts';
import {CRITICAL_PATHS} from './coverage-risk.mts';
import {discoverFastTests,discoverTestFiles} from './test-discovery.mts';

// Phase 6 scoreboard: the programme's measurable indicators, computed from the
// working tree so progress is read from the repository rather than recalled.
//   node tests/helpers/programme-metrics.mts [--strength]
// --strength also reruns the assertion-strength comparison (tracked files only).
// A source-text check counts as classified when its line, or the line above it,
// carries `// structural: <reason>` or `// after-sdvc1: <behavior to witness>` (D-19:
// replacement deferred until after SDVC1), or its file carries `// structural-file: <reason>`.
// Baseline values are P6.0's measurements at 66cffde8 (docs/typescript/P6-BASELINE.md).

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const read=(file:string)=>fs.readFileSync(path.join(root,file),'utf8');
const relative=(file:string)=>path.relative(root,file).split(path.sep).join('/');
const CHECK=/assert\.(?:match|doesNotMatch)\(/gu;
const owner=(file:string)=>ownerOf(root,file);
const converted=(file:string)=>file.endsWith('.mts')||owner(file)!==file;

// Owners of tests/architecture/storage entries, for the P6.2 subtotal.
const storageOwners=new Set(discoverTestFiles(path.join(root,'tests/architecture/storage')).map(file=>owner(relative(file))));
function sourceTextChecks(){
  const owners=[...new Set(discoverTestFiles(path.join(root,'tests/architecture')).map(file=>owner(relative(file))))].sort();
  let total=0,classified=0,deferred=0,storage=0;const open:[string,number][]=[];
  for(const file of owners){
    const lines=read(file).split('\n'),wholeFile=lines.some(line=>line.includes('// structural-file:'));
    let count=0,kept=0;
    const marked=(index:number,marker:string)=>lines[index]?.includes(marker)||lines[index-1]?.trim().startsWith(marker);
    lines.forEach((line,index)=>{
      const found=line.match(CHECK)?.length??0;count+=found;
      if(found&&(wholeFile||marked(index,'// structural:')))kept+=found;
      else if(found&&marked(index,'// after-sdvc1:')){kept+=found;deferred+=found;}
    });
    total+=count;classified+=kept;
    if(storageOwners.has(file))storage+=count;
    if(count>kept)open.push([file,count-kept]);
  }
  return {total,classified,deferred,storage,open:open.sort((a,b)=>b[1]-a[1])};
}

// P6.0 assigned every inventoried path a primary pass; a path counts as
// converted once it is a strict owner or a stable entry to one.
function passProgress(){
  const progress=new Map<string,{done:number;total:number;gone:number}>();
  for(const row of read('docs/typescript/P6-BASELINE.tsv').trim().split('\n').slice(1)){
    const [file='',,,,,pass='']=row.split('\t');
    if(!/^6\.[2-5]$/u.test(pass)||!/^tests\/.*\.m?[jt]s$/u.test(file))continue;
    const entry=progress.get(pass)??{done:0,total:0,gone:0};entry.total++;
    if(!fs.existsSync(path.join(root,file)))entry.gone++;else if(converted(file))entry.done++;
    progress.set(pass,entry);
  }
  return progress;
}

function permanentMutants(){
  const text=read('tests/helpers/mutation.mts'),registry=text.slice(text.indexOf('const mutations'),text.indexOf('const witnesses'));
  return registry.match(/Object\.freeze\(\{\s*"?id"?:/gu)?.length??0;
}

function strength(){
  const report=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'programme-metrics-')),'strength.json');
  execFileSync(process.execPath,[path.join(root,'tests/helpers/assertion-strength.mts'),report],{cwd:root,stdio:'ignore'});
  const parsed:unknown=JSON.parse(fs.readFileSync(report,'utf8')),totals:unknown=typeof parsed==='object'&&parsed!==null?Reflect.get(parsed,'totals'):null;fs.rmSync(path.dirname(report),{recursive:true,force:true});
  const value=(name:string)=>typeof totals==='object'&&totals!==null&&name in totals?String(Reflect.get(totals,name)):'?';
  return `${value('weaker')} weaker, ${value('missing')} unpaired (each reviewed), ${value('removed')} removed with ledger proof, ${value('same')} same`;
}

const head=execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const checks=sourceTextChecks(),passes=passProgress();
const fast=['unit','integration','architecture'].map(category=>discoverFastTests(root,category).length);
const browser=[BROWSER_TEST_MANIFEST.smoke.length,BROWSER_TEST_MANIFEST.feature.length,BROWSER_TEST_MANIFEST.extended.length];
const n=(value:number)=>value.toLocaleString('en-US'),sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
const ledger=readCheckLedger(root),closed=ledger.areas.filter(area=>area.status==='closed');
const removed=(disposition:string)=>ledger.checks.filter(check=>check.disposition===disposition).length;
const passText=[...passes].sort(([a],[b])=>a.localeCompare(b)).map(([pass,{done,total,gone}])=>`P${pass} ${done}/${total}${gone?` (${gone} merged away)`:''}`).join('; ');
const rows:[string,string,string,string][]=[
  ['P6.2 areas closed (D-18 definition of done)','0',`${closed.length} of ${ledger.areas.length}${closed.length?` (${closed.map(area=>area.id).join(', ')})`:''}`,'Every area closed with its indicators moved'],
  ['Source-text checks in architecture owners','1,244',`${n(checks.total)} (storage ${checks.storage})`,'Behavioral ones replaced by mutant-proven tests; the rest kept for a reason'],
  ['…classified (structural, or replacement after SDVC1)','0',`${checks.classified} of ${n(checks.total)} (${checks.deferred} after SDVC1)`,'Every remaining check classified; data-safety ones replaced before SDVC1 (D-19)'],
  ['…removed with recorded proof (P6-CHECK-LEDGER)','0',`${removed('replaced')} replaced by a proven witness, ${removed('retired')} retired`,'Each removal replayable with mutation.mjs --ledger'],
  ['Fast-suite files (unit/integration/architecture)','170',`${sum(fast)} (${fast.join('/')})`,'Grouped by failure domain where measurement supports it; F33\'s ~95 is an estimate, not a target'],
  ['Browser tests (smoke/feature/extended)','59 (13/36/10)',`${sum(browser)} (${browser.join('/')})`,'Merged only where setup and failure modes match (P6.4)'],
  ['Permanent mutants','14',String(permanentMutants()),'Each guarded fault proven through its intended assertion'],
  ['Critical-path source anchors (coverage-risk)','10',String(CRITICAL_PATHS.length),'Replaced by mutants (4f)'],
  ['Inventoried test paths converted (by P6.0 pass)','—',passText,'Converted and improved together'],
];
if(process.argv.includes('--strength'))rows.push(['Converted assertions vs 66cffde8 originals','—',strength(),'0 weaker; each unpaired check reviewed']);
console.log(`Phase 6 indicators at ${head} (node tests/helpers/programme-metrics.mts; manual timings and D1–D7 are in TS-CONVERSION-EXECUTION.md)`);
console.log('| Indicator | Baseline 66cffde8 | Now | Objective |\n| --- | --- | --- | --- |');
for(const row of rows)console.log(`| ${row.join(' | ')} |`);
console.log(`Largest unclassified source-text owners: ${checks.open.slice(0,6).map(([file,count])=>`${path.basename(file)} ${count}`).join(', ')}`);
