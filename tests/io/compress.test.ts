import { browserCodec, compressionAvailable, deflateRaw, inflateRaw } from '../../src/io/compress';

describe('compression', () => {
  it('round-trips and shrinks repetitive data', async () => {
    const bytes = new TextEncoder().encode('["Anna",2015,"w"],'.repeat(200));
    const small = await deflateRaw(bytes);
    expect(small.length).toBeLessThan(bytes.length / 5);
    expect([...(await inflateRaw(small))]).toEqual([...bytes]);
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
