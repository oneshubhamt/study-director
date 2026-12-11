import fs from 'node:fs';
import path from 'node:path';

// P6.2 check ledger (docs/typescript/P6-CHECK-LEDGER.json): the failure-domain
// areas and the disposition of every source-text check removed from them.
// A kept structural check is recorded where it stands, by a `// structural:`
// comment, so only removals live here. A replaced check names the behavior
// witness that took over and the mutation that proves it; `mutation.mjs
// --ledger` replays those proofs. Reading validates the whole ledger so a
// stale anchor or mutation fails the fast suite instead of a later replay.

export const LEDGER_PATH='docs/typescript/P6-CHECK-LEDGER.json';
export type LedgerArea=Readonly<{id:string;name:string;status:'open'|'closed';closed:string;contracts:readonly string[];tests:readonly string[]}>;
// One proof per behavior the removed check claimed: the mutation breaks that
// behavior in the source, and the witness must fail through its intended assertion.
export type LedgerProof=Readonly<{test:string;assertions:readonly string[];file:string;find:string;replace:string}>;
// `original` is the removed check's pattern as written, so the assertion-strength
// comparison reports it as removed rather than missing.
type Common=Readonly<{id:string;area:string;contract:string;claim:string;original:string}>;
export type LedgerCheck=Common&(Readonly<{disposition:'replaced';proofs:readonly LedgerProof[]}>|Readonly<{disposition:'retired';reason:string}>);
export type CheckLedger=Readonly<{areas:readonly LedgerArea[];checks:readonly LedgerCheck[]}>;

function record(value:unknown,label:string):object{
  if(typeof value!=='object'||value===null||Array.isArray(value))throw new TypeError(`${label} must be an object.`);
  return value;
}
function text(value:object,key:string,label:string,empty=false):string{
  const item:unknown=Reflect.get(value,key);
  if(typeof item!=='string'||!empty&&!item)throw new TypeError(`${label}.${key} must be ${empty?'a string':'a non-empty string'}.`);
  return item;
}
function list(value:object,key:string,label:string):readonly string[]{
  const item:unknown=Reflect.get(value,key);
  if(!Array.isArray(item))throw new TypeError(`${label}.${key} must be an array.`);
  return Object.freeze(item.map((entry:unknown,index)=>{if(typeof entry!=='string'||!entry)throw new TypeError(`${label}.${key}[${index}] must be a non-empty string.`);return entry;}));
}
const STUB=/^(?:import|export (?:\*|\{[^}]*\}) from) '([^']+\.mts)';$/mu;
// The checked owner behind a stable entry (a stub of at most three lines), or the file itself.
export function ownerOf(root:string,file:string){
  const text=fs.readFileSync(path.join(root,file),'utf8'),target=STUB.exec(text);
  if(!target||text.split('\n').filter(Boolean).length>3)return file;
  return path.relative(root,path.resolve(root,path.dirname(file),target[1]!)).split(path.sep).join('/');
}
function occurrences(haystack:string,needle:string){let count=0;for(let at=haystack.indexOf(needle);at>=0;at=haystack.indexOf(needle,at+1))count++;return count;}

export function readCheckLedger(root:string):CheckLedger{
  const raw:unknown=JSON.parse(fs.readFileSync(path.join(root,LEDGER_PATH),'utf8'));
  const ledger=record(raw,'ledger');
  if(Reflect.get(ledger,'format')!=='study-director.p6-check-ledger'||Reflect.get(ledger,'version')!==1)throw new TypeError('Unknown check-ledger format or version.');
  const exists=(file:string,label:string)=>{if(!fs.existsSync(path.join(root,file)))throw new Error(`${label} names a missing file: ${file}`);return file;};
  const areaRows:unknown=Reflect.get(ledger,'areas'),checkRows:unknown=Reflect.get(ledger,'checks');
  if(!Array.isArray(areaRows)||!Array.isArray(checkRows))throw new TypeError('ledger.areas and ledger.checks must be arrays.');
  const areas=areaRows.map((row:unknown,index):LedgerArea=>{
    const label=`areas[${index}]`,value=record(row,label),status=text(value,'status',label),closed=text(value,'closed',label,true);
    if(status!=='open'&&status!=='closed')throw new TypeError(`${label}.status must be open or closed.`);
    if((status==='closed')!==/^[0-9a-f]{7,40}$/u.test(closed))throw new TypeError(`${label}: a closed area names its closing commit, an open one none.`);
    return Object.freeze({id:text(value,'id',label),name:text(value,'name',label),status,closed,contracts:list(value,'contracts',label),tests:list(value,'tests',label)});
  });
  const areaIds=new Set(areas.map(area=>area.id));
  if(areaIds.size!==areas.length)throw new Error('Check-ledger area ids must be unique.');
  const checks=checkRows.map((row:unknown,index):LedgerCheck=>{
    const label=`checks[${index}]`,value=record(row,label),disposition=text(value,'disposition',label);
    const common={id:text(value,'id',label),area:text(value,'area',label),contract:text(value,'contract',label),claim:text(value,'claim',label),original:text(value,'original',label)};
    if(!areaIds.has(common.area))throw new Error(`${label} names an unknown area: ${common.area}`);
    const owner=ownerOf(root,exists(common.contract,`${label}.contract`));
    if(fs.readFileSync(path.join(root,owner),'utf8').includes(common.original))throw new Error(`${label} is recorded as removed but its check is still in ${owner}`);
    if(disposition==='retired')return Object.freeze({...common,disposition,reason:text(value,'reason',label)});
    if(disposition!=='replaced')throw new TypeError(`${label}.disposition must be replaced or retired.`);
    const rows:unknown=Reflect.get(value,'proofs');
    if(!Array.isArray(rows)||!rows.length)throw new TypeError(`${label}.proofs must list at least one proof.`);
    const proofs=rows.map((row:unknown,at):LedgerProof=>{
      const where=`${label}.proofs[${at}]`,proof=record(row,where);
      const test=exists(text(proof,'test',where),where),assertions=list(proof,'assertions',where);
      const file=exists(text(proof,'file',where),where),find=text(proof,'find',where),replace=text(proof,'replace',where,true);
      const testText=fs.readFileSync(path.join(root,test),'utf8'),source=fs.readFileSync(path.join(root,file),'utf8');
      if(!assertions.length)throw new TypeError(`${where} needs at least one intended assertion.`);
      for(const assertion of assertions)if(occurrences(testText,assertion)!==1)throw new Error(`${where}: intended assertion must occur exactly once in ${test}: ${assertion}`);
      if(occurrences(source,find)!==1)throw new Error(`${where}: mutation text must occur exactly once in ${file}: ${find}`);
      if(find===replace)throw new Error(`${where}: a mutation must change the source.`);
      return Object.freeze({test,assertions,file,find,replace});
    });
    return Object.freeze({...common,disposition,proofs:Object.freeze(proofs)});
  });
  if(new Set(checks.map(check=>check.id)).size!==checks.length)throw new Error('Check-ledger check ids must be unique.');
  return Object.freeze({areas:Object.freeze(areas),checks:Object.freeze(checks)});
}
