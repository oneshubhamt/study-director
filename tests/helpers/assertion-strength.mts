// Compares the assertions of each test converted in Phase 6 with its
// JavaScript original and lists those that disappeared or became weaker
// (docs/typescript/PHASE-6.md, D-17). Read-only: it reads Git history and
// the working tree, and writes its report only to the path it is given.
// Verdicts: same (identical after typing-only spelling), changed (paired,
// operands differ: review by hand), weaker (paired with a weaker operator),
// moved (its message is now in another file), missing (unpaired: review).
// A file absent at the baseline is listed as new, not compared.
//
//   node tests/helpers/assertion-strength.mts <report.json> [baseline-sha]
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {readCheckLedger} from './check-ledger.mts';

type Assertion={op:string;args:readonly string[];message:string;line:number};
type Verdict='same'|'changed'|'weaker'|'moved'|'missing'|'removed';
type Finding={verdict:Verdict;original:Assertion;successor:Assertion|null;where:string};
type FileReport={original:string;successor:string;assertions:number;counts:Record<Verdict,number>;findings:readonly Finding[]};
const VERDICTS=['same','changed','weaker','moved','missing','removed'] as const satisfies readonly Verdict[];
const noCounts=():Record<Verdict,number>=>({same:0,changed:0,weaker:0,moved:0,missing:0,removed:0});

const BASELINE_DEFAULT='66cffde8';
const git=(...args:string[])=>execFileSync('git',args,{encoding:'utf8',maxBuffer:256*1024*1024});
const KEYWORDS=new Set(['return','typeof','case','in','of','void','delete','throw','new','yield','await','instanceof','else','do']);

// Marks which characters are code, so that strings, templates, regular
// expressions and comments never count as calls, parentheses or commas.
function codeMask(text:string):Uint8Array{
  const mask=new Uint8Array(text.length),templateDepths:number[]=[];
  let i=0,braceDepth=0,lastCode='',lastWord='';
  const isWord=(c:string)=>/[\w$]/u.test(c);
  while(i<text.length){
    const c=text[i]!,next=text[i+1]??'';
    if(c==='/'&&next==='/'){while(i<text.length&&text[i]!=='\n')i++;continue;}
    if(c==='/'&&next==='*'){const end=text.indexOf('*/',i+2);i=end<0?text.length:end+2;continue;}
    if(c==='\''||c==='"'){i++;while(i<text.length&&text[i]!==c){if(text[i]==='\\')i++;i++;}i++;lastCode=c;lastWord='';continue;}
    if(c==='`'){i=skipTemplate(i+1);lastCode='`';lastWord='';continue;}
    // The brace that closes an interpolation resumes its template.
    if(c==='}'&&templateDepths.length&&braceDepth-1===templateDepths.at(-1)){braceDepth--;templateDepths.pop();i=skipTemplate(i+1);lastCode='`';continue;}
    if(c==='/'&&(lastCode===''||'(,=:[!&|?{};+-*%<>~^'.includes(lastCode)||KEYWORDS.has(lastWord))){
      i++;let inClass=false;
      while(i<text.length&&(inClass||text[i]!=='/')&&text[i]!=='\n'){if(text[i]==='\\')i++;else if(text[i]==='[')inClass=true;else if(text[i]===']')inClass=false;i++;}
      i++;while(i<text.length&&/[a-z]/u.test(text[i]!))i++;lastCode='/';lastWord='';continue;
    }
    mask[i]=1;
    if(c==='{')braceDepth++;else if(c==='}')braceDepth--;
    if(!/\s/u.test(c)){lastCode=c;lastWord=isWord(c)?(isWord(text[i-1]??'')&&mask[i-1]?lastWord+c:c):'';}
    i++;
  }
  return mask;
  // Returns the index after the template's closing backtick, or at the
  // start of an interpolation (whose closing brace resumes the template).
  function skipTemplate(start:number):number{
    let j=start;
    while(j<text.length){
      if(text[j]==='\\'){j+=2;continue;}
      if(text[j]==='`')return j+1;
      if(text[j]==='$'&&text[j+1]==='{'){templateDepths.push(braceDepth);braceDepth++;mask[j+1]=1;return j+2;}
      j++;
    }
    return j;
  }
}

function splitArgs(text:string,mask:Uint8Array,open:number):{args:string[];end:number}{
  const args:string[]=[];let depth=0,start=open+1;
  for(let i=open;i<text.length;i++){
    if(!mask[i])continue;
    const c=text[i];
    if(c==='('||c==='['||c==='{')depth++;
    else if(c===')'||c===']'||c==='}'){depth--;if(depth===0){const last=text.slice(start,i).trim();if(last)args.push(last);return {args,end:i};}}
    else if(c===','&&depth===1){args.push(text.slice(start,i).trim());start=i+1;}
  }
  return {args,end:text.length};
}

export function assertions(text:string):Assertion[]{
  const mask=codeMask(text),out:Assertion[]=[],pattern=/(?<![\w$.])assert(?:\.(\w+))?\s*\(/gu;
  for(const match of text.matchAll(pattern)){
    const at=match.index;if(!mask[at])continue;
    const open=at+match[0].length-1,{args}=splitArgs(text,mask,open),op=match[1]??'ok';
    const last=args.at(-1)??'',quoted=/^(['"`])([\s\S]*)\1$/u.exec(last);
    const takesMessage=messageIndex(op);
    const message=quoted&&args.length>takesMessage?quoted[2]!:'';
    out.push({op,args:message?args.slice(0,-1):args,message:normalizeMessage(message),line:text.slice(0,at).split('\n').length});
  }
  return out;
}
// Index of the optional message argument for each assert function.
function messageIndex(op:string){return ['ok','fail','ifError','throws','rejects','doesNotThrow','doesNotReject'].includes(op)?1:2;}
const normalizeMessage=(text:string)=>text.replace(/\s+/gu,' ').trim();
// Ignores spelling that typing introduced without changing what is compared.
export function normalizeExpression(text:string){
  return unwrap(text)
    .replace(/\s+as\s+(?:const|unknown|[A-Z][\w$.]*(?:<[^>]*>)?(?:\[\])?)(?![\w$])/gu,'')
    .replace(/Reflect\.get\(([^,()]+),\s*'([\w$]+)'\)/gu,'$1.$2')
    .replace(/\[\s*'([A-Za-z_$][\w$]*)'\s*\]/gu,'.$1')
    .replace(/\["([A-Za-z_$][\w$]*)"\]/gu,'.$1')
    .replace(/\?\./gu,'.')
    .replace(/([\w$)\]])!(?=[.[\])\s,;]|$)/gu,'$1')
    .replace(/\s+/gu,'')
    .replace(/"/gu,'\'');
}
// Checked VM-boundary readers return their argument unchanged or throw, so
// required(x), jsonString(x) and method(x,'name')(...) compare as x and x.name(...).
const WRAPPERS=['required','jsonString','jsonObject','jsonArray','jsonNumber','jsonBoolean'];
function unwrap(text:string):string{
  let out=text;
  for(let changed=true;changed;){
    changed=false;
    const match=new RegExp(`(?<![\\w$.])(${WRAPPERS.join('|')}|method|field)\\(`,'u').exec(out);
    if(!match)break;
    const open=match.index+match[0].length-1;let depth=0,close=-1,comma=-1;
    for(let i=open;i<out.length;i++){const c=out[i];if(c==='('||c==='['||c==='{')depth++;else if(c===')'||c===']'||c==='}'){depth--;if(depth===0){close=i;break;}}else if(c===','&&depth===1&&comma<0)comma=i;}
    if(close<0)break;
    const name=match[1]!,first=out.slice(open+1,comma>0?comma:close).trim();
    let replacement=first;
    if(name==='method'||name==='field'){const key=/^\s*'([\w$]+)'\s*$/u.exec(comma>0?out.slice(comma+1,close):'');if(!key)break;replacement=`${first}.${key[1]}`;}
    else if(comma>0)break;
    out=out.slice(0,match.index)+replacement+out.slice(close+1);changed=true;
  }
  return out;
}
const RANK:Readonly<Record<string,number>>={equal:3,strictEqual:3,deepEqual:3,deepStrictEqual:3,partialDeepStrictEqual:2,notEqual:2,notStrictEqual:2,notDeepEqual:2,notDeepStrictEqual:2,match:2,doesNotMatch:2,ok:1,fail:3,ifError:3,doesNotThrow:1,doesNotReject:1};
function rank(item:Assertion){
  if(item.op==='throws'||item.op==='rejects')return item.args.length>1?3:1;
  return RANK[item.op]??1;
}

// Pairs each original assertion with its successor in stages: identical,
// same message, same operator and operands, same expected value, then the
// most similar remaining operands. Only an unpaired original is missing.
function compare(original:readonly Assertion[],successor:readonly Assertion[],elsewhere:ReadonlyMap<string,readonly Assertion[]>):Finding[]{
  const remaining=[...successor],findings:Finding[]=[],lastOriginal=Math.max(1,...original.map(item=>item.line)),lastSuccessor=Math.max(1,...successor.map(item=>item.line));
  const at=(item:Assertion,list:'original'|'successor')=>item.line/(list==='original'?lastOriginal:lastSuccessor);
  const sameArgs=(a:Assertion,b:Assertion)=>a.args.length===b.args.length&&a.args.every((arg,index)=>normalizeExpression(arg)===normalizeExpression(b.args[index]!));
  const nearest=(item:Assertion,candidates:readonly Assertion[])=>candidates.reduce<Assertion|null>((best,other)=>!best||Math.abs(at(other,'successor')-at(item,'original'))<Math.abs(at(best,'successor')-at(item,'original'))?other:best,null);
  // The most similar candidate wins; position breaks ties.
  const take=(item:Assertion,predicate:(other:Assertion)=>boolean)=>{
    const candidates=remaining.filter(predicate);if(!candidates.length)return null;
    const best=Math.max(...candidates.map(other=>similarity(item,other))),chosen=nearest(item,candidates.filter(other=>similarity(item,other)===best))!;
    remaining.splice(remaining.indexOf(chosen),1);return chosen;
  };
  const verdict=(item:Assertion,other:Assertion):Verdict=>rank(other)<rank(item)?'weaker':other.op===item.op&&sameArgs(item,other)?'same':'changed';
  let pending=[...original];
  const stage=(predicate:(item:Assertion,other:Assertion)=>boolean)=>{
    const left:Assertion[]=[];
    for(const item of pending){const other=take(item,candidate=>predicate(item,candidate));if(other)findings.push({verdict:verdict(item,other),original:item,successor:other,where:''});else left.push(item);}
    pending=left;
  };
  stage((item,other)=>other.op===item.op&&other.message===item.message&&sameArgs(item,other));
  stage((item,other)=>!!item.message&&other.message===item.message);
  stage((item,other)=>other.op===item.op&&sameArgs(item,other));
  stage((item,other)=>item.args.length>1&&other.args.length>1&&RANK[item.op]===RANK[other.op]&&normalizeExpression(item.args[1]!)===normalizeExpression(other.args[1]!)&&similarity(item,other)>=0.25);
  stage((item,other)=>similarity(item,other)>=0.6);
  for(const item of pending){
    const moved=item.message?[...elsewhere].find(([,list])=>list.some(other=>other.message===item.message)):undefined;
    findings.push(moved?{verdict:'moved',original:item,successor:moved[1].find(other=>other.message===item.message)??null,where:moved[0]}:{verdict:'missing',original:item,successor:null,where:''});
  }
  return findings;
}
const IGNORED=new Set(['assert','await','String','Number','Boolean','Object','jsonString','jsonObject','jsonArray','required','method','freeze','true','false','null','undefined','length','value','u']);
function tokens(item:Assertion){return new Set(item.args.flatMap(arg=>normalizeExpression(arg).split(/[^\w$]+/u)).filter(token=>token.length>1&&!IGNORED.has(token)));}
function similarity(a:Assertion,b:Assertion){
  const x=tokens(a),y=tokens(b);if(!x.size||!y.size)return 0;
  let shared=0;for(const token of x)if(y.has(token))shared++;
  return shared/(x.size+y.size-shared);
}

function convertedPairs(){
  const pairs:{original:string;successor:string}[]=[];
  for(const file of git('ls-files','tests').split('\n').filter(name=>name.endsWith('.mjs'))){
    const text=fs.readFileSync(file,'utf8'),target=/^import '([^']+\.mts)';$/mu.exec(text);
    if(text.split('\n').filter(Boolean).length>3||!target)continue;
    pairs.push({original:file,successor:path.relative('.',path.resolve(path.dirname(file),target[1]!))});
  }
  return pairs;
}

if(import.meta.main)main();
function main(){
  const [reportPath,baseline=BASELINE_DEFAULT]=process.argv.slice(2);
  if(!reportPath)throw new Error('Usage: node tests/helpers/assertion-strength.mts <report.json> [baseline-sha]');
  const current=new Map<string,readonly Assertion[]>();
  for(const file of git('ls-files','tests').split('\n').filter(name=>/\.m?[jt]s$/u.test(name)))current.set(file,assertions(fs.readFileSync(file,'utf8')));
  const files:FileReport[]=[],added:string[]=[],removals=readCheckLedger(process.cwd()).checks;
  const existed=new Set(git('ls-tree','-r','--name-only',baseline,'tests').split('\n'));
  for(const pair of convertedPairs()){
    if(!existed.has(pair.original)){added.push(pair.original);continue;}
    const before=git('show',`${baseline}:${pair.original}`);
    const original=assertions(before),successor=current.get(pair.successor)??[];
    const elsewhere=new Map([...current].filter(([file])=>file!==pair.successor));
    // A check removed with a recorded proof (P6-CHECK-LEDGER) is reported as removed, naming its row.
    const ledgered=new Map(removals.filter(row=>row.contract===pair.original).map(row=>[normalizeExpression(row.original),row.id]));
    const findings=compare(original,successor,elsewhere).map(item=>{const row=item.verdict==='missing'?ledgered.get(normalizeExpression(item.original.args[1]??'')):undefined;return row?{...item,verdict:'removed' as const,where:row}:item;});
    const counts=noCounts();for(const item of findings)counts[item.verdict]++;
    files.push({original:pair.original,successor:pair.successor,assertions:original.length,counts,findings:findings.filter(item=>item.verdict!=='same')});
  }
  const totals=noCounts();
  for(const file of files)for(const verdict of VERDICTS)totals[verdict]+=file.counts[verdict];
  fs.writeFileSync(reportPath,JSON.stringify({baseline,files:files.length,totals,added,report:files},null,1));
  console.log(JSON.stringify({status:'REPORTED',baseline,files:files.length,added:added.length,totals,report:reportPath},null,2));
}
