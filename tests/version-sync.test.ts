import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
const json=(name:string)=>JSON.parse(readFileSync(new URL(`../${name}`,import.meta.url),'utf8'));
it('keeps package.json, package-lock.json, deno.json and both packages/* manifests on one version',()=>{
  const pkg=json('package.json'),lock=json('package-lock.json'),deno=json('deno.json');
  expect(pkg.version).toMatch(/^\d+\.\d+\.\d+(-[\w.]+)?$/);
  expect({lock:lock.version,lockRoot:lock.packages[''].version,deno:deno.version}).toEqual({lock:pkg.version,lockRoot:pkg.version,deno:pkg.version});
  expect([lock.name,deno.name]).toEqual([pkg.name,pkg.name]);
  const split=['genome-canvas','synteny-canvas','genome-browser'].map(name=>json(`packages/${name}/package.json`));
  expect(split.map(p=>p.name)).toEqual(['@nuin/genome-canvas','@nuin/synteny-canvas','@nuin/genome-browser']);
  expect(split.map(p=>p.version)).toEqual([pkg.version,pkg.version,pkg.version]);
  expect(split[1].peerDependencies['@nuin/msa-canvas']).toBe('>=0.7.0 <1');
});
