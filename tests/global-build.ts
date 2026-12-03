import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
// Builds dist/ and packages/*/dist once before any test file runs. Several files need the build, and parallel builds into one dist/ fail on a fresh checkout.
const newest = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((a, e) => Math.max(a, e.isDirectory() ? newest(join(d, e.name)) : statSync(join(d, e.name)).mtimeMs), 0);
const stale = (f: string, src: number) => !existsSync(f) || statSync(f).mtimeMs < src;
export default function setup() {
  const src = newest('src');
  if (['dist/index.js', 'dist/template.html', 'dist/synteny-prep.js', 'dist/genome.d.ts'].some(f => stale(f, src))) execFileSync('node', ['scripts/build.mjs'], { stdio: 'inherit' });
  if (['packages/synteny-canvas/dist/synteny-prep.js', 'packages/genome-canvas/dist/index.js'].some(f => stale(f, src))) execFileSync('node', ['scripts/build-packages.mjs'], { stdio: 'inherit' });
}
