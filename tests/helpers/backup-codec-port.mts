import {method} from './registered-exports.mts';
import {jsonObject,jsonArray,jsonString} from './verification/read-verification.mts';
import assert from 'node:assert/strict';

// Classic-script test boundary: validate concrete serialized results instead
// of claiming the VM has a typed production interface.
function blob(value:unknown):Blob{assert.ok(value instanceof Blob,'expected portable Blob');return value;}
export function backupCodecPort(owner:unknown){
  const call=(name:string,...args:unknown[])=>method(owner,name)(...args);
  const inspectCurrent=async(file:Blob,options?:{filename?:string;validateOnly?:boolean})=>{
    const raw=jsonObject(await call('inspectCurrent',file,options));
    const importedAssets=Array.from(jsonArray(raw['importedAssets']),value=>{const item=jsonObject(value);return {assetId:jsonString(item['assetId']),blob:blob(item['blob'])};});
    const manifest=jsonObject(raw['manifest']);
    return {...raw,formatVersion:raw['formatVersion'],captureAuthority:raw['captureAuthority'],manifest:{...manifest,checkpoint:jsonObject(manifest['checkpoint']),deviceId:manifest['deviceId']},protectedCheckpointManifest:jsonObject(raw['protectedCheckpointManifest']),importedAssets,assetDescriptors:jsonArray(raw['assetDescriptors']).map(jsonObject),records:jsonArray(raw['records']),data:jsonObject(raw['data']),counts:jsonObject(raw['counts']),assetBytes:raw['assetBytes'],uncompressedBytes:raw['uncompressedBytes'],importedReflectionDrafts:raw['importedReflectionDrafts'],importedActiveSession:raw['importedActiveSession'],importedPersonalData:raw['importedPersonalData']};
  };
  return {
    checksumAlgorithm:()=>jsonString(call('checksumAlgorithm')),
    checksumBlob:async(file:Blob)=>jsonString(await call('checksumBlob',file)),
    countShape:(counts:unknown)=>jsonObject(call('countShape',counts)),
    createCheckpointMetadata:(installationId:string,at:string)=>call('createCheckpointMetadata',installationId,at),
    attachmentCoverage:(descriptors:unknown)=>{const row=jsonObject(call('attachmentCoverage',descriptors));return {fullyRecoverable:row['fullyRecoverable'],missingIds:jsonArray(row['missingIds'])};},
    missingAttachmentWarning:(descriptors:unknown)=>jsonString(call('missingAttachmentWarning',descriptors)),
    createManifest:(plan:unknown,options:unknown)=>{const row=jsonObject(call('createManifest',plan,options));return {...row,checkpoint:row['checkpoint']};},
    createProtectedManifest:(plan:unknown,checkpoint:unknown)=>call('createProtectedManifest',plan,checkpoint),
    splitItems:(items:readonly unknown[])=>Array.from(jsonArray(call('splitItems',items)),jsonArray),
    encodeChunk:async(seq:number,type:string,items:readonly unknown[],algorithm:string)=>{const row=jsonObject(await call('encodeChunk',seq,type,items,algorithm));return {line:jsonString(row['line']),checksum:jsonString(row['checksum'])};},
    encodeCompletion:async(seq:number,counts:unknown,hashes:readonly string[],algorithm:string,descriptors:readonly unknown[],authority?:string)=>jsonObject(await call('encodeCompletion',seq,counts,hashes,algorithm,descriptors,authority)),
    createV10Container:(metadata:Blob,options:{compression:string;assetBlobs:readonly Blob[]})=>blob(call('createV10Container',metadata,options)),
    inspectCurrent
  };
}
