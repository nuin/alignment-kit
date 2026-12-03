import type { ByteSource } from '../genome/source';
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface FaiEntry { len: number; offset: number; lineBases: number; lineWidth: number }
/**
 * Parses a samtools faidx index; the 6-column FASTQ form is rejected.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export function parseFai(text: string): Map<string, FaiEntry> {
  const m = new Map<string, FaiEntry>();
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim()) continue; const c = l.split('\t');
    if (c.length === 6) throw new Error('A FASTQ index (6 columns) cannot open a block. Use a FASTA .fai.');
    const [len, offset, lineBases, lineWidth] = c.slice(1, 5).map(Number);
    if (c.length !== 5 || !c[0] || ![len, offset, lineBases, lineWidth].every(Number.isSafeInteger) || len < 0 || offset < 0 || lineBases < 1 || lineWidth < lineBases) throw new Error(`Bad .fai line: ${l.slice(0, 80)}`);
    m.set(c[0], { len, offset, lineBases, lineWidth });
  }
  return m;
}
/**
 * Bases [start, end) of `contig` (0-based) read by byte range, line breaks removed.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export async function readSlice(src: ByteSource, fai: Map<string, FaiEntry>, contig: string, start: number, end: number): Promise<string> {
  const f = fai.get(contig); if (!f) throw new Error(`Contig "${contig}" is not in the .fai.`);
  if (!(start >= 0 && start <= end && end <= f.len)) throw new Error(`Slice ${start}-${end} is outside ${contig} (length ${f.len}).`);
  if (start === end) return '';
  const at = (p: number) => f.offset + Math.floor(p / f.lineBases) * f.lineWidth + (p % f.lineBases);
  const b = await src.read(at(start), at(end - 1) + 1); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  s = s.replace(/[\r\n]/g, ''); if (s.length !== end - start) throw new Error(`Read ${s.length} bases for ${contig}:${start}-${end}; the .fai does not match the FASTA.`);
  return s;
}
