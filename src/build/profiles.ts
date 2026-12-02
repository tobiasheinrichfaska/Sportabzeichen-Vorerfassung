// What each build produces and may do (pattern of TKD-Trainerbuch). Both stay without any network
// from the page: the plain file runs from file://; the hosted app (Tobias 2026-11-10: „komplett zum
// standalone-Betrieb“) is installed to the home screen and starts offline through its service worker.
import type { CspOptions } from './csp.ts';

export interface BuildProfile {
  readonly outDir: string;
  /** Files copied next to the page (service worker, manifest, icons); false = single file only. */
  readonly publicDir: string | false;
  readonly csp: CspOptions;
  /** The page links its manifest and registers the service worker. */
  readonly hosted: boolean;
  /** Where the build goes: a file on the device, the test zone for testers, or a live version. */
  readonly stage: 'file' | 'test' | 'live';
  /**
   * Footer link „Tester einladen“ (Tobias 2026-11-15): the login script of the test zone (repo
   * Testumgebung) makes a one-time invitation there. Only a test build carries it, never a live one.
   */
  readonly testerInvite: string | false;
  /**
   * The DOSB/DBS tables, texts and pictures of `catalog/local/` go into the build. The live build
   * never takes them (rights of DOSB/DBS, clarified first), even where the folder exists.
   */
  readonly localTables: boolean;
  /**
   * The local tables go into the page as one AES-GCM encrypted block, unlocked in the app with a
   * password (src/build/tablesBlob.ts). Only where `localTables` is false: plain and encrypted
   * never come together.
   */
  readonly encryptedTables: boolean;
}

export const BUILD_PROFILES = {
  file: {
    outDir: 'dist',
    publicDir: false,
    csp: { serviceWorker: false, manifest: false },
    hosted: false,
    stage: 'file',
    testerInvite: false,
    localTables: true,
    encryptedTables: false,
  },
  hosted: {
    outDir: 'dist-hosted',
    publicDir: 'hosted-public',
    csp: { serviceWorker: true, manifest: true },
    hosted: true,
    stage: 'test',
    testerInvite: '/_zugang/einladen',
    localTables: true,
    encryptedTables: false,
  },
  // Public version (published from branch `main`): as hosted, but without the tester invitation
  // and without plain local tables (they come only as an encrypted block, with the password).
  live: {
    outDir: 'dist-live',
    publicDir: 'hosted-public',
    csp: { serviceWorker: true, manifest: true },
    hosted: true,
    stage: 'live',
    testerInvite: false,
    localTables: false,
    encryptedTables: true,
  },
} as const satisfies Record<string, BuildProfile>;

export function profileFor(mode: string): BuildProfile {
  if (mode === 'hosted') return BUILD_PROFILES.hosted;
  if (mode === 'live') return BUILD_PROFILES.live;
  return BUILD_PROFILES.file;
}

/** Tags the hosted page needs in its head: manifest (sent with the login), home-screen name, icon. */
export const HOSTED_HEAD = [
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-title" content="Sportabzeichen" />',
  '<meta name="theme-color" content="#1f4e9c" />',
  // Behind the tester login the manifest is only fetched with credentials
  '<link rel="manifest" href="manifest.json" crossorigin="use-credentials" />',
  '<link rel="apple-touch-icon" href="apple-touch-icon.png" />',
].join('\n    ');
