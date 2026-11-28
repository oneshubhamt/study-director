import {readRuntimeSource} from '../runtime-source.mts';
import {registeredExports,method} from '../registered-exports.mts';
import {jsonObject,jsonString,jsonArray} from './read-verification.mts';
import {required} from '../repository-note-ports.mts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createStoreZip} from '../../../portable/zip.ts';
import {createProcessingEngine} from '../../../portable/processing.ts';

const run=(file:string)=>{vm.runInThisContext(readRuntimeSource(new URL(file,import.meta.url)),{filename:file});};
run('../../../source/core/internal.ts');run('../../../source/core/note-export.ts');
const module=registeredExports(globalThis,'note-export'),descriptor=jsonObject(module);
assert.equal(descriptor['format'],'study-director.note-export-module');
assert.equal(descriptor['contractVersion'],2);
const maxExportBytes=jsonObject(descriptor['limits'])['maxExportBytes'];
assert.equal(maxExportBytes,128*1024*1024);
const cleanBaseName=method(descriptor['testing'],'cleanBaseName');
assert.equal(cleanBaseName('../A:*?\\B'),'A B');
assert.equal(cleanBaseName('   '),'Untitled Note');
assert.equal(cleanBaseName('CON'),'Note CON');
assert.ok(jsonString(cleanBaseName('x'.repeat(500))).length<=120);

const makeBlob=(parts:BlobPart[],type:string)=>new Blob(parts,{type});
const environment=Object.freeze({makeBlob,now:()=>new Date('2026-09-01T12:00:00Z'),textEncoder:()=>new TextEncoder()});
// Decode the actual ZIP bytes independently of its writer, including payload
// lengths, CRC and central-directory identities/offsets.
function crc32(bytes:Uint8Array){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
async function zipEntries(blob:Blob){
  const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer),dec=new TextDecoder(),out:{name:string;method:number;size:number;payload:Uint8Array;crc:number;offset:number}[]=[];
  let offset=0;
  while(offset+4<=bytes.length&&view.getUint32(offset,true)===0x04034b50){
    const method=view.getUint16(offset+8,true),crc=view.getUint32(offset+14,true),size=view.getUint32(offset+18,true),nameLength=view.getUint16(offset+26,true),extraLength=view.getUint16(offset+28,true),name=dec.decode(bytes.slice(offset+30,offset+30+nameLength)),start=offset+30+nameLength+extraLength,payload=bytes.slice(start,start+size);
    assert.equal(method,0);assert.equal(payload.length,size);assert.equal(crc32(payload),crc);out.push({name,method,size,payload,crc,offset});offset=start+size;
  }
  for(const entry of out){assert.equal(view.getUint32(offset,true),0x02014b50,'ZIP must contain a central directory');assert.equal(view.getUint32(offset+16,true),entry.crc);assert.equal(view.getUint32(offset+24,true),entry.size);assert.equal(view.getUint32(offset+42,true),entry.offset);const nameLength=view.getUint16(offset+28,true);assert.equal(dec.decode(bytes.slice(offset+46,offset+46+nameLength)),entry.name);offset+=46+nameLength+view.getUint16(offset+30,true)+view.getUint16(offset+32,true);}
  assert.equal(view.getUint32(offset,true),0x06054b50);assert.equal(view.getUint16(offset+10,true),out.length);assert.equal(offset+22,bytes.length);
  return out;
}
const directZip=await createStoreZip([{name:'notes/α.md',blob:makeBlob(['hello'],'text/markdown')},{name:'assets/a.png',blob:makeBlob([new Uint8Array([1,2,3])],'image/png')}],environment);
assert.equal(directZip.type,'application/zip');const direct=await zipEntries(directZip);assert.deepEqual(direct.map(x=>[x.name,x.method]),[['notes/α.md',0],['assets/a.png',0]]);assert.equal(new TextDecoder().decode(required(direct[0]).payload),'hello');assert.deepEqual([...required(direct[1]).payload],[1,2,3]);
await assert.rejects(()=>createStoreZip([{name:'../escape.md',blob:makeBlob(['x'],'text/plain')}],environment),/path is invalid/);

const assetId='img-12345678901234567890';
const richImage=`WG1:${JSON.stringify({version:1,doc:{type:'Doc',content:[{type:'SDImage',param:{assetId,alt:'diagram',widthPct:100}}]}})}`;
function collectAssets(value:string){const parsed:unknown=value.startsWith('WG1:')?JSON.parse(value.slice(4)):null,out:string[]=[];const visit=(node:unknown)=>{const row=jsonObject(node);if(row['type']==='SDImage'){const id=jsonObject(row['param'])['assetId'];if(typeof id==='string'&&id)out.push(id);}for(const child of jsonArray(row['content']??[]))visit(child);};if(parsed)visit(jsonObject(parsed)['doc']);return out;}
function markdown(value:string,options:{assetPath?:(id:string)=>string}={}){if(value===richImage){const path=options.assetPath?.(assetId)||'';return path?`![diagram](${path})\n`:'[Image unavailable: diagram]\n';}return value.replace(/\r\n?/g,'\n');}
const downloads:{blob:Blob;filename:string}[]=[],png=makeBlob([new Uint8Array([137,80,78,71])],'image/png');
type Note={key:string;label:string;text:string};
let payload:Record<string,Note>={plain:{key:'plain',label:'../Ethics:*?',text:'hello'}};
type Asset=Blob|{type:string;size:number;arrayBuffer():Promise<ArrayBuffer>;stream():ReturnType<Blob['stream']>};
const create=(assetGet:(id:string)=>Promise<Asset|null>=async id=>id===assetId?png:null)=>{
  const exporter=method(module,'createExporter')(Object.freeze({ports:Object.freeze({
    assets:Object.freeze({get:assetGet}),
    processing:Object.freeze({...createProcessingEngine((_doc,text='',options)=>markdown(text,options)),scope:<T,>(fn:()=>T)=>fn(),job:<T,>(fn:()=>T)=>fn(),cancel:()=>{},check:()=>{}}),
    notes:Object.freeze({get:(key:string)=>payload[key]||null}),
    output:Object.freeze({chooseSave:async()=>null,save:async({blob,filename}:{blob:Blob;filename:string})=>{downloads.push({blob,filename});return {status:'downloaded',filename};}}),
    scheduling:Object.freeze({yieldTask:async()=>{},budget:()=>()=>false}),
    richText:Object.freeze({assetIds:collectAssets,exportDocument:(value:string)=>({doc:null,text:value})})
  })}));
  return {exportKeys:async(keys:string[])=>jsonObject(await method(exporter,'exportKeys')(keys))};
};
const latest=()=>required(downloads.at(-1));
let result=await create().exportKeys(['plain']);assert.equal(result['kind'],'markdown');assert.equal(latest().filename,'Ethics.md');assert.equal(await latest().blob.text(),'hello');
payload={a:{key:'a',label:'Topic',text:richImage}};result=await create().exportKeys(['a']);assert.equal(result['kind'],'zip');assert.equal(result['assets'],1);assert.equal(result['filename'],'Topic.zip');assert.deepEqual((await zipEntries(latest().blob)).map(x=>x.name),['Topic.md',`assets/${assetId}.png`]);
payload={a:{key:'a',label:'Same',text:richImage},b:{key:'b',label:'Same',text:richImage}};result=await create().exportKeys(['a','b']);assert.equal(result['kind'],'zip');assert.equal(result['assets'],1,'Shared assets must be deduplicated.');
const shared=await zipEntries(latest().blob);assert.deepEqual(shared.map(x=>x.name),['notes/Same.md','notes/Same (2).md',`assets/${assetId}.png`]);for(const entry of shared.slice(0,2))assert.equal(new TextDecoder().decode(entry.payload),`![diagram](../assets/${assetId}.png)\n`);assert.deepEqual([...required(shared[2]).payload],[137,80,78,71]);
payload={a:{key:'a',label:'Missing',text:richImage}};result=await create(async()=>null).exportKeys(['a']);assert.equal(result['kind'],'zip');assert.equal(result['missing'],1);assert.match(await latest().blob.text(),/Image unavailable/);
const tooLargeAsset={type:'image/png',size:Number(maxExportBytes)+1,arrayBuffer:async()=>new ArrayBuffer(0),stream(){return new Blob([]).stream();}};
const beforeDownloads=downloads.length;payload={a:{key:'a',label:'Large',text:richImage}};result=await create(async()=>tooLargeAsset).exportKeys(['a']);assert.equal(result['status'],'too-large');assert.equal(result['maxBytes'],maxExportBytes);assert.equal(downloads.length,beforeDownloads,'Oversized export must stop before download generation.');
console.log(JSON.stringify({status:'PASS',suite:'note-export',engine:'wordgard',zipStore:true,selectionExports:true,sharedAssetDedup:true,filenameHygiene:true,resourceGateMiB:Number(maxExportBytes)/(1024*1024)},null,2));
