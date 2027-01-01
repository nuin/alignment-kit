import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { parseAlignment, readAlignmentInput } from '../src/parsers';

it.each([false, true])('reads the shared Stockholm fixtures (gzip %s)', async compressed => {
  const load = async (name: string) => {
    const data = readFileSync(`tests/fixtures/stockholm/${name}.sto`);
    return parseAlignment(await readAlignmentInput(new Blob([compressed ? gzipSync(data) : data])));
  };
  const alignment = await load('interleaved');
  expect(alignment.name).toBe('Family');
  expect(alignment.rows).toMatchObject([
    { name: 'x/5-8', sequence: 'ACGT', metadata: { start: 5 } },
    { name: 'y', sequence: 'A-GT' },
  ]);
  await expect(load('missing')).rejects.toThrow('missing its // terminator');
  await expect(load('multiple')).rejects.toThrow('Multiple Stockholm alignments');
});
