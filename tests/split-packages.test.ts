import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepNotice } from '../bin/msa-canvas.mjs';
const dir = mkdtempSync(join(tmpdir(), 'split-packages-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const newest = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((a, e) => Math.max(a, e.isDirectory() ? newest(join(d, e.name)) : statSync(join(d, e.name)).mtimeMs), 0);
beforeAll(() => {
  const stale = (file: string) => !existsSync(file) || statSync(file).mtimeMs < newest('src');
  if (stale('dist/synteny-prep.js') || stale('dist/genome.d.ts')) execFileSync('node', ['scripts/build.mjs'], { stdio: 'ignore' });
  if (stale('packages/synteny-canvas/dist/synteny-prep.js') || stale('packages/genome-canvas/dist/index.js')) execFileSync('node', ['scripts/build-packages.mjs'], { stdio: 'ignore' });
}, 180000);
const paf = Array.from({ length: 40 }, (_, i) => ['q1', 1e6, i * 100, i * 100 + 80, i % 3 ? '+' : '-', 'chr1', 1e6, i * 100, i * 100 + 80, 70, 80, 60, `cg:Z:${40}=1X${39}=`].join('\t')).join('\n') + '\n';
const node = (script: string, ...args: string[]) => spawnSync('node', [script, ...args], { encoding: 'utf8' });
describe('msa-canvas synteny prep', () => {
  it('prints one deprecation line on stderr naming npx synteny-canvas prep, and still writes the file', () => {
    writeFileSync(join(dir, 'in.paf'), paf);
    const r = node('bin/msa-canvas.mjs', 'synteny', 'prep', join(dir, 'in.paf'), '-o', join(dir, 'old.syn'));
    expect(r.status).toBe(0);
    expect(r.stderr.trimEnd().split('\n')).toEqual([prepNotice]);
    expect(prepNotice).toContain('npx synteny-canvas prep');
    expect(r.stdout).toMatch(/^wrote .*old\.syn: 40 records, \d+ bytes\n$/);
    expect(existsSync(join(dir, 'old.syn'))).toBe(true);
  });
  it('prints the notice for --help too, and nothing for other commands', () => {
    expect(node('bin/msa-canvas.mjs', 'synteny', 'prep', '--help').stderr.trimEnd()).toBe(prepNotice);
    expect(node('bin/msa-canvas.mjs', '--version').stderr).toBe('');
    expect(node('bin/msa-canvas.mjs', '--help').stdout).toContain('npx synteny-canvas prep');
  });
});
describe('synteny-canvas prep', () => {
  const bin = 'packages/synteny-canvas/bin/synteny-canvas.mjs';
  it('writes the same .syn bytes as msa-canvas synteny prep for plain, gzip and keep-cigar input', () => {
    writeFileSync(join(dir, 'a.paf'), paf); writeFileSync(join(dir, 'b.paf.gz'), gzipSync(paf));
    for (const input of ['a.paf', 'b.paf.gz']) for (const flags of [[], ['--keep-cigar'], ['--name-target', 'T', '--name-query', 'Q']]) {
      const n = flags.length, a = join(dir, `n-${input}-${n}.syn`), b = join(dir, `o-${input}-${n}.syn`);
      const next = node(bin, 'prep', join(dir, input), '-o', a, ...flags), old = node('bin/msa-canvas.mjs', 'synteny', 'prep', join(dir, input), '-o', b, ...flags);
      expect([next.status, old.status]).toEqual([0, 0]);
      expect(next.stderr).toBe(''); expect(readFileSync(a).equals(readFileSync(b)), `${input} ${flags}`).toBe(true);
      expect(next.stdout.replace(a, 'OUT')).toBe(old.stdout.replace(b, 'OUT'));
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
