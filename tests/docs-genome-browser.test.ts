import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
describe('genome browser docs',()=>{
  const ref=read('docs/reference/genome-browser.md');
  it('says four packages',()=>{
    expect(read('README.md')).toContain('The four packages are released');
    expect(read('docs/RELEASE.md')).toMatch(/all four packages[\s\S]*`packages\/genome-browser`/);
  });
  it('keeps the copy rules and keyboard rows of the UI spec',()=>{
    for(const t of ["`'\\''`",'tab-separated line','select its text','Enter or Space on a track menu button','Left, Right in a segmented control','aria-live','aria-modal'])expect(ref).toContain(t);
  });
  it('has no blank line after the genome-canvas Changed heading',()=>{
    expect(read('CHANGELOG.md')).not.toMatch(/### Changed: `@nuin\/genome-canvas`[^\n]*\n\n\n/);
  });
  it('gives the genome browser index entry headroom',()=>{
    expect(JSON.parse(read('packages/genome-browser/size-budget.json'))['index.js']).toBeGreaterThanOrEqual(83456);
  });
  it('records the controller ruling on the normalized audit spans',()=>{
    const a=read('docs/source-similarity-audit.md');
    expect(a).toContain('Controller ruling: the target "no match above the thresholds" is met with explanation');
    expect(a).not.toContain('stays unmet');
    expect(a).not.toContain('does not meet the target');
  });
});
