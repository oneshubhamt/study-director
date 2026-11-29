// Classic-script VM boundary: no untyped result escapes this helper.
export function method(owner:unknown,name:string):(...args:unknown[])=>unknown{
  if((typeof owner!=='object'&&typeof owner!=='function')||owner===null)throw new TypeError('Missing capability owner: '+name);
  const fn:unknown=Reflect.get(owner,name);
  if(typeof fn!=='function')throw new TypeError('Missing capability: '+name);
  return (...args:unknown[]):unknown=>Reflect.apply(fn,owner,args);
}
export function registeredExports(scope:object,name:string,input?:unknown):unknown{
  const registry:unknown=Reflect.get(scope,Symbol.for('studyDirector.internalModules.v1'));
  return method(registry,'require')(name,1,input);
}
// A typed view of a registered module. The registry hands back each module's
// frozen export; its declared format and contract version are checked here, so
// a wrong name or version fails when the test loads it, not at first use. The
// expected identity is typed from the module's own contract.
type ModuleIdentity=Readonly<{format:string;contractVersion:number}>;
export function registeredModule<T extends ModuleIdentity>(scope:object,name:string,expected:Pick<T,'format'|'contractVersion'>,input?:unknown):T{
  const value=registeredExports(scope,name,input);
  if(typeof value!=='object'||value===null)throw new TypeError(`Registered module ${name} is missing`);
  const format:unknown=Reflect.get(value,'format'),version:unknown=Reflect.get(value,'contractVersion');
  if(format!==expected.format||version!==expected.contractVersion)throw new TypeError(`Registered module ${name} is ${String(format)} v${String(version)}, expected ${expected.format} v${expected.contractVersion}`);
  return value as T;
}
