// What a build carries of the local tables — with an invented package (test limits), never real.
import { checkNoLimits } from './noLimits';
import { BUILD_PROFILES } from './profiles';
import { buildTables } from './tablesBlob';
import { unlockTables } from '../logic/tablesPackage';
import { PUBLIC_CATALOG, TEST_CATALOG } from '../../tests/fixtures/testCatalog';

const PASSWORD = 'erfundenes-testpasswort-fuer-den-build';
const load = (_dir: string, options: { localTables?: boolean } = {}) => [
  options.localTables === false ? PUBLIC_CATALOG : TEST_CATALOG,
];
// the build looks for catalog/local/ in the folder: the repository's own is enough for „exists“ only
// where the companion is present, so tests use a folder with and one without
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const base = join(__dirname, '..', '..', '.tmp', 'tables-blob');
const withLocal = join(base, 'mit');
const without = join(base, 'ohne');
beforeAll(() => {
  rmSync(base, { recursive: true, force: true });
  mkdirSync(join(withLocal, 'local'), { recursive: true });
  mkdirSync(without, { recursive: true });
  writeFileSync(join(withLocal, 'local', '2026.requirements.json'), '{}');
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('buildTables', () => {
  it('live with password and package: plain catalogs without limits + a blob that opens', async () => {
    const built = await buildTables({
      catalogDir: withLocal,
      profile: BUILD_PROFILES.live,
      password: PASSWORD,
      load,
    });
    expect(built.catalogs.every((c) => c.requirements.length === 0)).toBe(true);
    expect(built.blob).not.toBe('');
    expect(built.message).toContain('verschlüsselt eingebettet');
    expect(built.message).not.toContain(PASSWORD);
    // nothing of the plain limits in what the page carries
    const page = JSON.stringify(built.catalogs) + built.blob;
    for (const row of TEST_CATALOG.requirements.slice(0, 5)) {
      expect(page).not.toContain(JSON.stringify(row));
    }
    expect(page).not.toContain(PASSWORD);
    const unlocked = await unlockTables(built.blob, PASSWORD);
    expect(unlocked.ok && unlocked.catalogs[0]?.requirements.length).toBe(
      TEST_CATALOG.requirements.length,
    );
  }, 30_000);

  it('live with the package but no password: no blob, no tables, no failure, clear message', async () => {
    const built = await buildTables({ catalogDir: withLocal, profile: BUILD_PROFILES.live, load });
    expect(built.blob).toBe('');
    expect(built.catalogs.every((c) => c.requirements.length === 0)).toBe(true);
    expect(built.message).toContain('ohne Grenzwerte gebaut');
    expect(built.message).toContain('SPORTABZEICHEN_PAKET_PASSWORT');
  });

  it('live without the package (with or without password): no blob', async () => {
    for (const password of [undefined, PASSWORD]) {
      const built = await buildTables({
        catalogDir: without,
        profile: BUILD_PROFILES.live,
        password,
        load,
      });
      expect(built.blob).toBe('');
      expect(built.message).toContain('ohne Grenzwerte gebaut');
    }
  });

  it('refuses a too short password (never a silent weak lock)', async () => {
    await expect(
      buildTables({ catalogDir: withLocal, profile: BUILD_PROFILES.live, password: 'kurz', load }),
    ).rejects.toThrow(/zu kurz/);
  });

  it('file and hosted keep plain tables as before, never a blob', async () => {
    for (const profile of [BUILD_PROFILES.file, BUILD_PROFILES.hosted]) {
      const built = await buildTables({ catalogDir: withLocal, profile, password: PASSWORD, load });
      expect(built.blob).toBe('');
      expect(built.catalogs[0]?.requirements.length).toBeGreaterThan(0);
    }
  });

  it('only the live profile carries an encrypted block, and never plain tables', () => {
    expect(BUILD_PROFILES.live.encryptedTables).toBe(true);
    expect(BUILD_PROFILES.live.localTables).toBe(false);
    for (const profile of [BUILD_PROFILES.file, BUILD_PROFILES.hosted]) {
      expect(profile.encryptedTables).toBe(false);
    }
  });
});

describe('checkNoLimits', () => {
  const page = (catalog: string, extra = '') =>
    `<script>const a={${catalog},spaz:{x:1}};${extra}</script>`;
  it('accepts catalogs without limits next to an opaque block', () => {
    const blob = JSON.stringify({ v: 1, ct: 'QUJD'.repeat(50) });
    expect(
      checkNoLimits(page('requirements:[]', `const b=${JSON.stringify(blob)};`)),
    ).toMatchObject({ ok: true });
  });
  it('fails on a catalog with limits, plain limit rows or inlined pictures', () => {
    expect(checkNoLimits(page('requirements:[{exerciseId:1}]'))).toMatchObject({ ok: false });
    expect(
      checkNoLimits('<script>x={requirements:[],spaz:{}};y={"requirements":[{"a":1}]}</script>'),
    ).toMatchObject({ ok: false });
    expect(checkNoLimits(page('requirements:[]', 'i="data:image/webp;base64,AAA"'))).toMatchObject({
      ok: false,
    });
    expect(checkNoLimits('<script>nothing</script>')).toMatchObject({ ok: false });
  });
});
