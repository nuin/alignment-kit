import { open, readFile, stat } from 'node:fs/promises';
import type { ByteSource } from '../genome/source';
/** A local file as a ByteSource; each read opens the file, so no handle outlives a call. */
export const nodeFileSource = (path: string): ByteSource => ({
  size: async () => (await stat(path)).size,
  read: async (s, e) => { const h = await open(path, 'r'); try { const b = Buffer.alloc(Math.max(0, e - s)), { bytesRead } = await h.read(b, 0, b.length, s); return new Uint8Array(b.buffer, b.byteOffset, bytesRead); } finally { await h.close(); } },
  all: async () => new Uint8Array(await readFile(path)),
});
