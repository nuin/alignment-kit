import {it,expect} from 'vitest';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,cpSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const tokens=JSON.parse(readFileSync('src/tokens.json','utf8')) as {light:Record<string,string>;dark:Record<string,string>;fallback:Record<string,string>};
const css={viewer:readFileSync('src/style.css','utf8'),browser:readFileSync('src/browser/style.css','utf8')};
const blocks=(text:string)=>[...text.matchAll(/\/\* tokens:start \*\/\n([^]*?)\/\* tokens:end \*\//g)].map(m=>Object.fromEntries([...m[1].matchAll(/(--ak-[a-z-]+):([^;]+);/g)].map(x=>[x[1],x[2]])));
it('both stylesheets carry src/tokens.json in their light, dark and auto rules',()=>{
  expect(Object.keys(tokens.light)).toHaveLength(22);expect(Object.keys(tokens.dark)).toHaveLength(14);
  for(const [name,text] of Object.entries(css)){
    const [light,dark,auto]=blocks(text);
    expect(light,name).toEqual(tokens.light);expect(dark,name).toEqual(tokens.dark);expect(auto,name).toEqual(tokens.dark);
  }
  expect(css.viewer).toMatch(/@media\(prefers-color-scheme:dark\)\{\.ak-viewer\[data-theme=auto\]\{\n\s*\/\* tokens:start/);
  expect(css.browser).toMatch(/@media \(prefers-color-scheme: dark\) \{\n\s*&\[data-theme=auto\] \{\n\s*\/\* tokens:start/);
});
it('sync-tokens run(true) returns the drifted file and writes nothing',async()=>{
  const {run}=await import('../scripts/sync-tokens.mjs'),cwd=process.cwd(),dir=mkdtempSync(join(tmpdir(),'tok-'));
  mkdirSync(join(dir,'src/browser'),{recursive:true});cpSync('src/tokens.json',join(dir,'src/tokens.json'));
  const drifted=css.viewer.replace('#243447','#000000');writeFileSync(join(dir,'src/style.css'),drifted);writeFileSync(join(dir,'src/browser/style.css'),css.browser);
  process.chdir(dir);
  try{
    expect(run(true)).toEqual(['src/style.css']);
    expect(readFileSync('src/style.css','utf8')).toBe(drifted);expect(readFileSync('src/browser/style.css','utf8')).toBe(css.browser);
    expect(run(false)).toEqual(['src/style.css']);expect(readFileSync('src/style.css','utf8')).toBe(css.viewer);expect(run(true)).toEqual([]);
  }finally{process.chdir(cwd);}
});
it('sync-tokens --check exits 0 and sync rewrites a changed value back',()=>{
  expect(spawnSync('node',['scripts/sync-tokens.mjs','--check']).status).toBe(0);
  expect(execFileSync('node',['--input-type=module','-e',`import {sync} from './scripts/sync-tokens.mjs';import {readFileSync,readdirSync,existsSync} from 'node:fs';const t=readFileSync('src/style.css','utf8');console.log(sync(t.replace('#243447','#000000'),JSON.parse(readFileSync('src/tokens.json','utf8')))===t)`]).toString().trim()).toBe('true');
});
it('--ak-font is never declared, so a value set on an ancestor reaches the viewer, and every read falls back to src/tokens.json',()=>{
  const font=tokens.fallback['--ak-font'];expect(font).toBe('"Alignment Sans","Source Sans 3",system-ui,sans-serif');
  for(const [name,text] of Object.entries(css)){
    expect(text,name).not.toMatch(/--ak-font\s*:/);
    const reads=[...text.matchAll(/var\(--ak-font(?:,([^)]*))?\)/g)];
    expect(reads.length,name).toBeGreaterThan(0);for(const r of reads)expect(r[1],name).toBe(font);
    for(const b of blocks(text))expect(b).not.toHaveProperty('--ak-font');
  }
});
it('sync-tokens rewrites a drifted or missing --ak-font fallback and rejects a file that never reads it',async()=>{
  const {sync}=await import('../scripts/sync-tokens.mjs'),font=tokens.fallback['--ak-font'];
  expect(sync(css.viewer.replace(`var(--ak-font,${font})`,'var(--ak-font,serif)'),tokens)).toBe(css.viewer);
  expect(sync(css.browser.replaceAll(`var(--ak-font,${font})`,'var(--ak-font)'),tokens)).toBe(css.browser);
  expect(()=>sync(css.viewer.replace(`var(--ak-font,${font})`,'serif'),tokens)).toThrow('no var(--ak-font)');
});
it('light --ak-warn is #8a5200 in both files',()=>{
  for(const text of Object.values(css))expect(blocks(text)[0]['--ak-warn']).toBe('#8a5200');
  expect(readFileSync('docs/reference/configuration.md','utf8')).toContain('| `--ak-warn` | `#8a5200` |');
});
it('--ak-control stays 32px in src/style.css and 28px in src/browser/style.css, outside the shared blocks',()=>{
  expect(css.viewer).toContain('--ak-control:32px;');expect(css.browser).toContain('--ak-control:28px;');
  expect(css.viewer).toContain('--ak-gutter:230px');expect(css.browser).toContain('--ak-gutter:152px');
  for(const text of Object.values(css))for(const b of blocks(text)){expect(b).not.toHaveProperty('--ak-control');expect(b).not.toHaveProperty('--ak-gutter');}
});
it('no package dist imports another package',()=>{
  for(const dir of readdirSync('packages')){
    const root=`packages/${dir}/dist`;if(!existsSync(root))continue;
    for(const f of readdirSync(root,{recursive:true}).map(String).filter(f=>/\.(?:js|ts|svelte)$/.test(f))){
      const text=readFileSync(`${root}/${f}`,'utf8');
      expect(text,`${root}/${f}`).not.toMatch(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)['"]@nuin\//);
    }
  }
});
