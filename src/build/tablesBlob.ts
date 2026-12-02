// Build step: decides what a build carries of the local tables (catalog/local/) and, for the live
// build, encrypts them. The password comes only from the environment variable
// SPORTABZEICHEN_PAKET_PASSWORT — never from the repository, never into a log or a file.
//
// - file / hosted (test): plain tables where catalog/local/ exists, as before (the test zone is
//   protected, the file is the user's own) — the smallest clean rule, no blob there.
// - live: never plain tables. With the password AND a local package: the catalogs with their
//   tables are encrypted into one blob and embedded; the page itself carries public catalogs only.
//   Without the password or without the package: no blob, no tables, a clear message — the build
//   does not fail.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { encryptTables } from '../logic/tablesPackage.ts';
import type { CryptoLike } from '../logic/tablesCrypto.ts';
import type { Catalog } from '../logic/types.ts';
import { loadCatalogs } from './catalogFiles.ts';
import type { BuildProfile } from './profiles.ts';

export const PASSWORD_VARIABLE = 'SPORTABZEICHEN_PAKET_PASSWORT';
export const MIN_PASSWORD_LENGTH = 12;
export const RECOMMENDED_PASSWORD_LENGTH = 20;

export interface BuiltTables {
  /** What goes into the page as plain catalogs. */
  catalogs: Catalog[];
  /** The encrypted block (JSON text) or '' when the build has none. */
  blob: string;
  /** One line for the build log (never contains the password). */
  message: string;
}

export interface TablesOptions {
  catalogDir: string;
  profile: Pick<BuildProfile, 'localTables' | 'encryptedTables'>;
  /** Value of the environment variable; undefined or '' = not set. */
  password?: string | undefined;
  load?: typeof loadCatalogs;
  crypto?: CryptoLike;
}

const hasLimits = (catalogs: readonly Catalog[]) =>
  catalogs.some((catalog) => catalog.requirements.length > 0);

function localPackageExists(catalogDir: string): boolean {
  const local = join(catalogDir, 'local');
  return (
    existsSync(local) && readdirSync(local).some((file) => file.endsWith('.requirements.json'))
  );
}

export async function buildTables(options: TablesOptions): Promise<BuiltTables> {
  const { catalogDir, profile, password } = options;
  const load = options.load ?? loadCatalogs;
  if (profile.localTables) {
    const catalogs = load(catalogDir, { localTables: true });
    return {
      catalogs,
      blob: '',
      message: hasLimits(catalogs)
        ? 'Tabellen: im Klartext enthalten (catalog/local/).'
        : 'Tabellen: ohne Grenzwerte gebaut (kein catalog/local/).',
    };
  }
  // the page never carries plain tables here, even where catalog/local/ exists
  const catalogs = load(catalogDir, { localTables: false });
  const none = (why: string): BuiltTables => ({
    catalogs,
    blob: '',
    message: `Tabellen: ohne Grenzwerte gebaut (${why}).`,
  });
  if (!profile.encryptedTables) return none('dieses Profil trägt keine Tabellen');
  const present = localPackageExists(catalogDir);
  if (!present && !password) return none('kein catalog/local/');
  if (present && !password) {
    return none(
      `catalog/local/ ist da, aber ${PASSWORD_VARIABLE} ist nicht gesetzt – NICHT verschlüsselt eingebettet`,
    );
  }
  if (!present) return none(`${PASSWORD_VARIABLE} ist gesetzt, aber es gibt kein catalog/local/`);
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `${PASSWORD_VARIABLE} ist zu kurz (mindestens ${MIN_PASSWORD_LENGTH} Zeichen, empfohlen ${RECOMMENDED_PASSWORD_LENGTH} oder mehr).`,
    );
  }
  const full = load(catalogDir, { localTables: true });
  if (!hasLimits(full)) return none('catalog/local/ enthält keine Grenzwerte');
  const blob = await encryptTables(
    full,
    password,
    options.crypto ? { crypto: options.crypto } : {},
  );
  const weak = password.length < RECOMMENDED_PASSWORD_LENGTH;
  return {
    catalogs,
    blob,
    message:
      `Tabellen: verschlüsselt eingebettet (AES-GCM, ${(blob.length / 1024).toFixed(0)} KB).` +
      (weak
        ? ` Hinweis: Passwort unter ${RECOMMENDED_PASSWORD_LENGTH} Zeichen – besser länger.`
        : ''),
  };
}
