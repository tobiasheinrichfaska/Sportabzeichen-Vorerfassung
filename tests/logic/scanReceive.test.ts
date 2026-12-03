import { deflateRaw, inflateRaw } from '../../src/io/compress';
import { createScanReceive } from '../../src/logic/scanReceive';
import { packWorkbook } from '../../src/logic/transfer';
import { PUBLIC_CATALOG, sampleWorkbook } from '../fixtures/testCatalog';

const CATALOGS = [PUBLIC_CATALOG];

describe('scan receiving', () => {
  it('says a foreign code once, not on every frame', () => {
    let clock = 0;
    const scan = createScanReceive(() => clock);
    const kinds: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      clock = i * 80;
      kinds.push(scan.feed('kein-code-dieser-app').kind);
    }
    expect(kinds.filter((k) => k === 'note')).toHaveLength(1);
    clock += 4000;
    expect(scan.feed('kein-code-dieser-app').kind).toBe('note'); // after a pause: again
  });

  it('can start again after putting the parts together failed', async () => {
    const packed = await packWorkbook(sampleWorkbook(), {
      session: 11,
      codec: { deflate: deflateRaw, inflate: inflateRaw },
    });
    expect(packed.compressed).toBe(true);
    const scan = createScanReceive(() => 0);
    for (const chunk of packed.chunks) scan.feed(chunk);
    expect(scan.progress().complete).toBe(true);
    // a browser that cannot unpack: the transfer fails …
    const failed = await scan.finish(CATALOGS, null);
    expect(failed.ok).toBe(false);
    // … and scanning is possible again: the same codes are taken anew
    expect(scan.progress().have).toBe(0);
    for (const chunk of packed.chunks) expect(scan.feed(chunk).kind).toBe('progress');
    const done = await scan.finish(CATALOGS, { deflate: deflateRaw, inflate: inflateRaw });
    expect(done.ok).toBe(true);
    expect(scan.feed(packed.chunks[0] as string).kind).toBe('ignored'); // finished: no more codes
  });
});
