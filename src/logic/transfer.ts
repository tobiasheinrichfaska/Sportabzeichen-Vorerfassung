// Transfer of a workbook (or of one group with its children) from device to device: a compact wire
// form, cut into frames that each fit a QR code, put together again in any order, checked, and read
// back through `parseWorkbook` like a saved file. UI-free; compression is injected (`Codec`), the
// QR code itself is `qr.ts`, the camera `io/qrScan.ts`.
//
// Layers (each with its own check, so a damaged or foreign piece is named, never half used):
//   workbook → wire object (tables, row numbers instead of long ids) → JSON → UTF-8 bytes
//   → [deflate-raw, flag in the header] → cut into frames → Base64url text per frame.
//
// Frame (binary, before Base64url):
//   0      magic 0xA7
//   1      frame version (FRAME_VERSION)
//   2      flags: bit 0 payload compressed, bit 1 only one group (kind 'group')
//   3–6    session id (u32) — the same in every frame of one run, so frames of two runs never mix
//   7–8    index (u16, from 0)
//   9–10   count (u16)
//   11–14  CRC-32 of the whole stored payload (every frame carries it)
//   15…    data
//   last 4 CRC-32 of everything before it (this frame)
import { parseWorkbook, type ParsedWorkbook } from './fileFormat.ts';
import { WORKBOOK_FORMAT, WORKBOOK_VERSION } from './types.ts';
import type {
  Athlete,
  Catalog,
  Level,
  ManualAssessment,
  Measurement,
  Workbook,
  GroupId,
  RemovalKind,
  ManualBasis,
} from './types.ts';

// ----- small helpers ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INDEX: Readonly<Record<string, number>> = Object.fromEntries(
  [...B64].map((char, index) => [char, index]),
);

export function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2];
    out += B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b !== undefined) out += B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c !== undefined) out += B64[c & 63];
  }
  return out;
}

/** null for anything that is not unpadded Base64url. */
export function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let at = 0;
  for (let i = 0; i < text.length; i += 4) {
    const v: number[] = [];
    for (let k = 0; k < 4 && i + k < text.length; k += 1) {
      const value = B64_INDEX[text[i + k] as string];
      if (value === undefined) return null;
      v.push(value);
    }
    out[at++] = ((v[0] as number) << 2) | ((v[1] as number) >> 4);
    if (v.length > 2) out[at++] = (((v[1] as number) & 15) << 4) | ((v[2] as number) >> 2);
    if (v.length > 3) out[at++] = (((v[2] as number) & 3) << 6) | (v[3] as number);
  }
  return out;
}

// ----- the wire form ---------------------------------------------------------------------------

/** Version of the wire object (inside the payload). Newer than this → the receiver says so. */
export const WIRE_VERSION = 1;
/** Version of the frame layout above. */
export const FRAME_VERSION = 1;

type Json = Record<string, unknown>;
type Row = unknown[];

/** Top-level keys the wire form knows; any other key of the workbook travels untouched in `x`. */
const KNOWN_KEYS = new Set([
  'format',
  'version',
  'year',
  'organisation',
  'athletes',
  'groups',
  'measurements',
  'manualAssessments',
  'profileChoices',
  'plans',
]);

const nul = <T>(value: T | undefined): T | null => (value === undefined ? null : value);

function trimmed(row: Row): Row {
  while (row.length > 0 && row[row.length - 1] === null) row.pop();
  return row;
}

/** The workbook as compact tables: athletes are referred to by row number, exercises by a table. */
export function toWire(workbook: Workbook): Json {
  const athleteRow = new Map(workbook.athletes.map((athlete, index) => [athlete.id, index]));
  const exercises: string[] = [];
  const exerciseRow = (id: string): number => {
    let index = exercises.indexOf(id);
    if (index < 0) index = exercises.push(id) - 1;
    return index;
  };
  const measurementRow = new Map(workbook.measurements.map((m, index) => [m.id, index]));
  const at = (id: string): number => athleteRow.get(id) ?? -1;

  const wire: Json = {
    w: WIRE_VERSION,
    v: workbook.version,
    y: workbook.year,
    o: [workbook.organisation.name, workbook.organisation.postalCode, workbook.organisation.city],
  };
  wire.a = workbook.athletes.map((a) =>
    trimmed([
      a.id,
      a.firstName,
      a.birthYear,
      a.sex,
      a.track === 'mmb' ? 1 : 0,
      [...a.classIds],
      [...a.inactiveClassIds],
      (a.consentOnFile ? 1 : 0) | (a.firstTime ? 2 : 0),
      nul(a.lastName),
      nul(a.dsaId),
      nul(a.postalCode),
      nul(a.city),
      nul(a.swimProofYear),
      nul(a.swimProofWay),
    ]),
  );
  wire.g = workbook.groups.map((g) => [g.id, g.name, g.athleteIds.map(at)]);
  wire.m = workbook.measurements.map((m) =>
    trimmed([
      m.id,
      at(m.athleteId),
      exerciseRow(m.exerciseId),
      m.value,
      nul(m.classId),
      nul(m.variant),
      nul(m.date),
    ]),
  );
  wire.s = workbook.manualAssessments.map((s) =>
    trimmed([
      s.id,
      at(s.athleteId),
      s.group,
      s.basis,
      s.condition,
      s.performance,
      s.setBy,
      s.level,
      nul(s.date),
    ]),
  );
  wire.c = workbook.profileChoices.map((c) => [
    at(c.athleteId),
    c.group,
    measurementRow.get(c.measurementId) ?? -1,
  ]);
  wire.p = workbook.plans.map((p) => [at(p.athleteId), exerciseRow(p.exerciseId)]);
  wire.e = exercises;

  const extra: Json = {};
  for (const [key, value] of Object.entries(workbook as unknown as Json)) {
    if (!KNOWN_KEYS.has(key)) extra[key] = value;
  }
  if (Object.keys(extra).length > 0) wire.x = extra;
  return wire;
}

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export type WireResult = { ok: true; workbook: Json } | { ok: false; errors: string[] };

/**
 * The wire object back to the workbook's own JSON shape (not yet checked against the catalog — that
 * is `parseWorkbook`'s job). Only what the table layout needs is checked here: shapes and row numbers.
 */
export function fromWire(wire: unknown): WireResult {
  const errors: string[] = [];
  const bad = (message: string) => {
    if (errors.length < 8) errors.push(message);
  };
  if (!isObj(wire)) return { ok: false, errors: ['Die Übertragung enthält keine Daten.'] };
  if (!isInt(wire.w) || wire.w < 1) return { ok: false, errors: ['Die Übertragung ist ungültig.'] };
  if (wire.w > WIRE_VERSION) {
    return {
      ok: false,
      errors: [
        'Die Übertragung stammt von einer neueren Version der App – bitte die App aktualisieren.',
      ],
    };
  }
  const table = (key: string): Row[] => {
    const value = wire[key];
    if (!Array.isArray(value) || !value.every((row) => Array.isArray(row))) {
      bad(`Tabelle „${key}“ fehlt oder ist ungültig.`);
      return [];
    }
    return value as Row[];
  };
  const org = wire.o;
  if (!Array.isArray(org) || org.length !== 3 || !org.every(isStr)) bad('Die Organisation fehlt.');
  const exerciseNames = wire.e;
  if (!Array.isArray(exerciseNames) || !exerciseNames.every(isStr)) bad('Übungstabelle ungültig.');
  const exercises = (Array.isArray(exerciseNames) ? exerciseNames : []) as string[];

  const athleteRows = table('a');
  const groupRows = table('g');
  const measurementRows = table('m');
  const assessmentRows = table('s');
  const choiceRows = table('c');
  const planRows = table('p');

  const athleteId = (index: unknown, where: string): string => {
    const row = isInt(index) ? athleteRows[index] : undefined;
    const id = row?.[0];
    if (!isStr(id)) {
      bad(`${where}: verweist auf eine Zeile Teilnehmende, die es nicht gibt.`);
      return '';
    }
    return id;
  };
  const exerciseId = (index: unknown, where: string): string => {
    const id = isInt(index) ? exercises[index] : undefined;
    if (id === undefined) {
      bad(`${where}: verweist auf eine Übung, die es in der Tabelle nicht gibt.`);
      return '';
    }
    return id;
  };
  const optional = (row: Row, index: number): unknown =>
    row[index] === null ? undefined : row[index];

  const athletes = athleteRows.map((row, i): Athlete => {
    const where = `Teilnehmende Zeile ${i + 1}`;
    const [id, firstName, birthYear, sex, track, classIds, inactive, flags] = row;
    if (!isStr(id) || !isStr(firstName) || !isInt(birthYear) || !isInt(flags))
      bad(`${where} ist ungültig.`);
    if (!Array.isArray(classIds) || !Array.isArray(inactive)) bad(`${where}: Klassen ungültig.`);
    const athlete: Json = {
      id,
      firstName,
      birthYear,
      sex,
      track: track === 1 ? 'mmb' : 'regular',
      classIds: Array.isArray(classIds) ? classIds : [],
      inactiveClassIds: Array.isArray(inactive) ? inactive : [],
      consentOnFile: isInt(flags) && (flags & 1) !== 0,
      firstTime: isInt(flags) && (flags & 2) !== 0,
    };
    const optionalKeys = [
      'lastName',
      'dsaId',
      'postalCode',
      'city',
      'swimProofYear',
      'swimProofWay',
    ];
    optionalKeys.forEach((key, k) => {
      const value = optional(row, 8 + k);
      if (value !== undefined) athlete[key] = value;
    });
    return athlete as unknown as Athlete;
  });

  const groups = groupRows.map((row, i) => {
    const where = `Gruppe Zeile ${i + 1}`;
    const members = Array.isArray(row[2]) ? row[2] : (bad(`${where}: Mitglieder ungültig.`), []);
    return { id: row[0], name: row[1], athleteIds: members.map((m) => athleteId(m, where)) };
  });

  const measurements = measurementRows.map((row, i) => {
    const where = `Messwert Zeile ${i + 1}`;
    const out: Json = {
      id: row[0],
      athleteId: athleteId(row[1], where),
      exerciseId: exerciseId(row[2], where),
      value: row[3],
    };
    for (const [key, k] of [
      ['classId', 4],
      ['variant', 5],
      ['date', 6],
    ] as const) {
      const value = optional(row, k);
      if (value !== undefined) out[key] = value;
    }
    return out as unknown as Measurement;
  });

  const assessments = assessmentRows.map((row, i) => {
    const where = `Ausgleich Zeile ${i + 1}`;
    const out: Json = {
      id: row[0],
      athleteId: athleteId(row[1], where),
      group: row[2] as GroupId,
      basis: row[3] as ManualBasis,
      condition: row[4],
      performance: row[5],
      setBy: row[6],
      level: (row[7] === undefined ? null : row[7]) as Level | null,
    };
    const date = optional(row, 8);
    if (date !== undefined) out.date = date;
    return out as unknown as ManualAssessment;
  });

  const choices = choiceRows.map((row, i) => {
    const where = `Profilwahl Zeile ${i + 1}`;
    const measurement = isInt(row[2]) ? measurementRows[row[2]] : undefined;
    if (!measurement || !isStr(measurement[0]))
      bad(`${where}: verweist auf einen Messwert, den es nicht gibt.`);
    return { athleteId: athleteId(row[0], where), group: row[1], measurementId: measurement?.[0] };
  });

  const plans = planRows.map((row, i) => {
    const where = `Plan Zeile ${i + 1}`;
    return { athleteId: athleteId(row[0], where), exerciseId: exerciseId(row[1], where) };
  });

  if (errors.length > 0) return { ok: false, errors };
  const organisation = org as string[];
  const extra = isObj(wire.x) ? wire.x : {};
  const workbook: Json = {
    ...extra,
    format: WORKBOOK_FORMAT,
    version: isInt(wire.v) ? wire.v : WORKBOOK_VERSION,
    year: wire.y,
    organisation: { name: organisation[0], postalCode: organisation[1], city: organisation[2] },
    athletes,
    groups,
    measurements,
    manualAssessments: assessments,
    profileChoices: choices,
    plans,
  };
  return { ok: true, workbook };
}

// ----- partial selection -----------------------------------------------------------------------

/** Only these groups with their children and everything that belongs to them. */
export function selectGroups(workbook: Workbook, groupIds: readonly string[]): Workbook {
  const wanted = new Set(groupIds);
  const groups = workbook.groups.filter((group) => wanted.has(group.id));
  if (groups.length !== wanted.size || groups.length === 0) {
    throw new RangeError('Mindestens eine ausgewählte Gruppe gibt es nicht.');
  }
  const members = new Set(groups.flatMap((group) => group.athleteIds));
  const athletes = workbook.athletes.filter((athlete) => members.has(athlete.id));
  const measurements = workbook.measurements.filter((m) => members.has(m.athleteId));
  // Removal marks travel only for what is actually sent: a mark about another group's child would
  // offer the receiver a deletion of something this transfer never mentioned.
  const sent: Record<RemovalKind, Set<string>> = {
    athlete: new Set(athletes.map((athlete) => athlete.id)),
    measurement: new Set(measurements.map((m) => m.id)),
    group: new Set(groups.map((group) => group.id)),
  };
  const selected: Workbook = {
    ...workbook,
    athletes,
    groups,
    measurements,
    manualAssessments: workbook.manualAssessments.filter((a) => members.has(a.athleteId)),
    profileChoices: workbook.profileChoices.filter((c) => members.has(c.athleteId)),
    plans: workbook.plans.filter((p) => members.has(p.athleteId)),
  };
  // Removal marks concern things that are gone, so they are matched by what they remember: a
  // removed child by the groups it was in, a removed measurement by whose it was (a mark without
  // that, from an older file, only travels with the whole workbook). Restorings concern things
  // that are here and follow what is sent.
  const goneChildren = new Set(
    (workbook.removed ?? [])
      .filter((r) => r.kind === 'athlete' && r.groupIds?.some((id) => wanted.has(id)))
      .map((r) => r.id),
  );
  const result: Workbook = { ...selected };
  if (workbook.removed) {
    result.removed = workbook.removed.filter((r) => {
      if (r.kind === 'athlete') return sent.athlete.has(r.id) || goneChildren.has(r.id);
      if (r.kind === 'group') return sent.group.has(r.id);
      return (
        sent.measurement.has(r.id) ||
        (r.athleteId !== undefined &&
          (sent.athlete.has(r.athleteId) || goneChildren.has(r.athleteId)))
      );
    });
  }
  if (workbook.restored) {
    result.restored = workbook.restored.filter((r) => sent[r.kind].has(r.id));
  }
  if (workbook.aliases) {
    result.aliases = workbook.aliases.filter((a) => sent.athlete.has(a.athleteId));
  }
  if (result.removed?.length === 0) delete result.removed;
  if (result.restored?.length === 0) delete result.restored;
  if (result.aliases?.length === 0) delete result.aliases;
  return result;
}

// ----- framing ---------------------------------------------------------------------------------

/** Compression, injected (`io/compress.ts`); null/undefined = send uncompressed. */
export interface Codec {
  deflate(bytes: Uint8Array): Promise<Uint8Array>;
  inflate(bytes: Uint8Array): Promise<Uint8Array>;
}

export type TransferKind = 'all' | 'group';

/** Hard ceiling for what a received transfer may unpack to (a deliberately tiny input can inflate to gigabytes). */
export const MAX_INFLATED_BYTES = 64 * 1024 * 1024;

export class TransferTooLargeError extends Error {
  constructor() {
    super('Die Übertragung ist entpackt zu groß.');
    this.name = 'TransferTooLargeError';
  }
}

const TOO_LARGE_TEXT = `Die Übertragung wäre entpackt größer als ${MAX_INFLATED_BYTES / (1024 * 1024)} MB – das ist keine gültige Übertragung dieser App und wurde nicht geöffnet.`;

const MAGIC = 0xa7;
const HEAD = 15;
const FLAG_COMPRESSED = 1;
const FLAG_GROUP = 2;

/** Text length of one frame (≈ bytes in the QR code). */
export const DEFAULT_CHUNK_CHARS = 640;

export interface PackOptions {
  /** Id of this run (u32): a receiver refuses frames of another run. Make it with `newSessionId`. */
  session: number;
  codec?: Codec | null;
  /** Largest text of one frame; the frame count follows. `Infinity` = one text for copy and paste. */
  chunkChars?: number;
  /** Only these groups with their children (default: the whole workbook). */
  groupIds?: readonly string[];
}

export interface Packed {
  session: number;
  kind: TransferKind;
  compressed: boolean;
  /** One Base64url text per frame, index order. */
  chunks: string[];
  /** Size of the JSON payload and of what is sent (after compression), bytes. */
  jsonBytes: number;
  sentBytes: number;
}

function frame(
  flags: number,
  session: number,
  index: number,
  count: number,
  payloadCrc: number,
  data: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(HEAD + data.length + 4);
  const view = new DataView(out.buffer);
  out[0] = MAGIC;
  out[1] = FRAME_VERSION;
  out[2] = flags;
  view.setUint32(3, session >>> 0);
  view.setUint16(7, index);
  view.setUint16(9, count);
  view.setUint32(11, payloadCrc);
  out.set(data, HEAD);
  view.setUint32(HEAD + data.length, crc32(out.subarray(0, HEAD + data.length)));
  return out;
}

export async function packWorkbook(workbook: Workbook, options: PackOptions): Promise<Packed> {
  const kind: TransferKind = options.groupIds ? 'group' : 'all';
  const source = options.groupIds ? selectGroups(workbook, options.groupIds) : workbook;
  const json = new TextEncoder().encode(JSON.stringify(toWire(source)));
  let payload: Uint8Array = json;
  let compressed = false;
  if (options.codec) {
    const squeezed = await options.codec.deflate(json);
    if (squeezed.length < json.length) {
      payload = squeezed;
      compressed = true;
    }
  }
  const flags = (compressed ? FLAG_COMPRESSED : 0) | (kind === 'group' ? FLAG_GROUP : 0);
  const chars = options.chunkChars ?? DEFAULT_CHUNK_CHARS;
  const perFrame = Number.isFinite(chars)
    ? Math.max(16, Math.floor((chars * 3) / 4) - HEAD - 4)
    : payload.length;
  const count = Math.max(1, Math.ceil(payload.length / perFrame));
  if (count > 0xffff) throw new RangeError('Zu viele Teile für eine Übertragung.');
  const payloadCrc = crc32(payload);
  const chunks: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const data = payload.subarray(index * perFrame, (index + 1) * perFrame);
    chunks.push(toBase64Url(frame(flags, options.session, index, count, payloadCrc, data)));
  }
  return {
    session: options.session >>> 0,
    kind,
    compressed,
    chunks,
    jsonBytes: json.length,
    sentBytes: payload.length,
  };
}

/** The whole transfer as one text for copy and paste. */
export async function packText(
  workbook: Workbook,
  options: Omit<PackOptions, 'chunkChars'>,
): Promise<string> {
  const packed = await packWorkbook(workbook, { ...options, chunkChars: Infinity });
  return packed.chunks[0] as string;
}

// ----- receiving -------------------------------------------------------------------------------

/** What has arrived so far (immutable: every `addChunk` returns a new one). */
export interface Receiver {
  readonly session: number | null;
  readonly count: number;
  readonly flags: number;
  readonly payloadCrc: number;
  readonly parts: ReadonlyMap<number, Uint8Array>;
}

export const emptyReceiver = (): Receiver => ({
  session: null,
  count: 0,
  flags: 0,
  payloadCrc: 0,
  parts: new Map(),
});

export type AddResult =
  | { status: 'new' | 'duplicate'; receiver: Receiver }
  | { status: 'rejected'; receiver: Receiver; message: string };

export function addChunk(receiver: Receiver, text: string): AddResult {
  const reject = (message: string): AddResult => ({ status: 'rejected', receiver, message });
  const bytes = fromBase64Url(text.trim());
  if (!bytes || bytes.length < HEAD + 4 || bytes[0] !== MAGIC) {
    return reject('Das ist kein Code dieser Übertragung.');
  }
  if ((bytes[1] as number) > FRAME_VERSION) {
    return reject(
      'Der Code stammt von einer neueren Version der App – bitte die App aktualisieren.',
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const body = bytes.length - 4;
  if (view.getUint32(body) !== crc32(bytes.subarray(0, body))) {
    return reject('Der Code ist beschädigt (Prüfsumme falsch) – bitte noch einmal scannen.');
  }
  const flags = bytes[2] as number;
  const session = view.getUint32(3);
  const index = view.getUint16(7);
  const count = view.getUint16(9);
  const payloadCrc = view.getUint32(11);
  if (count < 1 || index >= count) return reject('Der Code ist ungültig (Teilnummer).');
  if (receiver.session !== null) {
    if (session !== receiver.session) {
      return reject(
        'Der Code gehört zu einer anderen Übertragung (andere Sitzung) – er wurde nicht übernommen.',
      );
    }
    if (
      count !== receiver.count ||
      payloadCrc !== receiver.payloadCrc ||
      flags !== receiver.flags
    ) {
      return reject('Der Code passt nicht zu den bisherigen Teilen.');
    }
  }
  const data = bytes.slice(HEAD, body);
  const known = receiver.parts.get(index);
  if (known) {
    const same = known.length === data.length && known.every((byte, i) => byte === data[i]);
    return same
      ? { status: 'duplicate', receiver }
      : reject('Das Teil unterscheidet sich von dem schon empfangenen.');
  }
  const parts = new Map(receiver.parts);
  parts.set(index, data);
  return { status: 'new', receiver: { session, count, flags, payloadCrc, parts } };
}

export interface Progress {
  have: number;
  count: number;
  /** Missing parts, counted from 1 as the sender shows them. */
  missing: number[];
  complete: boolean;
  /** „4 von 6, es fehlt 2“ */
  text: string;
}

const MISSING_SHOWN = 8;

export function progress(receiver: Receiver): Progress {
  const { count } = receiver;
  const have = receiver.parts.size;
  if (receiver.session === null) {
    return { have: 0, count: 0, missing: [], complete: false, text: 'Noch nichts empfangen.' };
  }
  const missing: number[] = [];
  for (let i = 0; i < count; i += 1) if (!receiver.parts.has(i)) missing.push(i + 1);
  if (missing.length === 0) {
    return { have, count, missing, complete: true, text: `Alle ${count} Teile sind da.` };
  }
  const shown =
    missing.slice(0, MISSING_SHOWN).join(', ') + (missing.length > MISSING_SHOWN ? ' …' : '');
  const lack = missing.length === 1 ? `es fehlt ${shown}` : `es fehlen ${shown}`;
  return { have, count, missing, complete: false, text: `${have} von ${count}, ${lack}` };
}

export type TransferResult =
  | { ok: true; workbook: Workbook; kind: TransferKind; session: number }
  | { ok: false; errors: string[] };

/** Puts the parts together, checks them and reads the workbook like a saved file. */
export async function finishTransfer(
  receiver: Receiver,
  catalogs: readonly Catalog[],
  codec?: Codec | null,
): Promise<TransferResult> {
  const state = progress(receiver);
  if (!state.complete || receiver.session === null) {
    return { ok: false, errors: [`Es fehlen noch Teile (${state.text}).`] };
  }
  let total = 0;
  for (let i = 0; i < receiver.count; i += 1) total += (receiver.parts.get(i) as Uint8Array).length;
  const payload = new Uint8Array(total);
  let at = 0;
  for (let i = 0; i < receiver.count; i += 1) {
    const part = receiver.parts.get(i) as Uint8Array;
    payload.set(part, at);
    at += part.length;
  }
  if (crc32(payload) !== receiver.payloadCrc) {
    return {
      ok: false,
      errors: ['Die Teile ergeben zusammen keine gültige Übertragung (Prüfsumme falsch).'],
    };
  }
  let json: Uint8Array = payload;
  if ((receiver.flags & FLAG_COMPRESSED) !== 0) {
    if (!codec) {
      return {
        ok: false,
        errors: ['Dieser Browser kann die komprimierte Übertragung nicht entpacken.'],
      };
    }
    try {
      json = await codec.inflate(payload);
    } catch (error) {
      if (error instanceof TransferTooLargeError) return { ok: false, errors: [TOO_LARGE_TEXT] };
      return { ok: false, errors: ['Die Übertragung ließ sich nicht entpacken.'] };
    }
    if (json.length > MAX_INFLATED_BYTES) return { ok: false, errors: [TOO_LARGE_TEXT] };
  }
  let wire: unknown;
  try {
    wire = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  } catch {
    return { ok: false, errors: ['Die Übertragung enthält keine lesbaren Daten.'] };
  }
  const read = fromWire(wire);
  if (!read.ok) return read;
  const parsed: ParsedWorkbook = parseWorkbook(JSON.stringify(read.workbook), catalogs);
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    workbook: parsed.workbook,
    kind: (receiver.flags & FLAG_GROUP) !== 0 ? 'group' : 'all',
    session: receiver.session,
  };
}

/** All parts as pasted text (separated by blanks or lines) — also the single text of `packText`. */
export async function readTransferText(
  text: string,
  catalogs: readonly Catalog[],
  codec?: Codec | null,
): Promise<TransferResult> {
  let receiver = emptyReceiver();
  const pieces = text.split(/\s+/).filter((piece) => piece !== '');
  if (pieces.length === 0) return { ok: false, errors: ['Es wurde nichts eingefügt.'] };
  for (const piece of pieces) {
    const added = addChunk(receiver, piece);
    if (added.status === 'rejected') return { ok: false, errors: [added.message] };
    receiver = added.receiver;
  }
  return finishTransfer(receiver, catalogs, codec);
}
