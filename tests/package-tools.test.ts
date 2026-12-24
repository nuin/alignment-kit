import {it,expect} from 'vitest';
import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {addJsExtensions,inlineFontUrls,sizeRows,sizeTable,overBudget,capBreaches} from '../scripts/package-tools.mjs';
const files=new Set(['viewer.d.ts','types.d.ts','integration.d.ts','viewer/core.d.ts','nested/index.d.ts']),has=(path:string)=>files.has(path);
it('adds .js to relative declaration specifiers and leaves packages and finished specifiers alone',()=>{
  const text=`export { createViewer } from './viewer';\nexport type * from "./types";\nimport type { Component } from 'svelte';\nimport data from './palettes.json';\nexport { a } from './viewer.js';\ntype T=import('./types').Alignment;\nimport './viewer';`;
  expect(addJsExtensions(text,'index.d.ts',has)).toBe(`export { createViewer } from './viewer.js';\nexport type * from "./types.js";\nimport type { Component } from 'svelte';\nimport data from './palettes.json';\nexport { a } from './viewer.js';\ntype T=import('./types.js').Alignment;\nimport './viewer.js';`);
});
it('resolves specifiers from the directory of the declaration file',()=>{
  expect(addJsExtensions(`import type { IntegrationProps } from '../integration';import type { Core } from './core';`,'viewer/data.d.ts',has)).toBe(`import type { IntegrationProps } from '../integration.js';import type { Core } from './core.js';`);
  expect(addJsExtensions(`export * from './viewer';`,'index.d.ts',(path:string)=>path==='viewer.d.ts'||path==='viewer/index.d.ts')).toBe(`export * from './viewer.js';`);
  expect(addJsExtensions(`export * from './nested';`,'index.d.ts',has)).toBe(`export * from './nested/index.js';`);
});
it('fails the build on a specifier with no declaration file',()=>{
  expect(()=>addJsExtensions(`export * from './missing';`,'index.d.ts',has)).toThrow("index.d.ts: no declaration file for './missing'.");
});
it('turns relative woff2 urls into data URLs and keeps other urls',()=>{
  const css=`@font-face{src:url('./fonts/A.woff2') format('woff2')}@font-face{src:url("./fonts/B.woff2")}.x{background:url(./icon.svg)}`,read=(path:string)=>Buffer.from(path==='./fonts/A.woff2'?'aa':'bb');
  expect(inlineFontUrls(css,read)).toBe(`@font-face{src:url(data:font/woff2;base64,YWE=) format('woff2')}@font-face{src:url(data:font/woff2;base64,YmI=)}.x{background:url(./icon.svg)}`);
});
it('sums an entry with its static chunks, skips dynamic imports, and flags entries over budget',()=>{
  const dist:Record<string,string>={
    'index.js':'import{a}from"./chunk-A.js";import"./chunk-B.js";const lazy=()=>import("./lazy.js");',
    'chunk-A.js':'import {b} from "./chunk-B.js";export const a=1;','chunk-B.js':'export const b=2;','lazy.js':'export default 3;','style.css':'.a{color:red}'
  },read=(path:string)=>Buffer.from(dist[path]);
  const rows=sizeRows({'index.js':10,'style.css':1000},read),gzip=(name:string)=>gzipSync(read(name),{level:9}).length;
  expect(rows[0]).toEqual({entry:'index.js',files:3,raw:dist['index.js'].length+dist['chunk-A.js'].length+dist['chunk-B.js'].length,gzip:gzip('index.js')+gzip('chunk-A.js')+gzip('chunk-B.js'),limit:10});
  expect(rows[1]).toMatchObject({entry:'style.css',files:1,raw:13});
  expect(overBudget(rows).map((row:{entry:string})=>row.entry)).toEqual(['index.js']);
  const table=sizeTable(rows).split('\n');expect(table).toHaveLength(3);expect(table[1]).toMatch(/^index\.js .* OVER$/);expect(table[2]).not.toContain('OVER');
});
it('capBreaches names a row above its cap and a missing row',()=>{
  expect(capBreaches({'index.js':95233,'vue.js':95232},{'index.js':95232,'vue.js':95232,'element.js':95232}))
    .toEqual([{entry:'index.js',row:95233,cap:95232},{entry:'element.js',row:undefined,cap:95232}]);
});
it('every genome-browser budget row is at or under the maintainer cap',()=>{
  const caps=JSON.parse(readFileSync('packages/genome-browser/size-caps.json','utf8'));
  expect(caps).toEqual({'index.js':95232,'react.js':95232,'svelte.js':95232,'vue.js':95232,'element.js':95232,'browser-worker.js':41984,'style.css':14336,'genome-browser.global.js':204800});
  expect(capBreaches(JSON.parse(readFileSync('packages/genome-browser/size-budget.json','utf8')),caps)).toEqual([]);
});
const GLOB:Record<string,string>={
  'index.js':'import"./chunk-A.js";','chunk-A.js':'export const a=1;',
  'panel-X1.js':'import{a}from"./chunk-A.js";import"./chunk-S.js";','other-Y2.js':'import"./chunk-S.js";','chunk-S.js':'export const s=2;',
  'twin-1.js':'export const t=1;','twin-2.js':'export const t=2;'
},globRead=(p:string)=>Buffer.from(GLOB[p]),globList=()=>Object.keys(GLOB);
it('a glob row counts the matched file and the closure files no plain row holds',()=>{
  const rows=sizeRows({'index.js':10,'panel-*.js':10,'other-*.js':10},globRead,globList),g=(n:string)=>gzipSync(globRead(n),{level:9}).length;
  expect(rows[1]).toEqual({entry:'panel-*.js',files:2,raw:GLOB['panel-X1.js'].length+GLOB['chunk-S.js'].length,gzip:g('panel-X1.js')+g('chunk-S.js'),limit:10});
  expect(rows[2].files).toBe(2);   // chunk-S counts in both glob rows; chunk-A, held by index.js, in neither
});
it('a glob key that matches 0 or 2 files, or holds 2 stars, fails naming the key',()=>{
  expect(()=>sizeRows({'gone-*.js':1},globRead,globList)).toThrow('size-budget key "gone-*.js" matches 0 files, not 1');
  expect(()=>sizeRows({'twin-*.js':1},globRead,globList)).toThrow('size-budget key "twin-*.js" matches 2 files, not 1');
  expect(()=>sizeRows({'a-*-*.js':1},globRead,globList)).toThrow('size-budget key "a-*-*.js" has more than one *');
});
