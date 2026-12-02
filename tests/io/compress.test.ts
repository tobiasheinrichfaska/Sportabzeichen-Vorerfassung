import { browserCodec, compressionAvailable, deflateRaw, inflateRaw } from '../../src/io/compress';

describe('compression', () => {
  it('round-trips and shrinks repetitive data', async () => {
    const bytes = new TextEncoder().encode('["Anna",2015,"w"],'.repeat(200));
    const small = await deflateRaw(bytes);
    expect(small.length).toBeLessThan(bytes.length / 5);
    expect([...(await inflateRaw(small))]).toEqual([...bytes]);
  });
  it('rejects broken input without an unhandled rejection', async () => {
    const stray: unknown[] = [];
    const on = (reason: unknown) => stray.push(reason);
    process.on('unhandledRejection', on);
    try {
      await expect(inflateRaw(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).rejects.toThrow();
      await new Promise((resolve) => setTimeout(resolve, 50));
    } finally {
      process.off('unhandledRejection', on);
    }
    expect(stray).toEqual([]);
  });
  it('knows whether the browser can', () => {
    expect(compressionAvailable()).toBe(true);
    expect(browserCodec()).not.toBeNull();
    const had = globalThis.CompressionStream;
    // @ts-expect-error simulating an old browser
    delete globalThis.CompressionStream;
    expect(compressionAvailable()).toBe(false);
    expect(browserCodec()).toBeNull();
    globalThis.CompressionStream = had;
  });
});
