const plain=(x:unknown):x is Record<string,unknown>=>{if(typeof x!=='object'||x===null)return false;const p=Object.getPrototypeOf(x);return p===Object.prototype||p===null;};
/** Equal values in plain objects and arrays at any depth. Functions, typed arrays and class instances compare by identity. */
export function sameOptions(a:unknown,b:unknown):boolean {
  if(Object.is(a,b))return true;
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>sameOptions(x,b[i]));
  if(!plain(a)||!plain(b))return false;
  const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>k in b&&sameOptions(a[k],b[k]));
}
// Node has no HTMLElement; the empty base keeps the import SSR-safe and is never constructed.
export const ElementBase=(typeof HTMLElement==='undefined'?class{}:HTMLElement) as typeof HTMLElement;
