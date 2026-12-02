// Encrypts the local tables package (limits, classes, Ausführung) for the live build: AES-GCM with
// a key from the password (PBKDF2-SHA256), random salt and IV per build, WebCrypto only — no
// library. UI-free: the crypto object is injected (Node and browsers both have globalThis.crypto).
// The blob holds nothing of the plain text and never the password; a key check tells a wrong
// password from a damaged blob (the GCM tag alone cannot).

/** What WebCrypto of Node and browsers offers; tests may pass a stand-in. */
export type CryptoLike = Pick<Crypto, 'subtle' | 'getRandomValues'>;

export const BLOB_VERSION = 1;
/** OWASP 2023 value for PBKDF2-HMAC-SHA256; the build never writes less, the reader never accepts less. */
export const MIN_ITERATIONS = 600_000;
/** Upper bound the reader accepts, so a forged blob cannot stall the device. */
const MAX_ITERATIONS = 20_000_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const AAD = 'sportabzeichen-tabellen:v1';
const CHECK_LABEL = 'sportabzeichen-tabellen-pruefwert:v1';

export interface EncryptOptions {
  crypto?: CryptoLike;
  /** At least `MIN_ITERATIONS`. */
  iterations?: number;
}

export type DecryptFailure = 'empty-password' | 'wrong-password' | 'damaged' | 'unsupported';

export type DecryptResult =
  { ok: true; json: string } | { ok: false; reason: DecryptFailure; message: string };

const FAILURE_TEXT: Record<DecryptFailure, string> = {
  'empty-password': 'Bitte das Passwort eingeben.',
  'wrong-password': 'Das Passwort ist falsch.',
  damaged: 'Das Tabellenpaket in dieser Datei ist beschädigt – bitte die App neu laden.',
  unsupported:
    'Das Tabellenpaket hat ein unbekanntes Format – bitte die App auf die neue Version bringen.',
};

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const sym = (n: number): string => B64.charAt(n & 63);

function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    out += sym(n >> 18) + sym(n >> 12);
    out += i + 1 < bytes.length ? sym(n >> 6) : '=';
    out += i + 2 < bytes.length ? sym(n) : '=';
  }
  return out;
}

/** null for anything that is not canonical base64. */
function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  const pad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    let n = 0;
    for (let k = 0; k < 4; k += 1) {
      const ch = text.charAt(i + k);
      n = (n << 6) | (ch === '=' ? 0 : B64.indexOf(ch));
    }
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text);
}

async function deriveKey(
  crypto: CryptoLike,
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<{ key: CryptoKey; check: string }> {
  const base = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      base,
      256,
    ),
  );
  const label = utf8(CHECK_LABEL);
  const joined = new Uint8Array(label.length + bits.length);
  joined.set(label);
  joined.set(bits, label.length);
  const check = toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', joined)));
  const key = await crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, check };
}

/** The blob as text (JSON): version, parameters, key check, ciphertext — all base64, no plain text. */
export async function encryptPackage(
  json: string,
  password: string,
  options: EncryptOptions = {},
): Promise<string> {
  const crypto = options.crypto ?? globalThis.crypto;
  const iterations = options.iterations ?? MIN_ITERATIONS;
  if (password === '') throw new Error('Das Passwort für das Tabellenpaket ist leer.');
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS) {
    throw new Error(`Mindestens ${MIN_ITERATIONS} PBKDF2-Runden verlangt, nicht ${iterations}.`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const { key, check } = await deriveKey(crypto, password, salt, iterations);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8(AAD) },
    key,
    utf8(json),
  );
  return JSON.stringify({
    v: BLOB_VERSION,
    kdf: 'PBKDF2-SHA256',
    iter: iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    check,
    ct: toBase64(new Uint8Array(cipher)),
  });
}

function fail(reason: DecryptFailure): DecryptResult {
  return { ok: false, reason, message: FAILURE_TEXT[reason] };
}

/** Opens a blob made by `encryptPackage`; says why it could not (wrong password vs. damaged). */
export async function decryptPackage(
  blob: string,
  password: string,
  options: { crypto?: CryptoLike } = {},
): Promise<DecryptResult> {
  const crypto = options.crypto ?? globalThis.crypto;
  let raw: unknown;
  try {
    raw = JSON.parse(blob);
  } catch {
    return fail('damaged');
  }
  if (typeof raw !== 'object' || raw === null) return fail('damaged');
  const fields = raw as Record<string, unknown>;
  if (typeof fields.v === 'number' && fields.v !== BLOB_VERSION) return fail('unsupported');
  const { v, kdf, iter, salt, iv, check, ct } = fields;
  if (
    v !== BLOB_VERSION ||
    kdf !== 'PBKDF2-SHA256' ||
    typeof iter !== 'number' ||
    !Number.isInteger(iter) ||
    iter < MIN_ITERATIONS ||
    iter > MAX_ITERATIONS ||
    typeof salt !== 'string' ||
    typeof iv !== 'string' ||
    typeof check !== 'string' ||
    typeof ct !== 'string'
  ) {
    return fail('damaged');
  }
  const saltBytes = fromBase64(salt);
  const ivBytes = fromBase64(iv);
  const cipher = fromBase64(ct);
  if (
    saltBytes?.length !== SALT_BYTES ||
    ivBytes?.length !== IV_BYTES ||
    !cipher ||
    cipher.length < 16
  ) {
    return fail('damaged');
  }
  if (password === '') return fail('empty-password');
  try {
    const derived = await deriveKey(crypto, password, saltBytes, iter);
    if (derived.check !== check) return fail('wrong-password');
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes, additionalData: utf8(AAD) },
      derived.key,
      cipher,
    );
    return { ok: true, json: new TextDecoder('utf-8', { fatal: true }).decode(plain) };
  } catch {
    // the key check matched, so the password is right: the cipher text was changed
    return fail('damaged');
  }
}
