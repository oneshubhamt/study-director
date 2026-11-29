export async function drainMicrotasks(turns=8){for(let i=0;i<turns;i++)await Promise.resolve();}
export function nextTurn(){return new Promise<void>(resolve=>{setImmediate(resolve);});}
// A promise a test settles by hand, to hold an operation at a chosen point.
export type Deferred<T>={readonly promise:Promise<T>;resolve(value:T):void;reject(reason:unknown):void};
export function deferred<T=void>():Deferred<T>{
  let resolve:(value:T)=>void=()=>{throw new Error('Uninitialized gate');};
  let reject:(reason:unknown)=>void=()=>{throw new Error('Uninitialized gate');};
  const promise=new Promise<T>((done,fail)=>{resolve=done;reject=fail;});
  return {promise,resolve,reject};
}
