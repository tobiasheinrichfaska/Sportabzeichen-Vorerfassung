// „Prüfungstag“: the state of the devices of one exam day — kept apart from the workbook (so the
// file format and the merge stay untouched). Only numbers and names are kept, never data of the
// children (Tobias 2026-12: „Stand je Gerät“, always ask, never merge on its own). UI-free.

export type MergeSource = 'qr' | 'text' | 'datei';

export const SOURCE_NAMES: Record<MergeSource, string> = {
  qr: 'QR-Codes',
  text: 'Text',
  datei: 'Datei',
};

export const DEVICE_NAME_MAX = 30;
export const PENDING_MAX = 20;
export const PARTNERS_MAX = 30;

/** Counts of one workbook — numbers only. */
export interface Counts {
  children: number;
  measurements: number;
}

/** What one „Übernehmen“ on the page „Übertragen“ did. */
export interface MergeRecord {
  at: string;
  source: MergeSource;
  /** Of the received workbook. */
  incoming: Counts;
  /** Of the own workbook right after the merge. */
  here: Counts;
  /** How many children / measurements the merge added here. */
  added: Counts;
}

/** The last merge with one other device, as the user named it. */
export interface Partner extends MergeRecord {
  name: string;
  /** How many merges with this device so far. */
  merges: number;
}

export interface SessionState {
  version: 1;
  /** This device's name for the day (free text, no personal data). */
  deviceName: string;
  partners: readonly Partner[];
  /** Merges not yet assigned to a device. */
  pending: readonly (MergeRecord & { id: string })[];
}

export const EMPTY_SESSION: SessionState = {
  version: 1,
  deviceName: '',
  partners: [],
  pending: [],
};

/** A device name: trimmed, one line, 1–30 characters; null with the reason otherwise. */
export function checkDeviceName(
  raw: string,
): { ok: true; name: string } | { ok: false; error: string } {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name === '') return { ok: false, error: 'Bitte einen Gerätenamen eingeben.' };
  if (name.length > DEVICE_NAME_MAX)
    return { ok: false, error: `Der Name ist zu lang (höchstens ${DEVICE_NAME_MAX} Zeichen).` };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name))
    return { ok: false, error: 'Der Name enthält unzulässige Zeichen.' };
  return { ok: true, name };
}

export function setDeviceName(state: SessionState, name: string): SessionState {
  return { ...state, deviceName: name };
}

interface Sizes {
  athletes: { length: number };
  measurements: { length: number };
}

export function countsOf(workbook: Sizes): Counts {
  return { children: workbook.athletes.length, measurements: workbook.measurements.length };
}

/** The record of one merge from the workbooks before/after and the received one. */
export function mergeRecord(
  at: string,
  source: MergeSource,
  before: Sizes,
  after: Sizes,
  incoming: Sizes,
): MergeRecord {
  const b = countsOf(before);
  const a = countsOf(after);
  return {
    at,
    source,
    incoming: countsOf(incoming),
    here: a,
    added: {
      children: Math.max(0, a.children - b.children),
      measurements: Math.max(0, a.measurements - b.measurements),
    },
  };
}

/** Puts a new merge among the unassigned ones (the oldest go when too many). */
export function addPending(state: SessionState, record: MergeRecord, id: string): SessionState {
  const pending = [...state.pending, { ...record, id }].slice(-PENDING_MAX);
  return { ...state, pending };
}

export function dismissPending(state: SessionState, id: string): SessionState {
  return { ...state, pending: state.pending.filter((p) => p.id !== id) };
}

/**
 * Assigns an unassigned merge to a device name: the device's entry shows this merge (the newest
 * wins by time), its number of merges goes up. Unknown id or bad name: unchanged, with the reason.
 */
export function assignPending(
  state: SessionState,
  id: string,
  rawName: string,
): { ok: true; state: SessionState } | { ok: false; error: string } {
  const pending = state.pending.find((p) => p.id === id);
  if (!pending) return { ok: false, error: 'Diese Übernahme gibt es nicht mehr.' };
  const checked = checkDeviceName(rawName);
  if (!checked.ok) return checked;
  const known = state.partners.find((p) => p.name.toLowerCase() === checked.name.toLowerCase());
  if (!known && state.partners.length >= PARTNERS_MAX)
    return { ok: false, error: `Mehr als ${PARTNERS_MAX} Geräte sind nicht vorgesehen.` };
  const { id: _id, ...record } = pending;
  void _id;
  const merges = (known?.merges ?? 0) + 1;
  const newer = !known || !isLater(known.at, record.at);
  const entry: Partner = newer
    ? { ...record, name: known?.name ?? checked.name, merges }
    : { ...known, merges };
  const partners = known
    ? state.partners.map((p) => (p === known ? entry : p))
    : [...state.partners, entry];
  return {
    ok: true,
    state: { ...state, partners, pending: state.pending.filter((p) => p.id !== id) },
  };
}

/** `a` is later than `b` by value (an unreadable time never counts as later). */
function isLater(a: string, b: string): boolean {
  const x = Date.parse(a);
  const y = Date.parse(b);
  return !Number.isNaN(x) && !Number.isNaN(y) && x > y;
}

/** One entry per device name (any case): the newest merge shows, the merge counts add up. */
function uniquePartners(list: readonly Partner[]): Partner[] {
  const byName = new Map<string, Partner>();
  for (const p of list) {
    const key = p.name.toLowerCase();
    const known = byName.get(key);
    if (!known) {
      byName.set(key, p);
      continue;
    }
    const merges = known.merges + p.merges;
    byName.set(
      key,
      isLater(p.at, known.at) ? { ...p, name: known.name, merges } : { ...known, merges },
    );
  }
  return [...byName.values()];
}

export function removePartner(state: SessionState, name: string): SessionState {
  return { ...state, partners: state.partners.filter((p) => p.name !== name) };
}

/** A new day: devices and open merges go, this device's name stays. */
export function newDay(state: SessionState): SessionState {
  return { ...EMPTY_SESSION, deviceName: state.deviceName };
}

/**
 * Measurements here beyond what stood here right after the last merge with that device. Counts
 * only (no ids are kept): removals since then can hide some, so it reads „mindestens“.
 */
export function newSince(partner: Pick<Partner, 'here'>, now: Counts): Counts {
  return {
    children: Math.max(0, now.children - partner.here.children),
    measurements: Math.max(0, now.measurements - partner.here.measurements),
  };
}

export function counted(n: number, one: string, many: string): string {
  return `${n.toLocaleString('de-DE')} ${n === 1 ? one : many}`;
}

/** One line per device: when, how, how many it had, what is new here since. */
export function partnerLines(partner: Partner, now: Counts): string[] {
  const fresh = newSince(partner, now);
  const lines = [
    `Zuletzt abgeglichen: ${formatAt(partner.at)}, per ${SOURCE_NAMES[partner.source]} (${counted(partner.merges, 'Abgleich', 'Abgleiche')}).`,
    `Dort standen: ${counted(partner.incoming.children, 'Kind', 'Kinder')}, ${counted(partner.incoming.measurements, 'Messwert', 'Messwerte')}. Davon neu hier: ${counted(partner.added.children, 'Kind', 'Kinder')}, ${counted(partner.added.measurements, 'Messwert', 'Messwerte')}.`,
  ];
  lines.push(
    fresh.children === 0 && fresh.measurements === 0
      ? 'Seit dem Abgleich hier nichts Neues (nach der Zahl).'
      : `Seit dem Abgleich neu hier: mindestens ${counted(fresh.measurements, 'Messwert', 'Messwerte')}, ${counted(fresh.children, 'Kind', 'Kinder')} – das andere Gerät kennt sie noch nicht.`,
  );
  return lines;
}

/** „03.12.2026, 14:05“ in the device's time; an unreadable time is named. */
export function formatAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Zeit unbekannt';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ---- storage text ----------------------------------------------------------------------------

function isCounts(v: unknown): v is Counts {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Record<string, unknown>;
  return (
    Number.isInteger(c['children']) &&
    (c['children'] as number) >= 0 &&
    Number.isInteger(c['measurements']) &&
    (c['measurements'] as number) >= 0
  );
}

function isRecord(v: unknown): v is MergeRecord {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r['at'] === 'string' &&
    typeof r['source'] === 'string' &&
    Object.hasOwn(SOURCE_NAMES, r['source']) &&
    isCounts(r['incoming']) &&
    isCounts(r['here']) &&
    isCounts(r['added'])
  );
}

export function serializeSession(state: SessionState): string {
  return JSON.stringify(state);
}

/** Reads the stored text; anything unreadable gives an empty state (nothing of value is lost: it holds only a hint list). */
export function parseSession(text: string | null): SessionState {
  if (text === null) return EMPTY_SESSION;
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (raw['version'] !== 1) return EMPTY_SESSION;
    const name = typeof raw['deviceName'] === 'string' ? raw['deviceName'] : '';
    const partners = (Array.isArray(raw['partners']) ? raw['partners'] : []).filter(
      (p): p is Partner =>
        isRecord(p) &&
        typeof (p as unknown as Record<string, unknown>)['name'] === 'string' &&
        Number.isInteger((p as unknown as Record<string, unknown>)['merges']),
    );
    const pending = (Array.isArray(raw['pending']) ? raw['pending'] : []).filter(
      (p): p is MergeRecord & { id: string } =>
        isRecord(p) && typeof (p as unknown as Record<string, unknown>)['id'] === 'string',
    );
    return {
      version: 1,
      deviceName: checkDeviceName(name).ok ? name : '',
      partners: uniquePartners(partners).slice(0, PARTNERS_MAX),
      pending: pending
        .filter((p, i) => pending.findIndex((q) => q.id === p.id) === i)
        .slice(-PENDING_MAX),
    };
  } catch {
    return EMPTY_SESSION;
  }
}
