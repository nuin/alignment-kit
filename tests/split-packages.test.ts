import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';
import { staticClosure } from '../scripts/package-tools.mjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
const dir = mkdtempSync(join(tmpdir(), 'split-packages-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const newest = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((a, e) => Math.max(a, e.isDirectory() ? newest(join(d, e.name)) : statSync(join(d, e.name)).mtimeMs), 0);
beforeAll(() => {
  const stale = (file: string) => !existsSync(file) || statSync(file).mtimeMs < newest('src');
  if (stale('dist/genome.d.ts')) execFileSync('node', ['scripts/build.mjs'], { stdio: 'ignore' });
  if (stale('packages/synteny-canvas/dist/synteny-prep.js') || stale('packages/genome-canvas/dist/index.js')) execFileSync('node', ['scripts/build-packages.mjs'], { stdio: 'ignore' });
}, 180000);
const paf = Array.from({ length: 40 }, (_, i) => ['q1', 1e6, i * 100, i * 100 + 80, i % 3 ? '+' : '-', 'chr1', 1e6, i * 100, i * 100 + 80, 70, 80, 60, `cg:Z:${40}=1X${39}=`].join('\t')).join('\n') + '\n';
const node = (script: string, ...args: string[]) => spawnSync('node', [script, ...args], { encoding: 'utf8' });
describe('synteny-canvas prep', () => {
  const bin = 'packages/synteny-canvas/bin/synteny-canvas.mjs';
  it('writes the same .syn bytes on two runs for plain, gzip and keep-cigar input', () => {
    writeFileSync(join(dir, 'a.paf'), paf); writeFileSync(join(dir, 'b.paf.gz'), gzipSync(paf));
    for (const input of ['a.paf', 'b.paf.gz']) for (const flags of [[], ['--keep-cigar'], ['--name-target', 'T', '--name-query', 'Q']]) {
      const n = flags.length, a = join(dir, `n-${input}-${n}.syn`), b = join(dir, `o-${input}-${n}.syn`);
      const first = node(bin, 'prep', join(dir, input), '-o', a, ...flags), second = node(bin, 'prep', join(dir, input), '-o', b, ...flags);
      expect([first.status, second.status]).toEqual([0, 0]);
      expect(first.stderr).toBe(''); expect(readFileSync(a).equals(readFileSync(b)), `${input} ${flags}`).toBe(true);
      expect(first.stdout).toMatch(/^wrote .*\.syn: 40 records, \d+ bytes\n$/);
    }
  });
  it('names itself in help and errors, and rejects unknown commands', () => {
    const help = node(bin, '--help');
    expect(help.status).toBe(0); expect(help.stdout).toContain('synteny-canvas prep <in.paf[.gz]> -o <out.syn>'); expect(help.stdout).not.toContain('msa-canvas');
    expect(node(bin, 'prep', '--help').stdout).not.toContain('msa-canvas');
    const missing = node(bin, 'prep', join(dir, 'a.paf'));
    expect(missing.status).toBe(1); expect(missing.stderr).toContain('synteny-canvas: Missing -o <out.syn>.'); expect(missing.stderr).not.toContain('msa-canvas');
    const unknown = node(bin, 'view');
    expect(unknown.status).toBe(1); expect(unknown.stderr).toContain('unknown command "view"');
  });
});
describe('removed entries', () => {
  it('leaves the new packages without a deprecation notice in their declarations', () => {
    for (const pkg of ['genome-canvas', 'synteny-canvas']) {
      const files = readdirSync(`packages/${pkg}/dist`, { recursive: true }).map(String).filter(f => f.endsWith('.d.ts'));
      expect(files.length).toBeGreaterThan(10);
      for (const f of files) expect(readFileSync(`packages/${pkg}/dist/${f}`, 'utf8'), f).not.toContain('@deprecated');
    }
  });
});
describe('genome-browser ESM files', () => {
  it('ship without comments or indentation, keep their export names and keep "use client" on react.js', () => {
    const d = 'packages/genome-browser/dist', js = readdirSync(d).filter(f => f.endsWith('.js') && f !== 'cli.js' && f !== 'genome-browser.global.js');
    expect(js).toEqual(expect.arrayContaining(['index.js', 'react.js', 'svelte.js', 'vue.js', 'element.js', 'formats.js', 'jbrowse.js', 'browser-worker.js']));
    for (const f of js) {
      const t = readFileSync(join(d, f), 'utf8');
      expect(t, f).not.toContain('/**'); expect(t, f).not.toMatch(/^ {2,}\S/m);
    }
    expect(readFileSync(join(d, 'index.js'), 'utf8')).toMatch(/export\{[^}]*\bas GenomeBrowser\b/);
    expect(readFileSync(join(d, 'react.js'), 'utf8')).toMatch(/^"use client";/);
  });
});
describe('genome-browser worker bundle', () => {
  it('is one file without the config checkers or their messages', () => {
    const f = 'packages/genome-browser/dist/browser-worker.js';
    if (!existsSync(f)) execFileSync('node', ['scripts/build-packages.mjs'], { stdio: 'ignore' });
    const t = readFileSync(f, 'utf8');
    expect(t).not.toContain('is not a track');
    expect(t).not.toContain('like this');
    expect(t).not.toMatch(/^import[ {]/m);
  }, 180000);
});
describe('genome-browser base modification parser',()=>{
  it('stays out of the static closure of the 5 entries and sits in the host chunk and the worker',()=>{
    const d='packages/genome-browser/dist';if(!existsSync(d+'/index.js')||statSync(d+'/index.js').mtimeMs<newest('src'))execFileSync('node',['scripts/build-packages.mjs'],{stdio:'ignore'});
    const rd=(f:string)=>readFileSync(join(d,f));
    const MODS=['MM does not follow the SAMtags form','noML:0'];   // src/browser/data/mods.ts:37 (readCalls), :79 (parseMods)
    for(const e of ['index.js','react.js','svelte.js','vue.js','element.js'])for(const f of staticClosure(e,rd))for(const l of MODS)expect(rd(f).toString().includes(l),f).toBe(false);
    const host=readdirSync(d).filter(f=>/^host-.*\.js$/.test(f));expect(host).toHaveLength(1);
    for(const f of [host[0],'browser-worker.js'])for(const l of MODS)expect(rd(f).toString(),f).toContain(l);
  },180000);
});
describe('genome-browser lazy panels',()=>{
  const d='packages/genome-browser/dist',ENTRIES5=['index.js','react.js','svelte.js','vue.js','element.js'],rd=(f:string)=>readFileSync(join(d,f));
  const built=()=>{if(!existsSync(d+'/index.js')||statSync(d+'/index.js').mtimeMs<newest('src'))execFileSync('node',['scripts/build-packages.mjs'],{stdio:'ignore'});};
  it('keeps the name index reader out of the static closure of the 5 entries and in the host chunk and the worker',()=>{
    built();
    const IDX=['its .idx file is larger than 16 MiB','this reader opens version'];   // src/browser/names-index.ts:65 (NameIndex), :33 (parseIdx)
    for(const e of ENTRIES5)for(const f of staticClosure(e,rd))for(const l of IDX)expect(rd(f).toString().includes(l),f).toBe(false);
    const host=readdirSync(d).filter(f=>/^host-.*\.js$/.test(f));expect(host).toHaveLength(1);
    for(const f of [host[0],'browser-worker.js'])for(const l of IDX)expect(rd(f).toString(),f).toContain(l);
  },180000);
  it('keeps the selector with its folders, the track menu, the dialogs and the detail panel out of the 5 entries, each in one chunk of its own',()=>{
    built();
    for(const [pre,lit] of [['commands','Find sequence'],['selector','Filter tracks'],['menu','Retry failed sources'],['dialogs','Close shortcuts'],['detail','Copy location']]){
      const f=readdirSync(d).filter(x=>new RegExp(`^${pre}-.*\\.js$`).test(x));expect(f,pre).toHaveLength(1);expect(rd(f[0]).toString()).toContain(lit);
      for(const e of ENTRIES5)for(const g of staticClosure(e,rd))expect(rd(g).toString(),g).not.toContain(lit);
    }
    expect(rd(readdirSync(d).find(x=>/^selector-/.test(x))!).toString()).toContain('tracks match');   // folders.ts stays in the selector chunk (R6)
  },180000);
  it('keeps the tabix reader out of the static closure of the 5 entries and in the closure of the host chunk and the worker',()=>{
    built();const T='The index carries';
    for(const e of ENTRIES5)for(const f of staticClosure(e,rd))expect(rd(f).toString().includes(T),f).toBe(false);
    const host=readdirSync(d).filter(f=>/^host-.*\.js$/.test(f));expect(host).toHaveLength(1);
    expect(staticClosure(host[0],rd).some(f=>rd(f).toString().includes(T))).toBe(true);expect(rd('browser-worker.js').toString()).toContain(T);
  },180000);
});
describe('genome-browser names under full minify',()=>{
  const d='packages/genome-browser/dist',ENTRIES5=['index.js','react.js','svelte.js','vue.js','element.js'],rd=(f:string)=>readFileSync(join(d,f));
  const built=()=>{if(!existsSync(d+'/index.js')||statSync(d+'/index.js').mtimeMs<newest('src'))execFileSync('node',['scripts/build-packages.mjs'],{stdio:'ignore'});};
  const P=`import {resolve} from 'node:path';const d='${d}',[i,f,v,r]=await Promise.all(['index.js','formats.js','vue.js','react.js'].map(x=>import(resolve(d,x))));const e=new i.BrowserTrackError('http','m','f');console.log(JSON.stringify({keys:Object.keys(i).sort(),same:f.BrowserTrackError===i.BrowserTrackError,err:[e.name,e.code,e.fix,e instanceof f.BrowserTrackError,e instanceof Error],proto:Object.getOwnPropertyNames(i.GenomeBrowser.prototype),vue:v.GenomeBrowser.name,react:typeof r.GenomeBrowser,reactName:r.GenomeBrowser.displayName}));`;
  it('keeps the names a consumer reads: exports, the error name and class, public methods, the Vue name, the React displayName and the element tag',()=>{   // Review Focus 1
    built();const out=node('--input-type=module','-e',P);expect(out.status,out.stderr).toBe(0);const o=JSON.parse(out.stdout);
    expect(o.keys).toEqual(['BrowserTrackError','GenomeBrowser','createBrowser']);expect(o.same).toBe(true);expect(o.err).toEqual(['BrowserTrackError','http','f',true,true]);
    for(const m of ['setLocus','getLocus','setLoci','getLoci','getState','setState','exportSvg','exportPng','exportSession','addTrack','removeTrack','genotypeView','getHighlights','setHighlights','on','destroy'])expect(o.proto,m).toContain(m);
    expect(o.vue).toBe('GenomeBrowser');expect(o.react).toBe('function');expect(o.reactName).toBe('GenomeBrowser');expect(rd('element.js').toString()).toContain('customElements.define("msa-browser",');
  },180000);
  it('keeps the genotype window reader of gt.ts out of the static closure of the 5 entries and in the host chunk and the worker',()=>{   // Review Focus 4
    built();const G=/rows:[\w$]+\.length,cells\b/;   // src/formats/gt.ts:51
    for(const e of ENTRIES5)for(const g of staticClosure(e,rd))expect(G.test(rd(g).toString()),g).toBe(false);
    const host=readdirSync(d).filter(x=>/^host-.*\.js$/.test(x));expect(host).toHaveLength(1);
    for(const g of [host[0],'browser-worker.js'])expect(rd(g).toString(),g).toMatch(G);
  },180000);
});
