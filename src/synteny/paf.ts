import { ESTIMATE, type IdSource, type PafRecord } from './types';
export { ESTIMATE };
export type { PafRecord };
type Id = { gap: number; blast: number };
const f = Math.fround;
const CG = /(\d+)([MIDNSHP=X])/g;
const CS = /:(\d+)|\*[A-Za-z]{2}|\+([A-Za-z]+)|-([A-Za-z]+)|=([A-Za-z]+)|~[A-Za-z]{2}\d+[A-Za-z]{2}/g;
export function identityFromCigar(cg: string, matches?: number, nm?: number): { gap: number; blast: number; exact: boolean } | null {
  let eq = 0, x = 0, mm = 0, ie = 0, de = 0, ib = 0, db = 0, end = 0;
  for (const m of cg.matchAll(CG)) {
    if (m.index !== end) return null;
    end += m[0].length;
    const n = +m[1], o = m[2];
    if (o === '=') eq += n; else if (o === 'X') x += n; else if (o === 'M') mm += n;
    else if (o === 'I') { ie++; ib += n; } else if (o === 'D') { de++; db += n; }
  }
  if (end !== cg.length) return null;
  // Both column 10 and NM describe the whole alignment, including explicit = and X.
  const aligned = eq + x + mm, exact = !mm && aligned > 0;
  let ma = exact ? eq : matches;
  if (ma === undefined || ma < eq || ma > eq + mm) ma = nm === undefined ? NaN : aligned + ib + db - nm;
  if (!Number.isInteger(ma) || ma < eq || ma > eq + mm) return null;
  const g = aligned + ie + de, b = aligned + ib + db;
  return g > 0 ? { gap: f(ma / g), blast: f(ma / b), exact } : null;
}
export function identityFromCs(cs: string, blockLen?: number): Id | null {
  let ma = 0, x = 0, ie = 0, de = 0, ib = 0, db = 0, end = 0;
  for (const m of cs.matchAll(CS)) {
    if (m.index !== end) return null;
    end += m[0].length;
    if (m[1]) ma += +m[1]; else if (m[4]) ma += m[4].length; else if (m[2]) { ie++; ib += m[2].length; } else if (m[3]) { de++; db += m[3].length; } else if (m[0][0] === '*') x++;
  }
  const g = ma + x + ie + de, b = ma + x + ib + db;
  if (end !== cs.length || (blockLen !== undefined && b !== blockLen)) return null;
  return g > 0 ? { gap: f(ma / g), blast: f(ma / b) } : null;
}
export function splitPanSN(name: string): { genome: string | null; contig: string } {
  const p = name.split('#');
  return p.length === 3 ? { genome: `${p[0]}#${p[1]}`, contig: p[2] } : { genome: null, contig: name };
}
/** Longest pending line the parser keeps; a longer one is skipped as invalid. */
export const MAXLINE = 1 << 24;
const TP = new Map([['P', 0], ['S', 1], ['I', 2], ['i', 3]]);
const int = (s: string) => /^\d+$/.test(s) ? +s : NaN;
export class PafLineParser {
  warnings: string[] = []; skipped: Record<string, number> = {};
  private rest = ''; private n = 0; private keep: boolean; private drop = false;
  constructor(opts?: { keepCigar?: boolean }) { this.keep = !!opts?.keepCigar; }
  push(chunk: string): PafRecord[] {
    let t = this.rest + chunk; const out: PafRecord[] = [];
    if (this.drop) { const j = t.indexOf('\n'); if (j < 0) { this.rest = ''; return out; } t = t.slice(j + 1); this.drop = false; }
    let a = 0;
    for (let i = t.indexOf('\n'); i >= 0; a = i + 1, i = t.indexOf('\n', a)) this.line(t.slice(a, i), out);
    this.rest = t.slice(a);
    if (this.rest.length > MAXLINE) { this.rest = ''; this.drop = true; this.n++; this.skip('invalid', 'invalid lines skipped'); }
    return out;
  }
  end(): PafRecord[] {
    const out: PafRecord[] = [];
    if (this.rest) this.line(this.rest, out);
    this.rest = '';
    return out;
  }
  private skip(k: string, label: string) {
    const c = this.skipped[k] = (this.skipped[k] ?? 0) + 1, w = `${c} ${label}`, i = this.warnings.findIndex(s => s.endsWith(` ${label}`));
    if (i < 0) this.warnings.push(w); else this.warnings[i] = w;
  }
  private line(s: string, out: PafRecord[]) {
    this.n++;
    if (s.endsWith('\r')) s = s.slice(0, -1);
    if (!s.trim()) return;
    const c = s.split('\t');
    if (c.length < 12) return this.skip('short', 'lines with fewer than 12 columns skipped');
    if (c[5] === '*' || c[0] === '*') return this.skip('unmapped', 'unmapped lines skipped');
    const qLen = int(c[1]), qStart = int(c[2]), qEnd = int(c[3]), tLen = int(c[6]), tStart = int(c[7]), tEnd = int(c[8]), matches = int(c[9]), blockLen = int(c[10]), mapq = int(c[11]);
    const strand = c[4] === '+' ? 1 : c[4] === '-' ? -1 : 0;
    if (!strand || [qLen, qStart, qEnd, tLen, tStart, tEnd, matches, blockLen, mapq].some(Number.isNaN) || qEnd <= qStart || tEnd <= tStart || tEnd > tLen || qEnd > qLen) return this.skip('invalid', 'invalid lines skipped');
    let cg: string | undefined, cs: string | undefined, nm: number | undefined, gi: number | undefined, de: number | undefined, dv: number | undefined, tp = 0;
    for (let i = 12; i < c.length; i++) {
      const g = c[i], v = g.slice(5);
      switch (g.slice(0, 2)) {
        case 'cg': cg = v; break; case 'cs': cs = v; break; case 'NM': nm = +v; break;
        case 'gi': gi = +v; break; case 'de': de = +v; break; case 'dv': dv = +v; break;
        case 'tp': tp = TP.get(v) ?? 0; break;
      }
    }
    let identity = NaN, blast = NaN, source: IdSource = 6;
    const set = (g: number, b: number, src: IdSource) => { identity = f(g); blast = f(b); source = src; };
    let cr: Id | null = null;
    const k = cg ? identityFromCigar(cg, matches, nm) : null;
    if (k?.exact) set(k.gap, k.blast, 0);
    else if (cs && (cr = identityFromCs(cs, cg?.includes('M') ? blockLen : undefined))) set(cr.gap, cr.blast, 1);
    else if (gi !== undefined && gi >= 0 && gi <= 1) set(gi, gi, 2);
    else if (k) set(k.gap, k.blast, 3);
    else if (de !== undefined && de >= 0 && de <= 1) set(1 - de, 1 - de, 4);
    else if (dv !== undefined && dv >= 0 && dv <= 1) set(1 - dv, 1 - dv, 5);
    else { const r = blockLen > 0 ? Math.min(1, matches / blockLen) : 0; set(r, r, 6); }
    const r: PafRecord = { qName: c[0], qLen, qStart, qEnd, strand, tName: c[5], tLen, tStart, tEnd, matches, blockLen, mapq, tp, identity, blast, source, line: this.n };
    if (this.keep) { if (cg) r.cg = cg; if (cs) r.cs = cs; }
    out.push(r);
  }
}
