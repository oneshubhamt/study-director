import {privateModules} from '../../build/module-manifest.mts';
import {readScript} from '../../build/source-script.mts';
export function coreScriptPath(id:string){const entry=privateModules.find(row=>row.id===id);if(!entry)throw new Error(`Unknown core module: ${id}`);return `source/${entry.source}`;}
// A test process never edits source files, so each module is erased once per
// process even when a fixture loads it again for every scenario.
const erased=new Map<string,string>();
export function readCoreScript(id:string){const path=coreScriptPath(id);const cached=erased.get(path);if(cached!==undefined)return cached;const source=readScript(path);erased.set(path,source);return source;}
