// Encryption of the local tables package — invented data only, no limits.
import {
  BLOB_VERSION,
  MIN_ITERATIONS,
  decryptPackage,
  encryptPackage,
} from '../../src/logic/tablesCrypto';
import {
  encryptTables,
  mergeCatalogs,
  packTables,
  unlockTables,
  unpackTables,
} from '../../src/logic/tablesPackage';
import { PUBLIC_CATALOG, TEST_CATALOG } from '../fixtures/testCatalog';

const PASSWORD = 'Erfundenes-Passwort-fuer-Tests-123';
const PLAIN = JSON.stringify({ geheim: 'Erfundener Klartext ÄÖÜ ß', zahl: [1, 2, 3] });

describe('encryptPackage / decryptPackage', () => {
  it('round-trips, with the version and at least the minimum rounds', async () => {
    const blob = await encryptPackage(PLAIN, PASSWORD);
    const fields = JSON.parse(blob) as Record<string, unknown>;
    expect(fields.v).toBe(BLOB_VERSION);
    expect(fields.iter).toBeGreaterThanOrEqual(600_000);
    expect(MIN_ITERATIONS).toBeGreaterThanOrEqual(600_000);
    expect(await decryptPackage(blob, PASSWORD)).toEqual({ ok: true, json: PLAIN });
  }, 30_000);

  it('holds no plain text and never the password; salt and iv differ per run', async () => {
    const a = await encryptPackage(PLAIN, PASSWORD);
    const b = await encryptPackage(PLAIN, PASSWORD);
    for (const blob of [a, b]) {
      expect(blob).not.toContain('Erfundener');
      expect(blob).not.toContain('geheim');
      expect(blob).not.toContain(PASSWORD);
      expect(Buffer.from(blob).includes(Buffer.from('Erfundener Klartext'))).toBe(false);
    }
    const fa = JSON.parse(a) as Record<string, string>;
    const fb = JSON.parse(b) as Record<string, string>;
    expect(fa.salt).not.toBe(fb.salt);
    expect(fa.iv).not.toBe(fb.iv);
    expect(fa.ct).not.toBe(fb.ct);
  }, 30_000);

  it('names a wrong password and an empty one', async () => {
    const blob = await encryptPackage(PLAIN, PASSWORD);
    const wrong = await decryptPackage(blob, `${PASSWORD}x`);
    expect(wrong).toMatchObject({ ok: false, reason: 'wrong-password' });
    const empty = await decryptPackage(blob, '');
    expect(empty).toMatchObject({ ok: false, reason: 'empty-password' });
  }, 30_000);

  it('names a damaged blob apart from a wrong password', async () => {
    const blob = await encryptPackage(PLAIN, PASSWORD);
    const fields = JSON.parse(blob) as Record<string, unknown>;
    const ct = Buffer.from(fields.ct as string, 'base64');
    ct[0] = (ct[0] ?? 0) ^ 1;
    const flipped = JSON.stringify({ ...fields, ct: ct.toString('base64') });
    expect(await decryptPackage(flipped, PASSWORD)).toMatchObject({ ok: false, reason: 'damaged' });
    for (const broken of [
      'kein json',
      '[]',
      'null',
      JSON.stringify({ ...fields, salt: 'zu kurz' }),
      JSON.stringify({ ...fields, iv: '' }),
      JSON.stringify({ ...fields, iter: 1000 }),
      JSON.stringify({ ...fields, kdf: 'x' }),
      JSON.stringify({ ...fields, ct: 5 }),
    ]) {
      expect(await decryptPackage(broken, PASSWORD)).toMatchObject({
        ok: false,
        reason: 'damaged',
      });
    }
    expect(await decryptPackage(JSON.stringify({ ...fields, v: 2 }), PASSWORD)).toMatchObject({
      ok: false,
      reason: 'unsupported',
    });
  }, 60_000);

  it('refuses too few rounds and an empty password when encrypting', async () => {
    await expect(encryptPackage(PLAIN, PASSWORD, { iterations: 1000 })).rejects.toThrow(/600000/);
    await expect(encryptPackage(PLAIN, '')).rejects.toThrow(/leer/);
  });

  it('uses the injected crypto', async () => {
    let used = 0;
    const counting = {
      subtle: globalThis.crypto.subtle,
      getRandomValues: ((array: Uint8Array) => {
        used += 1;
        return globalThis.crypto.getRandomValues(array);
      }) as Crypto['getRandomValues'],
    };
    const blob = await encryptPackage(PLAIN, PASSWORD, { crypto: counting });
    expect(used).toBe(2);
    expect(await decryptPackage(blob, PASSWORD, { crypto: counting })).toMatchObject({ ok: true });
  }, 30_000);
});

describe('tables package', () => {
  it('unlocks to catalogs with limits; a wrong password gives no catalog', async () => {
    expect(TEST_CATALOG.requirements.length).toBeGreaterThan(0);
    const blob = await encryptTables([TEST_CATALOG], PASSWORD);
    const ok = await unlockTables(blob, PASSWORD);
    expect(ok.ok && ok.catalogs[0]?.requirements.length).toBe(TEST_CATALOG.requirements.length);
    const bad = await unlockTables(blob, 'falsch');
    expect(bad).toMatchObject({ ok: false, message: 'Das Passwort ist falsch.' });
  }, 30_000);

  it('refuses a payload that is no catalog list or fails the catalog check', () => {
    expect(unpackTables('x').ok).toBe(false);
    expect(unpackTables('{"version":9,"catalogs":[]}').ok).toBe(false);
    expect(unpackTables('{"version":1,"catalogs":[{"validFrom":2026}]}').ok).toBe(false);
    const broken = {
      ...TEST_CATALOG,
      exercises: [...TEST_CATALOG.exercises, TEST_CATALOG.exercises[0]],
    };
    const result = unpackTables(JSON.stringify({ version: 1, catalogs: [broken] }));
    expect(result.ok).toBe(false);
    expect(unpackTables(packTables([TEST_CATALOG])).ok).toBe(true);
  });

  it('merges by year: unlocked replaces the public one, others stay', () => {
    const older = { ...PUBLIC_CATALOG, validFrom: 2020 };
    const merged = mergeCatalogs([older, PUBLIC_CATALOG], [TEST_CATALOG]);
    expect(merged.map((c) => c.validFrom)).toEqual([2020, 2026]);
    expect(merged[1]?.requirements.length).toBe(TEST_CATALOG.requirements.length);
  });
});
