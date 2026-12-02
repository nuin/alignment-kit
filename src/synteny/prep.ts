import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pipeline } from 'node:stream';
import { parseArgs } from 'node:util';
import { getHeapStatistics } from 'node:v8';
import { createGunzip } from 'node:zlib';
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
export const prepOptions = { output: { type: 'string', short: 'o' }, 'target-fai': { type: 'string' }, 'query-fai': { type: 'string' }, 'keep-cigar': { type: 'boolean' }, 'name-target': { type: 'string' }, 'name-query': { type: 'string' }, help: { type: 'boolean', short: 'h' } } as const;
/** Runs `msa-canvas synteny prep`; `argv` excludes the two command words. Returns the text to print. */
const heapShare = () => { const h = getHeapStatistics(); return h.used_heap_size / h.heap_size_limit; };
/** `limit` caps the records held; `heap` returns the used share of the V8 heap limit, and prep stops above 0.8 so a large file ends with a message in place of an out-of-memory crash. */
export async function prep(argv: string[], limit = MAX_RECORDS, heap = heapShare): Promise<string> {
  const { values, positionals } = parseArgs({ args: argv, options: prepOptions, allowPositionals: true });
  if (values.help) return prepUsage;
  if (positionals.length !== 1) throw new Error(`Expected one PAF file, got ${positionals.length}.\n\n${prepUsage}`);
  if (!values.output) throw new Error(`Missing -o <out.syn>.\n\n${prepUsage}`);
  const file = positionals[0], name = basename(file), dflt = name.replace(/\.gz$/i, '').replace(/\.paf$/i, ''), unread = (e: Error) => { throw new Error(`Cannot read ${file}: ${e.message}`); };
  const fh = await open(file).catch(unread), magic = new Uint8Array(2);
  const gz = await fh.read(magic, 0, 2, 0).then(r => r.bytesRead === 2 && magic[0] === 31 && magic[1] === 139, unread).finally(() => fh.close());
  const p = new PafLineParser({ keepCigar: !!values['keep-cigar'] }), dc = new TextDecoder(), recs: PafRecord[] = [], sha = createHash('sha256');
  const add = (rs: PafRecord[]) => {
    for (const r of rs) { recs.push(r); if (recs.length > limit) throw new Error(`at least ${recs.length} records exceed the prep limit of ${limit}; split the PAF by contig first`); }
    if (heap() > 0.8) throw new Error(`prep ran out of memory after at least ${recs.length} records; split the PAF by contig first`);
  };
  const hashed = async function* () { for await (const c of createReadStream(file, { highWaterMark: 1 << 20 })) { sha.update(c); yield c as Uint8Array; } };
  const src: AsyncIterable<Uint8Array> = gz ? pipeline(hashed(), createGunzip(), () => {}) : hashed();
  try { for await (const c of src) add(p.push(dc.decode(c, { stream: true }))); } catch (e) { if ((e as { syscall?: string }).syscall) unread(e as Error); throw e; }
  add(p.push(dc.decode()));
  add(p.end());
  const fai = async (f?: string) => f ? readFile(f, 'utf8').catch(e => { throw new Error(`Cannot read ${f}: ${e.message}`); }) : undefined;
  const m = buildModel(recs, { targetName: values['name-target'] ?? dflt, queryName: values['name-query'] ?? dflt, targetFai: await fai(values['target-fai']), queryFai: await fai(values['query-fai']) });
  const out = await writeSyn(m, { inputName: name, inputSha256: sha.digest('hex'), tool: TOOL, keepCigar: values['keep-cigar'] ? recs : undefined }), tmp = `${values.output}.tmp-${randomBytes(8).toString('hex')}`;
  try { await writeFile(tmp, out, { flag: 'wx' }); await rename(tmp, values.output); } catch (e) { await rm(tmp, { force: true }); throw e; }
  return `${[...p.warnings, ...m.warnings].map(w => `warning: ${w}\n`).join('')}wrote ${values.output}: ${recs.length} records, ${out.length} bytes\n`;
}
