import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { block, container } from '../src/formats/cram/blocks';
import { decodeCodec } from '../src/formats/cram/codecs';
import { Cursor } from '../src/formats/cram/cursor';

const bytes = (...a: number[]) => Uint8Array.from(a);
const u32 = (n: number) => [n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24];
const states = (n: number, start: number) => Array(n).fill(u32(start)).flat();
const nx = (raw: number, ...data: number[]) => decodeCodec(5, bytes(...data), raw);
const cat = (...data: number[]) => [32, data.length, ...data];
const stream = (type: number, data: number[]) => [type, data.length, ...data];

// Digests are from samtools 1.25 controls with version=3.x,use_rans=0,use_tok=0.
// Concatenate raw/gunzipped control payloads by matching container, type and ID
// for each block compressed with methods 4, 5 or 8 in the test file.
it.each([
  ['3.0', { 4: 13 }, '7a35fc483988f406722919ee4264563aeebe22974a31f032841dd3a8a9c5bab1'],
  ['3.1', { 5: 36, 8: 2 }, '3e04239a0090f340d0b6000a37f7a425dc668bcf626454a3a1d3179c7fe7949e'],
] as const)('matches independent control bytes for every compressed data series in reads%s', (version, counts, digest) => {
  const c = new Cursor(readFileSync(`tests/fixtures/browser/cram/reads${version}.cram`));
  c.take(26);
  const hash = createHash('sha256'), seen: Record<number, number> = {};
  while (c.pos < c.data.length) {
    const h = container(c), body = new Cursor(c.take(h.length));
    for (let i = 0; i < h.blocks; i++) {
      const { method, data, raw } = block(body);
      if (method < 4) continue;
      seen[method] = (seen[method] ?? 0) + 1;
      hash.update(decodeCodec(method, data, raw));
      expect(() => decodeCodec(method, data.subarray(0, -1), raw)).toThrow(/^format$/);
    }
  }
  expect(seen).toEqual(counts);
  expect(hash.digest('hex')).toBe(digest);
});

it('reads 4x8 with consecutive symbols and either order', () => {
  // Two equal 2048-wide intervals. The first state selects B then A.
  const data = [65, 136, 0, 66, 0, 136, 0, 0, ...u32((1 << 25) + 2048), ...states(3, 1 << 24)];
  expect(decodeCodec(4, bytes(0, ...u32(data.length), ...u32(5), ...data), 5)).toEqual(bytes(66, 65, 65, 65, 65));
  const one = [0, 65, 144, 0, 0, 65, 66, 144, 0, 0, 0, ...states(4, 1 << 23)];
  expect(decodeCodec(4, bytes(1, ...u32(one.length), ...u32(5), ...one), 5)).toEqual(bytes(65, 65, 65, 65, 66));
});

it.each([4, 32])('reads both Nx16 orders including a tail with %d states', n => {
  const flags = n === 32 ? 4 : 0, len = n + 1;
  expect(nx(len, flags, len, 0, 1, 0, 0, 1, 1, ...u32((1 << 17) + 2048), ...states(n - 1, 1 << 16)))
    .toEqual(bytes(1, ...Array(n).fill(0)));
  // Context 0 -> 4, context 4 -> 5. Tail belongs to the final state.
  const table = [0, 4, 5, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 2];
  for (const bits of [10, 12]) {
    expect(nx(len, flags | 1, len, bits << 4, ...table, ...states(n, 1 << 15)))
      .toEqual(bytes(...Array(n).fill(4), 5));
    const alternating = [...table.slice(0, -2), 0, 0, 1, 0, 0];
    expect(nx(2 * n + 1, flags | 1, 2 * n + 1, bits << 4, ...alternating, ...states(n, 1 << 15)))
      .toEqual(bytes(...Array(n).fill([4, 5]).flat(), 4));
  }
});

it('unstripes unequal streams with and without sizes', () => {
  expect(nx(5, 8, 5, 2, 4, 4, 48, 1, 3, 5, ...cat(2, 4))).toEqual(bytes(1, 2, 3, 4, 5));
  let nested = cat(65);
  for (let i = 0; i < 5; i++) nested = [8, 1, 1, nested.length, ...nested];
  expect(() => nx(1, ...nested)).toThrow(/^format$/);
});
it('decodes a compressed order-1 frequency table and compressed run lengths', () => {
  // [0, 0, 1] encodes a single transition from 0 to 0.
  const table = [0, 1, 0, 0, 1, 1, ...states(2, 65536), ...u32(67584), ...u32(32768)];
  expect(nx(5, 1, 5, 193, 3, table.length, ...table, ...states(4, 32768))).toEqual(new Uint8Array(5));
  const runs = [1, 0, 1, ...states(4, 32768)];
  expect(nx(2, 96, 2, 6, 1, runs.length, ...runs, 1)).toEqual(bytes(1, 1));
});
it('expands runs before unpacking and accepts a constant map', () => {
  expect(nx(4, 160, 4, 1, 99, 0)).toEqual(bytes(99, 99, 99, 99));
  expect(nx(9, 224, 9, 2, 65, 66, 2, 7, 1, 1, 1, 1, 1)).toEqual(bytes(66, ...Array(7).fill(65), 66));
});
it('decodes tok3 implicit matches, digits, deltas, duplicate names and streams', () => {
  const names = new TextEncoder().encode('x001:1\0x002:3\0x002:3\0');
  const input = bytes(...u32(names.length), ...u32(3), 0,
    ...stream(128, cat(6, 6, 5)), ...stream(6, cat(...u32(0), ...u32(1))), ...stream(5, cat(...u32(1))),
    ...stream(130, cat(120)),
    ...stream(128, cat(3, 9)), ...stream(3, cat(...u32(1))), ...stream(4, cat(3)), ...stream(9, cat(1)),
    ...stream(130, cat(58)),
    ...stream(128, cat(7, 8)), 71, 2, 3, ...stream(8, cat(2)),
    ...stream(128, cat(12, 12)));
  expect(decodeCodec(8, input, names.length)).toEqual(names);
});

it('bounds malformed input and distinguishes unsupported codecs from corrupt data', () => {
  for (const data of [[8, 1, 0], [0, 1, 0, 1, 255], [160, 1, 3, 1, 2, 3, 1, 3], [96, 1, 7, 1, 1, 65, 1, 65],
    [32, 1], [32, 1, 42, 43], [32, 2, 1, 2], [0, 1, 65, 0, 3, ...states(4, 1 << 15)], [1, 1, 193, 255, 255, 255, 255, 127]]) {
    expect(() => nx(1, ...data)).toThrow(/^format$/);
  }
  expect(() => nx(2 ** 31, 32)).toThrow(/^format$/);
  expect(() => nx(1, 2, 1)).toThrow(/^codec$/);
  expect(() => nx(1, 32, 128, 128, 128, 128, 128, 1)).toThrow(/^format$/);
  expect(() => decodeCodec(8, bytes(...u32(1), ...u32(1), 0, ...stream(128, [160, 255, 127, 1, 1, 0])), 1)).toThrow(/^format$/);
  expect(() => decodeCodec(8, bytes(...u32(1), ...u32(1), 0, 192, 0, 0), 1)).toThrow(/^format$/);
  expect(() => decodeCodec(8, bytes(...u32(1), ...u32(1), 1), 1)).toThrow(/^codec$/);
  expect(() => decodeCodec(7, bytes(1), 1)).toThrow(/^codec$/);
  expect(decodeCodec(7, bytes(1), 0)).toEqual(bytes());
});
