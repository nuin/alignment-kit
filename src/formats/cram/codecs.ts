// CRAMcodecs sections 2, 3 and 5. Check the outer block size before decoding
// and bound each nested stream against the expected output or metadata size.
import { Cursor } from './cursor';

const MAX = 64 * 1024 * 1024;
function check(ok: unknown): asserts ok { if (!ok) throw new Error('format'); }
function unsupported(): never { throw new Error('codec'); }
function done(c: Cursor) { check(c.pos === c.data.length); }
function uint7(c: Cursor) {
  let n = 0;
  for (let i = 0; i < 5; i++) {
    const b = c.byte();
    n = n * 128 + (b & 127);
    check(n <= 0xffffffff);
    if (b < 128) return n;
  }
  throw new Error('format');
}

// Both versions omit consecutive symbols after a pair, but only 4x8
// interleaves each symbol with its frequency (or a whole context table).
function alphabet(c: Cursor, emit: (symbol: number) => void) {
  let symbol = c.byte(), run = 0;
  for (;;) {
    emit(symbol);
    if (run) { symbol++; run--; continue; }
    const next = c.byte();
    if (!next) return;
    check(next > symbol);
    if (next === symbol + 1) { run = c.byte(); check(next + run < 256); }
    symbol = next;
  }
}

interface Row { lookup: Uint8Array; starts: Uint16Array; freq: Uint16Array }
function row(c: Cursor, bits: number, symbols?: number[], order = 0): Row {
  const freq = new Uint16Array(256), starts = new Uint16Array(256), scale = 1 << bits;
  let sum = 0;
  if (symbols) {
    for (let i = 0; i < symbols.length; i++) {
      const f = uint7(c);
      sum += f; freq[symbols[i]] = f;
      if (!f && order) { i += c.byte(); check(i < symbols.length); }
    }
    check(sum <= scale && !(sum & (sum - 1)) && (sum || order));
  } else {
    alphabet(c, s => {
      const f = c.itf8();
      check(f > 0 && f <= scale);
      sum += f; freq[s] = f;
    });
    check(sum === scale || sum === scale - 1);
  }
  // A context may have no transitions if it occurs only at a stream end.
  const lookup = new Uint8Array(symbols && sum ? scale : sum);
  for (let s = 0, at = 0; s < 256; s++) {
    if (!freq[s]) continue;
    if (symbols) freq[s] *= scale / sum;
    starts[s] = at;
    lookup.fill(s, at, at + freq[s]);
    at += freq[s];
  }
  return { lookup, starts, freq };
}

function compressed(c: Cursor, length: number, lanes: number) {
  const block = new Cursor(c.take(uint7(c)));
  const data = entropy(block, length, lanes, 0, false);
  done(block);
  return new Cursor(data);
}

function entropy(c: Cursor, length: number, lanes: number, order: number, legacy: boolean): Uint8Array {
  const tables: Row[] = [];
  let bits = 12;
  if (legacy) {
    if (order) alphabet(c, s => { tables[s] = row(c, bits); });
    else tables[0] = row(c, bits);
  } else {
    let src = c;
    if (order) {
      const format = c.byte();
      bits = format >>> 4;
      check((bits === 10 || bits === 12) && !(format & 14));
      if (format & 1) {
        const n = uint7(c);
        check(n <= 256 * 256 * 5 + 512);
        src = compressed(c, n, 4);
      }
    }
    const symbols: number[] = [];
    alphabet(src, s => symbols.push(s));
    if (order) for (const s of symbols) tables[s] = row(src, bits, symbols, order);
    else tables[0] = row(src, bits, symbols);
    if (src !== c) done(src);
  }
  const state = new Uint32Array(lanes), context = new Uint8Array(lanes);
  const floor = legacy ? 1 << 23 : 1 << 15, mask = (1 << bits) - 1;
  for (let j = 0; j < lanes; j++) {
    state[j] = c.int32();
    check(state[j] >= floor && state[j] < 0x80000000);
  }
  // Order 0 interleaves bytes. Order 1 partitions the output into contiguous
  // runs, with any extra bytes decoded entirely by the last lane.
  const out = new Uint8Array(length), stride = Math.floor(length / lanes);
  for (let i = 0; i < length; i++) {
    const tail = order && i >= stride * lanes;
    const lane = tail ? lanes - 1 : i % lanes;
    const r = state[lane], slot = r & mask, table = tables[context[lane]];
    check(table && slot < table.lookup.length);
    const s = table.lookup[slot];
    out[order && !tail ? lane * stride + Math.floor(i / lanes) : i] = s;
    if (order) context[lane] = s;
    let v = table.freq[s] * (r >>> bits) + slot - table.starts[s];
    if (legacy) while (v < floor) v = v * 256 + c.byte();
    else if (v < floor) v = v * 65536 + c.byte() + 256 * c.byte();
    state[lane] = v;
  }
  for (const r of state) check(r === floor);
  return out;
}

function nx16(c: Cursor, expected: number | undefined, cap: number, depth = 0): Uint8Array {
  const flags = c.byte(), lanes = flags & 4 ? 32 : 4;
  const raw = flags & 16 ? expected : uint7(c);
  check(raw !== undefined && raw <= cap && (expected === undefined || raw === expected));
  if (flags & 2) unsupported();
  if (flags & 8) {
    const count = c.byte();
    // samtools 1.25 can leave PACK and RLE hints on the outer stripe.
    check(count && depth < 4);
    const lengths = Array.from({ length: count }, () => uint7(c));
    check(lengths.reduce((a, b) => a + b, 0) === c.data.length - c.pos);
    if (count === 1) return nx16(c, raw, raw, depth + 1);
    const out = new Uint8Array(raw);
    for (let j = 0; j < count; j++) {
      const n = Math.ceil((raw - j) / count);
      const part = nx16(new Cursor(c.take(lengths[j])), n, n, depth + 1);
      for (let i = 0; i < n; i++) out[j + i * count] = part[i];
    }
    done(c);
    return out;
  }
  let n = raw, map: Uint8Array | undefined, width = 0;
  if (flags & 128) {
    const k = c.byte();
    check(k && k <= 16);
    map = c.take(k);
    width = k === 1 ? 0 : k === 2 ? 1 : k <= 4 ? 2 : 4;
    n = uint7(c);
    check(n === Math.ceil(raw * width / 8));
  }
  const packed = n;
  let meta: Cursor | undefined;
  if (flags & 64) {
    const header = uint7(c), length = header >>> 1;
    n = uint7(c);
    check(n <= packed && length <= packed + 257 && length <= MAX);
    meta = header & 1 ? new Cursor(c.take(length)) : compressed(c, length, lanes);
  }
  let data = flags & 32 ? c.take(n) : entropy(c, n, lanes, flags & 1, false);
  done(c);
  if (meta) {
    const runs = new Uint8Array(256), out = new Uint8Array(packed);
    for (let i = meta.byte() || 256; i; i--) runs[meta.byte()] = 1;
    let p = 0;
    for (const s of data) {
      const end = p + 1 + (runs[s] ? uint7(meta) : 0);
      check(end <= packed);
      out.fill(s, p, end); p = end;
    }
    check(p === packed);
    done(meta);
    data = out;
  }
  if (!map) return data;
  const out = new Uint8Array(raw);
  if (!width) return out.fill(map[0]);
  for (let i = 0; i < raw; i++) {
    const bit = i * width;
    const idx = (data[bit >>> 3] >>> (bit & 7)) & ((1 << width) - 1);
    check(idx < map.length);
    out[i] = map[idx];
  }
  return out;
}

export function decodeCodec(method: number, data: Uint8Array, raw: number): Uint8Array {
  check(Number.isInteger(raw) && raw >= 0 && raw <= MAX);
  if (!raw) return new Uint8Array();
  const c = new Cursor(data);
  if (method === 4) {
    const order = c.byte();
    check(order <= 1 && c.int32() === data.length - 9 && c.int32() === raw);
    const out = entropy(c, raw, 4, order, true);
    done(c);
    return out;
  }
  if (method === 5) return nx16(c, raw, raw);
  if (method === 8) return names(c, raw);
  unsupported();
}

// A token position normally has a stream of types and one stream per
// payload kind. An omitted type stream means a literal followed by matches.
function names(c: Cursor, raw: number): Uint8Array {
  check(c.int32() === raw);
  const count = c.int32();
  check(count > 0 && count <= Math.min(raw, 1_000_000));
  const arith = c.byte();
  if (arith === 1) unsupported();
  check(!arith);
  const columns: Cursor[][] = [], implicit: number[] = [];
  const get = (pos: number, kind: number) => {
    const stream = columns[pos]?.[kind];
    check(stream);
    return stream;
  };
  // Even tiny names can need four-byte value and distance fields.
  // Bound all expanded token streams together, sharing duplicate payloads.
  let available = Math.min(MAX, raw * 8 + 1024);
  while (c.pos < c.data.length) {
    const tag = c.byte(), kind = tag & 63;
    if (tag & 128) { columns.push([]); implicit.push(kind); }
    const col = columns[columns.length - 1];
    check(col && columns.length <= 130 && kind <= 12 && !col[kind]);
    if (tag & 64) col[kind] = new Cursor(get(c.byte(), c.byte()).data);
    else {
      const data = nx16(new Cursor(c.take(uint7(c))), undefined, available);
      available -= data.length;
      col[kind] = new Cursor(data);
    }
  }
  const out = new Uint8Array(raw), history: string[][] = [];
  let offset = 0, tokens = 0;
  for (let i = 0; i < count; i++) {
    const mode = get(0, 0).byte();
    check(mode === 5 || mode === 6);
    const distance = get(0, mode).int32();
    check(distance >= 0 && distance <= i && (mode !== 5 || distance));
    const prev = history[i - distance];
    const parts: string[] = mode === 5 ? prev : [];
    if (mode !== 5) {
      for (let pos = 1; ; pos++) {
        check(pos < columns.length && ++tokens <= 4_000_000);
        const kind = columns[pos][0]?.byte() ?? implicit[pos];
        implicit[pos] = 10;
        if (kind === 12) break;
        const last = prev?.[pos - 1];
        let value = '';
        if (kind === 1) {
          const src = get(pos, kind);
          for (let ch = src.byte(); ch; ch = src.byte()) {
            check(value.length < 254);
            value += String.fromCharCode(ch);
          }
        } else if (kind === 2) {
          const ch = get(pos, kind).byte();
          check(ch); value = String.fromCharCode(ch);
        } else if (kind === 3 || kind === 7) {
          value = String(get(pos, kind).int32() >>> 0);
          if (kind === 3) value = value.padStart(get(pos, 4).byte(), '0');
        } else if (kind === 8 || kind === 9) {
          check(last && /^\d+$/.test(last));
          const num = Number(last) + get(pos, kind).byte();
          check(num <= 0xffffffff);
          value = String(num).padStart(kind === 9 ? last.length : 0, '0');
        } else if (kind === 10) {
          check(last !== undefined); value = last;
        } else check(kind === 11);
        parts.push(value);
      }
    }
    history.push(parts);
    const start = offset;
    for (const part of parts) {
      check(offset + part.length < raw && offset + part.length - start <= 254);
      for (let j = 0; j < part.length; j++) out[offset++] = part.charCodeAt(j);
    }
    check(offset > start);
    offset++; // NUL terminator
  }
  check(offset === raw);
  for (const col of columns) for (const stream of col) if (stream) done(stream);
  return out;
}
