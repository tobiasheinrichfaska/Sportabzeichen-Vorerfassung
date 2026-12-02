// Compression of the transfer payload: deflate-raw through the browser's CompressionStream. Where it
// is missing (older Safari, some webviews) the payload goes uncompressed — the frame header's flag
// says which, so every receiver reads either.
import type { Codec } from '../logic/transfer.ts';

export function compressionAvailable(): boolean {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // not awaited before reading: the writer waits for the reader (back pressure)
  const written = writer.write(bytes as BufferSource).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await written;
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export const deflateRaw = (bytes: Uint8Array): Promise<Uint8Array> =>
  pipe(bytes, new CompressionStream('deflate-raw'));

export const inflateRaw = (bytes: Uint8Array): Promise<Uint8Array> =>
  pipe(bytes, new DecompressionStream('deflate-raw'));

/** The codec for `transfer.ts`, or null where the browser cannot compress (then: uncompressed). */
export function browserCodec(): Codec | null {
  return compressionAvailable() ? { deflate: deflateRaw, inflate: inflateRaw } : null;
}
