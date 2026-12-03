import {
  addChunk,
  crc32,
  MAX_INFLATED_BYTES,
  TransferTooLargeError,
  emptyReceiver,
  finishTransfer,
  fromBase64Url,
  fromWire,
  packText,
  packWorkbook,
  progress,
  readTransferText,
  selectGroups,
  toBase64Url,
  toWire,
  type Receiver,
} from '../../src/logic/transfer';
import { parseWorkbook } from '../../src/logic/fileFormat';
import type { Workbook } from '../../src/logic/types';
import { deflateRaw, inflateRaw, compressionAvailable } from '../../src/io/compress';
import { PUBLIC_CATALOG, sampleWorkbook } from '../fixtures/testCatalog';
import { classWorkbook } from '../fixtures/transferFixture';

const CATALOGS = [PUBLIC_CATALOG];
const CODEC = { deflate: deflateRaw, inflate: inflateRaw };

function assemble(chunks: readonly string[], order: readonly number[]): Receiver {
  let receiver = emptyReceiver();
  for (const i of order) {
    const added = addChunk(receiver, chunks[i] as string);
    if (added.status === 'rejected') throw new Error(added.message);
    receiver = added.receiver;
  }
  return receiver;
}

const ok = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
};

describe('Base64url and CRC-32', () => {
  it('round-trips every length', () => {
    for (let n = 0; n < 40; n += 1) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect([...(fromBase64Url(toBase64Url(bytes)) as Uint8Array)]).toEqual([...bytes]);
    }
    expect(fromBase64Url('ab+/')).toBeNull();
    expect(fromBase64Url('a')).toBeNull();
  });
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('wire form', () => {
  it('is smaller than the file and gives the workbook back', () => {
    const book = classWorkbook();
    const wire = toWire(book);
    const back = fromWire(JSON.parse(JSON.stringify(wire)));
    expect(back.ok).toBe(true);
    const parsed = parseWorkbook(JSON.stringify(ok(back).workbook), CATALOGS);
    expect(ok(parsed).workbook).toEqual(book);
    expect(JSON.stringify(wire).length).toBeLessThan(JSON.stringify(book).length / 2);
  });

  it('carries the removal marks (`removed`) untouched', () => {
    const book = {
      ...sampleWorkbook(),
      removed: [{ kind: 'athlete', id: 'p1', at: '2026-12-02T10:00:00Z' }],
    } as unknown as Workbook;
    const parsed = parseWorkbook(JSON.stringify(ok(fromWire(toWire(book))).workbook), CATALOGS);
    expect((ok(parsed).workbook as unknown as Record<string, unknown>).removed).toEqual([
      { kind: 'athlete', id: 'p1', at: '2026-12-02T10:00:00Z' },
    ]);
  });

  it('refuses a newer wire version and broken row numbers', () => {
    expect(fromWire({ ...toWire(sampleWorkbook()), w: 99 })).toMatchObject({ ok: false });
    const wire = toWire(classWorkbook());
    ((wire.m as unknown[][])[0] as unknown[])[1] = 999;
    const result = fromWire(wire);
    expect(result.ok).toBe(false);
  });
});

describe('selecting groups', () => {
  it('keeps the group, its children and what belongs to them', () => {
    const book = classWorkbook();
    const part = selectGroups(book, ['gruppe-b2']);
    expect(part.athletes).toHaveLength(8);
    expect(part.measurements).toHaveLength(48);
    expect(part.plans).toHaveLength(8);
    expect(part.profileChoices).toHaveLength(0);
    expect(part.groups.map((g) => g.id)).toEqual(['gruppe-b2']);
    expect(selectGroups(book, ['gruppe-a1']).profileChoices).toHaveLength(1);
    expect(() => selectGroups(book, ['gibt-es-nicht'])).toThrow();
    expect(() => selectGroups(book, [])).toThrow();
  });

  it('carries removal marks only for what is actually sent', () => {
    const book = classWorkbook();
    const sentChild = selectGroups(book, ['gruppe-b2']).athletes[0]?.id as string;
    const otherChild = selectGroups(book, ['gruppe-a1']).athletes[0]?.id as string;
    const sentValue = selectGroups(book, ['gruppe-b2']).measurements[0]?.id as string;
    const otherValue = selectGroups(book, ['gruppe-a1']).measurements[0]?.id as string;
    const marked: Workbook = {
      ...book,
      removed: [
        { kind: 'athlete', id: sentChild, at: 't1' },
        { kind: 'athlete', id: otherChild, at: 't2' },
        { kind: 'measurement', id: sentValue, at: 't3' },
        { kind: 'measurement', id: otherValue, at: 't4' },
        { kind: 'group', id: 'gruppe-b2', at: 't5' },
        { kind: 'group', id: 'gruppe-a1', at: 't6' },
      ],
    };
    expect(selectGroups(marked, ['gruppe-b2']).removed?.map((r) => r.at)).toEqual([
      't1',
      't3',
      't5',
    ]);
    expect(selectGroups(book, ['gruppe-b2']).removed).toBeUndefined();
  });
});

describe('unpacking limit', () => {
  it('refuses a transfer that unpacks to more than the ceiling, in German', async () => {
    const packed = await packWorkbook(sampleWorkbook(), { session: 7, codec: CODEC });
    expect(packed.compressed).toBe(true);
    const receiver = assemble(
      packed.chunks,
      packed.chunks.map((_, i) => i),
    );
    const bomb = {
      deflate: CODEC.deflate,
      inflate: () => Promise.resolve(new Uint8Array(MAX_INFLATED_BYTES + 1)),
    };
    const refused = await finishTransfer(receiver, CATALOGS, bomb);
    expect(refused).toMatchObject({ ok: false });
    expect(JSON.stringify(refused)).toMatch(/größer als 64 MB/);
    // the real stream stops while reading, not after allocating everything
    const zeros = await deflateRaw(new Uint8Array(3 * 1024 * 1024));
    await expect(inflateRaw(zeros, 1024 * 1024)).rejects.toBeInstanceOf(TransferTooLargeError);
  });
});

describe('frames', () => {
  it('round-trips a workbook through frames, compressed', async () => {
    const book = classWorkbook();
    const packed = await packWorkbook(book, { session: 0xdeadbeef, codec: CODEC });
    expect(packed.compressed).toBe(compressionAvailable());
    expect(packed.chunks.length).toBeGreaterThan(1);
    for (const chunk of packed.chunks) expect(chunk.length).toBeLessThanOrEqual(640);
    const done = ok(
      await finishTransfer(
        assemble(
          packed.chunks,
          packed.chunks.map((_, i) => i),
        ),
        CATALOGS,
        CODEC,
      ),
    );
    expect(done.workbook).toEqual(book);
    expect(done.kind).toBe('all');
    expect(done.session).toBe(0xdeadbeef);
  });

  it('round-trips uncompressed, and one group only', async () => {
    const book = classWorkbook();
    const packed = await packWorkbook(book, { session: 7, groupIds: ['gruppe-a1'] });
    expect(packed.compressed).toBe(false);
    const done = ok(
      await finishTransfer(
        assemble(
          packed.chunks,
          packed.chunks.map((_, i) => i),
        ),
        CATALOGS,
      ),
    );
    expect(done.kind).toBe('group');
    expect(done.workbook).toEqual(selectGroups(book, ['gruppe-a1']));
  });

  it('assembles in any order and ignores duplicates', async () => {
    const book = classWorkbook();
    const { chunks } = await packWorkbook(book, { session: 1, codec: CODEC });
    const order = chunks.map((_, i) => i).reverse();
    order.splice(2, 0, order[0] as number, order[1] as number); // two repeated scans
    let receiver = emptyReceiver();
    const statuses: string[] = [];
    for (const i of order) {
      const added = addChunk(receiver, chunks[i] as string);
      statuses.push(added.status);
      receiver = added.receiver;
    }
    expect(statuses.filter((s) => s === 'duplicate')).toHaveLength(2);
    expect(progress(receiver).complete).toBe(true);
    expect(ok(await finishTransfer(receiver, CATALOGS, CODEC)).workbook).toEqual(book);
  });

  it('says how far it is and what is missing', async () => {
    const { chunks } = await packWorkbook(classWorkbook(), { session: 2, chunkChars: 400 });
    expect(chunks.length).toBeGreaterThanOrEqual(6);
    expect(progress(emptyReceiver()).text).toBe('Noch nichts empfangen.');
    const n = chunks.length;
    const skipped = [1];
    const receiver = assemble(
      chunks,
      chunks.map((_, i) => i).filter((i) => !skipped.includes(i)),
    );
    expect(progress(receiver)).toMatchObject({
      have: n - 1,
      count: n,
      missing: [2],
      complete: false,
    });
    expect(progress(receiver).text).toBe(`${n - 1} von ${n}, es fehlt 2`);
    const fewer = progress(assemble(chunks, [0, 3]));
    expect(fewer.text).toBe(`2 von ${n}, es fehlen 2, 3, 5, 6, 7, 8, 9, 10 …`);
    expect(fewer.missing).toHaveLength(n - 2);
    expect((await finishTransfer(receiver, CATALOGS)).ok).toBe(false);
  });

  it('refuses a damaged frame, text that is no frame and a frame of another run', async () => {
    const { chunks } = await packWorkbook(classWorkbook(), { session: 3 });
    const bytes = fromBase64Url(chunks[1] as string) as Uint8Array;
    bytes[20] = (bytes[20] as number) ^ 0x01;
    const damaged = addChunk(emptyReceiver(), toBase64Url(bytes));
    expect(damaged).toMatchObject({ status: 'rejected' });
    expect((damaged as { message: string }).message).toMatch(/beschädigt/);
    expect(addChunk(emptyReceiver(), 'hallo welt')).toMatchObject({ status: 'rejected' });
    expect(addChunk(emptyReceiver(), '')).toMatchObject({ status: 'rejected' });

    const other = await packWorkbook(classWorkbook(), { session: 4 });
    const receiver = assemble(chunks, [0]);
    const foreign = addChunk(receiver, other.chunks[1] as string);
    expect(foreign.status).toBe('rejected');
    expect((foreign as { message: string }).message).toMatch(/andere Sitzung/);
    expect(foreign.receiver).toBe(receiver);
  });

  it('refuses a frame of the same run that does not fit (different payload)', async () => {
    const a = await packWorkbook(classWorkbook(), { session: 5, chunkChars: 400 });
    const small = { ...classWorkbook(), measurements: [] };
    const b = await packWorkbook(small, { session: 5, chunkChars: 400 });
    const receiver = assemble(a.chunks, [0]);
    expect(addChunk(receiver, b.chunks[0] as string).status).toBe('rejected');
  });

  it('does not accept parts whose payload was tampered with in a way the frame check passes', async () => {
    const { chunks } = await packWorkbook(classWorkbook(), { session: 6, chunkChars: 400 });
    // rewrite part 1 with fresh frame CRC but other data: the payload CRC must catch it
    const bytes = fromBase64Url(chunks[1] as string) as Uint8Array;
    bytes[20] = (bytes[20] as number) ^ 0x55;
    const body = bytes.length - 4;
    new DataView(bytes.buffer).setUint32(body, crc32(bytes.subarray(0, body)));
    const all = [...chunks];
    all[1] = toBase64Url(bytes);
    const receiver = assemble(
      all,
      all.map((_, i) => i),
    );
    const result = await finishTransfer(receiver, CATALOGS);
    expect(result).toMatchObject({ ok: false });
    expect((result as { errors: string[] }).errors[0]).toMatch(/Prüfsumme/);
  });

  it('names a compressed transfer it cannot unpack and reads the file rules at the end', async () => {
    const book = classWorkbook();
    const packed = await packWorkbook(book, { session: 8, codec: CODEC });
    const receiver = assemble(
      packed.chunks,
      packed.chunks.map((_, i) => i),
    );
    expect(await finishTransfer(receiver, CATALOGS, null)).toMatchObject({ ok: false });
    // a year without a catalog fails like a file would
    const wrongYear = await packWorkbook({ ...book, year: 1999 }, { session: 9 });
    const result = await readTransferText(wrongYear.chunks.join('\n'), CATALOGS);
    expect(result).toMatchObject({ ok: false });
  });

  it('works as one text for copy and paste (also with line breaks and several frames)', async () => {
    const book = classWorkbook();
    const text = await packText(book, { session: 10, codec: CODEC });
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(ok(await readTransferText(`  ${text}\n`, CATALOGS, CODEC)).workbook).toEqual(book);
    const { chunks } = await packWorkbook(book, { session: 11, codec: CODEC });
    expect(ok(await readTransferText(chunks.join('\n'), CATALOGS, CODEC)).workbook).toEqual(book);
    expect(await readTransferText('   ', CATALOGS)).toMatchObject({ ok: false });
  });
});

describe('size of a class (20 children × 6 values)', () => {
  it('measures the number of QR codes with and without compression', async () => {
    const book = classWorkbook();
    const plain = await packWorkbook(book, { session: 1 });
    const squeezed = await packWorkbook(book, { session: 1, codec: CODEC });
    const file = JSON.stringify(book, null, 2).length;
    console.log(
      `file ${file} B | wire JSON ${plain.jsonBytes} B | uncompressed ${plain.chunks.length} QR codes | ` +
        `deflate ${squeezed.sentBytes} B → ${squeezed.chunks.length} QR codes (frames up to 640 characters)`,
    );
    expect(squeezed.chunks.length).toBeLessThan(plain.chunks.length);
    expect(squeezed.chunks.length).toBeLessThanOrEqual(8);
  });
});
