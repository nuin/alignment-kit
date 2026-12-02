import { createHash } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { buildModel } from './model';
import { PafLineParser } from './paf';
import type { PafRecord } from './types';
import { writeSyn } from './syn';
export const MAX_RECORDS = 50_000_000, TOOL = 'msa-canvas synteny prep';
export const prepUsage = `Usage: msa-canvas synteny prep <in.paf[.gz]> -o <out.syn> [options]

Reads minimap2 or wfmash PAF and writes a .syn file the synteny viewer opens by range request.

  -o, --output <path>     output file (required)
      --target-fai <f>    target .fai: contig order and lengths
      --query-fai <f>     query .fai
      --keep-cigar        keep cg and cs strings for opening a block
      --name-target <t>   genome name for target contigs without PanSN names
      --name-query <q>    genome name for query contigs without PanSN names
`;
const options = { output: { type: 'string', short: 'o' }, 'target-fai': { type: 'string' }, 'query-fai': { type: 'string' }, 'keep-cigar': { type: 'boolean' }, 'name-target': { type: 'string' }, 'name-query': { type: 'string' }, help: { type: 'boolean', short: 'h' } } as const;
/** Runs `msa-canvas synteny prep`; `argv` excludes the two command words. Returns the text to print. */
export async function prep(argv: string[], limit = MAX_RECORDS): Promise<string> {
  const { values, positionals } = parseArgs({ args: argv, options, allowPositionals: true });
  if (values.help) return prepUsage;
  if (positionals.length !== 1) throw new Error(`Expected one PAF file, got ${positionals.length}.\n\n${prepUsage}`);
  if (!values.output) throw new Error(`Missing -o <out.syn>.\n\n${prepUsage}`);
  const file = positionals[0], raw = await readFile(file).catch(e => { throw new Error(`Cannot read ${file}: ${e.message}`); });
  const bytes = raw[0] === 31 && raw[1] === 139 ? gunzipSync(raw) : raw, name = basename(file), dflt = name.replace(/\.gz$/i, '').replace(/\.paf$/i, '');
  const p = new PafLineParser({ keepCigar: !!values['keep-cigar'] }), dc = new TextDecoder(), recs: PafRecord[] = [], STEP = 1 << 22;
  const add = (rs: PafRecord[]) => { for (const r of rs) recs.push(r); if (recs.length > limit) throw new Error(`${recs.length} records exceed the prep limit of ${limit}; split the PAF by contig first`); };
  for (let i = 0; i < bytes.length; i += STEP) add(p.push(dc.decode(bytes.subarray(i, i + STEP), { stream: true })));
  add(p.push(dc.decode()));
  add(p.end());
  const fai = async (f?: string) => f ? readFile(f, 'utf8').catch(e => { throw new Error(`Cannot read ${f}: ${e.message}`); }) : undefined;
  const m = buildModel(recs, { targetName: values['name-target'] ?? dflt, queryName: values['name-query'] ?? dflt, targetFai: await fai(values['target-fai']), queryFai: await fai(values['query-fai']) });
  const out = await writeSyn(m, { inputName: name, inputSha256: createHash('sha256').update(raw).digest('hex'), tool: TOOL, keepCigar: values['keep-cigar'] ? recs : undefined }), tmp = `${values.output}.tmp-${process.pid}`;
  try { await writeFile(tmp, out); await rename(tmp, values.output); } catch (e) { await rm(tmp, { force: true }); throw e; }
  return `${[...p.warnings, ...m.warnings].map(w => `warning: ${w}\n`).join('')}wrote ${values.output}: ${recs.length} records, ${out.length} bytes\n`;
}
