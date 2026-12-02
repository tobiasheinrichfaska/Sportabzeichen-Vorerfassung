// What the encrypted block carries and how the app uses it: the assembled catalogs WITH their
// local tables (limits, classes, Ausführung). Built by the build (src/build/tablesBlob.ts), opened
// in the app after the password; the result lives in memory only.
import { validateCatalog } from './catalog.ts';
import { decryptPackage, encryptPackage, type CryptoLike } from './tablesCrypto.ts';
import type { Catalog } from './types.ts';

const PAYLOAD_VERSION = 1;

/** The payload as text, ready to encrypt. */
export function packTables(catalogs: readonly Catalog[]): string {
  return JSON.stringify({ version: PAYLOAD_VERSION, catalogs });
}

export type UnpackResult = { ok: true; catalogs: Catalog[] } | { ok: false; errors: string[] };

/** Reads a payload and checks every catalog like the build does; never returns a half-checked one. */
export function unpackTables(json: string): UnpackResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, errors: ['Das Tabellenpaket ist nicht lesbar.'] };
  }
  const payload = raw as { version?: unknown; catalogs?: unknown } | null;
  if (payload?.version !== PAYLOAD_VERSION || !Array.isArray(payload.catalogs)) {
    return { ok: false, errors: ['Das Tabellenpaket hat ein unbekanntes Format.'] };
  }
  const errors: string[] = [];
  const catalogs: Catalog[] = [];
  for (const entry of payload.catalogs as Partial<Catalog>[]) {
    if (
      typeof entry?.validFrom !== 'number' ||
      !Array.isArray(entry.exercises) ||
      !Array.isArray(entry.classes) ||
      !Array.isArray(entry.requirements)
    ) {
      errors.push('Ein Leistungskatalog im Tabellenpaket ist unvollständig.');
      continue;
    }
    const catalog = entry as Catalog;
    errors.push(
      ...validateCatalog(catalog).map((issue) => `Katalog ${catalog.validFrom}: ${issue.message}`),
    );
    catalogs.push(catalog);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, catalogs };
}

/** The unlocked catalogs replace the built-in ones of the same „gültig ab“ year. */
export function mergeCatalogs(base: readonly Catalog[], unlocked: readonly Catalog[]): Catalog[] {
  const years = new Set(unlocked.map((catalog) => catalog.validFrom));
  return [...base.filter((catalog) => !years.has(catalog.validFrom)), ...unlocked].sort(
    (a, b) => a.validFrom - b.validFrom,
  );
}

export async function encryptTables(
  catalogs: readonly Catalog[],
  password: string,
  options: { crypto?: CryptoLike; iterations?: number } = {},
): Promise<string> {
  return encryptPackage(packTables(catalogs), password, options);
}

export type UnlockResult =
  { ok: true; catalogs: Catalog[] } | { ok: false; message: string; errors: string[] };

/** Password → the catalogs with tables, or a clear reason. */
export async function unlockTables(
  blob: string,
  password: string,
  options: { crypto?: CryptoLike } = {},
): Promise<UnlockResult> {
  const opened = await decryptPackage(blob, password, options);
  if (!opened.ok) return { ok: false, message: opened.message, errors: [] };
  const unpacked = unpackTables(opened.json);
  if (!unpacked.ok) {
    return {
      ok: false,
      message: 'Das Tabellenpaket ist entschlüsselt, aber fehlerhaft und wird nicht verwendet.',
      errors: unpacked.errors,
    };
  }
  return { ok: true, catalogs: unpacked.catalogs };
}
