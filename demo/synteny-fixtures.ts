export interface SyntheticPair { paf: string; targetFasta: string; queryFasta: string; targetFai: string; queryFai: string; targetBed: string; queryBed: string; records: number }
const rng = (seed: number) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const T = [['T1', 5e6], ['T2', 3e6], ['T3', 2e6]] as const, Q = [['Q1', 5e6], ['Q2', 3e6], ['Q3', 2e6]] as const;
/** Features of the synthetic pair, in 0-based target coordinates. */
export const EVENTS = { inversion: { contig: 'T1', start: 2e6, end: 2.4e6 }, translocation: { target: 'T2', start: 1e6, end: 1.3e6, query: 'Q3', qStart: 5e5 }, duplication: { contig: 'T1', start: 3.5e6, end: 3.55e6, copyAt: 3.55e6 }, gap: { contig: 'T1', start: 4.2e6, end: 4.22e6 }, flipped: 'Q3' } as const;
const SKIP: Record<string, [number, number][]> = { T1: [[3.55e6, 3.6e6], [4.2e6, 4.22e6]], T2: [[1e6, 1.3e6]], T3: [[1.2e6, 1.5e6]] };
const CUT: Record<string, number[]> = { T1: [2e6, 2.4e6, 3.5e6, 3.55e6, 3.6e6, 4.2e6, 4.22e6], T2: [1e6, 1.3e6], T3: [1.2e6, 1.5e6] };
interface Rec { t: number; q: number; ts: number; te: number; qs: number; qe: number; strand: '+' | '-'; mm: number; ops: [string, number][]; qlen: number; tlen: number; tn: string; qn: string }
const cigar = (o: [string, number][]) => o.map(([k, n]) => `${n}${k}`).join('');
function tile(r: () => number, tn: string, qn: string, t: number, q: number, ts: number, te: number, qs: number, strand: '+' | '-', tlen: number, qlen: number): Rec {
  const span = te - ts, p = 0.9 + 0.1 * r(), loss = (1 - p) * span, mm = Math.min(span - 1, Math.round(loss * 0.85)), ni = Math.min(Math.floor(span / 20), Math.round(loss * 0.15 / 3));
  const cuts = new Set<number>(); while (cuts.size < ni * 2 && cuts.size < span - 2) cuts.add(1 + Math.floor(r() * (span - 1)));
  const at = [...cuts].sort((a, b) => a - b), ops: [string, number][] = []; let last = 0, qe = qs;
  for (let i = 0; i + 1 < at.length; i += 2) { const len = 1 + Math.floor(r() * 4), a = at[i], b = Math.max(at[i + 1], a + len + 1); if (b >= span || a < last) continue; if (a > last) ops.push(['M', a - last]); ops.push(['I', len]); ops.push(['M', b - a - len]); ops.push(['D', len]); last = b; }
  if (span > last) ops.push(['M', span - last]);
  const m: [string, number][] = []; for (const o of ops) { const l = m[m.length - 1]; if (l && l[0] === o[0]) l[1] += o[1]; else m.push([...o]); }
  for (const [k, n] of m) if (k !== 'D') qe += n;
  return { t, q, ts, te, qs, qe, strand, mm, ops: m, tn, qn, tlen, qlen };
}
function build(seed: number): Rec[] {
  const r = rng(seed), out: Rec[] = [];
  for (let i = 0; i < 3; i++) {
    const [tn, tlen] = T[i], [qn, qlen] = Q[i], cut = CUT[tn], skip = SKIP[tn], rev = qn === 'Q3', inv = tn === 'T1' ? [2e6, 2.4e6] : null; let t = 0;
    const avg = tlen / (tn === 'T1' ? 1000 : tn === 'T2' ? 600 : 400);
    while (t < tlen) {
      const s = skip.find(([a, b]) => t >= a && t < b); if (s) { t = s[1]; continue; }
      if (r() < 0.06) { t += 200 + Math.floor(r() * 1000); continue; }
      let e = Math.min(tlen, t + Math.round(avg * (0.5 + r()))); for (const c of cut) if (c > t && c < e) e = c;
      if (e - t < 50) { t = e; continue; }
      const strand: '+' | '-' = rev || (inv && t >= inv[0] && t < inv[1]) ? '-' : '+', qs = rev ? qlen - e : t;
      const rec = tile(r, tn, qn, i, i, t, e, qs, strand, tlen, qlen);
      out.push(rec);
      if (tn === 'T1' && t >= EVENTS.duplication.start && e <= EVENTS.duplication.end) out.push(tile(r, tn, qn, i, i, t, e, t + EVENTS.duplication.end - EVENTS.duplication.start, '+', tlen, qlen));
      t = e;
    }
  }
  const x = EVENTS.translocation; for (let t: number = x.start; t < x.end;) { const e = Math.min(x.end, t + 3000 + Math.floor(r() * 3000)); out.push(tile(r, 'T2', 'Q3', 1, 2, t, e, x.qStart + (t - x.start), '+', 3e6, 2e6)); t = e; }
  return out;
}
const paf = (rs: Rec[]) => rs.map(x => { const bl = x.ops.reduce((a, [, n]) => a + n, 0), mt = x.ops.reduce((a, [k, n]) => a + (k === 'M' ? n : 0), 0) - x.mm, nm = x.mm + x.ops.reduce((a, [k, n]) => a + (k === 'M' ? 0 : n), 0); return [x.qn, x.qlen, x.qs, x.qe, x.strand, x.tn, x.tlen, x.ts, x.te, mt, bl, 60, 'tp:A:P', `NM:i:${nm}`, `cg:Z:${cigar(x.ops)}`].join('\t'); }).join('\n') + '\n';
const BASES = 'ACGT';
function fasta(names: readonly (readonly [string, number])[], seqs: Uint8Array[]): { text: string; fai: string } {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], fai: string[] = []; let off = 0;
  names.forEach(([n, len], i) => {
    const h = enc.encode(`>${n}\n`), body = new Uint8Array(len + Math.ceil(len / 60)); let p = 0;
    for (let k = 0; k < len; k++) { body[p++] = seqs[i][k]; if (k % 60 === 59 || k === len - 1) body[p++] = 10; }
    fai.push(`${n}\t${len}\t${off + h.length}\t60\t61`); parts.push(h, body); off += h.length + body.length;
  });
  const all = new Uint8Array(off); let q = 0; for (const b of parts) { all.set(b, q); q += b.length; }
  return { text: new TextDecoder().decode(all), fai: fai.join('\n') + '\n' };
}
const comp: Record<number, number> = { 65: 84, 67: 71, 71: 67, 84: 65 };
function sequences(seed: number, rs: Rec[]): { t: Uint8Array[]; q: Uint8Array[] } {
  const r = rng(seed + 1), rand = (n: number) => { const a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = BASES.charCodeAt(Math.floor(r() * 4)); return a; };
  const t = T.map(([, n]) => rand(n)), q = Q.map(([, n]) => rand(n));
  for (const x of rs) {
    const aq: number[] = []; let tp = x.ts; const mpos = new Set<number>(); let mcols = 0; for (const [k, n] of x.ops) if (k === 'M') mcols += n; while (mpos.size < x.mm) mpos.add(Math.floor(r() * mcols));
    let col = 0; for (const [k, n] of x.ops) {
      if (k === 'M') for (let i = 0; i < n; i++, col++, tp++) { let c = t[x.t][tp]; if (mpos.has(col)) c = BASES.charCodeAt((BASES.indexOf(String.fromCharCode(c)) + 1 + Math.floor(r() * 3)) % 4); aq.push(c); }
      else if (k === 'I') for (let i = 0; i < n; i++) aq.push(BASES.charCodeAt(Math.floor(r() * 4))); else tp += n;
    }
    const dst = q[x.q]; if (x.strand === '+') aq.forEach((c, i) => { dst[x.qs + i] = c; }); else aq.forEach((c, i) => { dst[x.qe - 1 - i] = comp[c]; });
  }
  return { t, q };
}
function bed(seed: number, names: readonly (readonly [string, number])[], tag: string): string {
  const r = rng(seed), out: string[] = [];
  for (const [n, len] of names) for (let s = 20000 + Math.floor(r() * 30000), k = 1; s < len - 60000; s += 120000 + Math.floor(r() * 200000), k++) {
    const e = s + 2000 + Math.floor(r() * 38000), st = r() < 0.5 ? '+' : '-', c = st === '+' ? '32,129,249' : '249,152,32';
    out.push([n, s, e, `${tag}${n}_${k}`, 500, st, s, e, c].join('\t'));
  }
  return out.join('\n') + '\n';
}
/** Two synthetic assemblies of contigs 5, 3 and 2 Mb with about 2,000 PAF records (M-style `cg` strings), a 400 kb inversion (T1), a translocation (T2 to Q3), a tandem duplication, a gap and a flipped query contig (Q3), identity 90 to 100%. The FASTA text is built on first access. Deterministic for a seed. */
export function syntheticPair(seed: number): SyntheticPair {
  const rs = build(seed); let seqs: ReturnType<typeof sequences> | null = null, tf: ReturnType<typeof fasta> | null = null, qf: ReturnType<typeof fasta> | null = null;
  const s = () => seqs ??= sequences(seed, rs), a = () => tf ??= fasta(T, s().t), b = () => qf ??= fasta(Q, s().q);
  return { paf: paf(rs), records: rs.length, get targetFasta() { return a().text; }, get queryFasta() { return b().text; }, get targetFai() { return a().fai; }, get queryFai() { return b().fai; }, targetBed: bed(seed + 2, T, 'g'), queryBed: bed(seed + 3, Q, 'h') };
}
