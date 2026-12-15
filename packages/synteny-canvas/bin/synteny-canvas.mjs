#!/usr/bin/env node
// synteny-canvas prep <in.paf[.gz]> -o <out.syn>: the prep command of this package; `msa-canvas synteny prep` moved here in 0.8.0.
import { prep, prepUsage } from '../dist/synteny-prep.js';
const name = text => text.replaceAll('msa-canvas synteny prep', 'synteny-canvas prep');
const usage = `Usage: synteny-canvas prep <in.paf[.gz]> -o <out.syn> [options]\n${prepUsage.split('\n').slice(1).join('\n')}`;
const [command, ...rest] = process.argv.slice(2);
process.stdout.on('error', error => { if (error.code !== 'EPIPE') throw error; });
if (command === 'prep') prep(rest).then(out => process.stdout.write(name(out)), error => { console.error(`synteny-canvas: ${name(error.message)}`); process.exitCode = 1; });
else if (command === undefined || command === '-h' || command === '--help') process.stdout.write(`${usage}\nsynteny-canvas prep reads PAF and writes a .syn file; no other command exists.\n`);
else { console.error(`synteny-canvas: unknown command "${command}". Usage: synteny-canvas prep <in.paf[.gz]> -o <out.syn>`); process.exitCode = 1; }
