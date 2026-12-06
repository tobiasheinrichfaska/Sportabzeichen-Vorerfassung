// What the page „Übertragen“ shows and decides, as pure functions (UI-free): the QR loop's beat, the
// choice of what to send, the preview texts of a merge in plain German and the cautious default of
// every decision. Tobias' rules (2026-12): never merge on its own — a doubtful child, a removal,
// a restored record and another exam year are questions; unanswered, the cautious side counts
// (another child, keep, stays removed, no year confirmation).
import type {
  Kandidat,
  Konflikt,
  Loeschvorschlag,
  MergeDecisions,
  MergePlan,
  Side,
} from './merge.ts';
import type { Packed } from './transfer.ts';
import type { Athlete, Workbook } from './types.ts';

// ----- the QR loop -----------------------------------------------------------------------------

/** Time one code stays on screen. */
export const LOOP_MS = 1200;

/** The next code of the loop (wraps around); `step` −1 goes back. */
export function nextFrame(index: number, count: number, step: 1 | -1): number {
  if (count <= 0) return 0;
  return (((index + step) % count) + count) % count;
}

/** „3 von 6“ — what the receiver's „es fehlt …“ refers to. */
export const frameLabel = (index: number, count: number): string => `${index + 1} von ${count}`;

/** Longest text of one code: the standard, or a coarser one with more, bigger-moduled codes. */
export const CODE_SIZES = {
  normal: { chars: 640, label: 'Standard' },
  coarse: { chars: 360, label: 'Gröber (mehr Codes, leichter zu lesen)' },
} as const;
export type CodeSize = keyof typeof CODE_SIZES;

// ----- what to send ----------------------------------------------------------------------------

export type SendChoice = { all: true } | { all: false; groupIds: readonly string[] };

export const sendAll: SendChoice = { all: true };

/** The group added to or taken out of the choice; leaving none selected stays an empty choice. */
export function toggleSendGroup(choice: SendChoice, groupId: string): SendChoice {
  const ids = choice.all ? [] : choice.groupIds;
  return {
    all: false,
    groupIds: ids.includes(groupId) ? ids.filter((id) => id !== groupId) : [...ids, groupId],
  };
}

/** The group ids to pack (undefined = the whole workbook), or why nothing can be sent. */
export function sendPlan(
  workbook: Workbook,
  choice: SendChoice,
): { ok: true; groupIds: string[] | undefined; text: string } | { ok: false; message: string } {
  if (choice.all) {
    if (workbook.athletes.length === 0 && workbook.measurements.length === 0) {
      return { ok: false, message: 'Die Mappe ist noch leer – es gibt nichts zu senden.' };
    }
    return {
      ok: true,
      groupIds: undefined,
      text: `Ganze Mappe: ${counted(workbook.athletes.length, 'Kind', 'Kinder')}, ${counted(
        workbook.groups.length,
        'Gruppe',
        'Gruppen',
      )}, ${counted(workbook.measurements.length, 'Messwert', 'Messwerte')}.`,
    };
  }
  const known = workbook.groups.filter((g) => choice.groupIds.includes(g.id));
  if (known.length === 0) return { ok: false, message: 'Bitte mindestens eine Gruppe wählen.' };
  const members = new Set(known.flatMap((g) => g.athleteIds));
  const measurements = workbook.measurements.filter((m) => members.has(m.athleteId)).length;
  return {
    ok: true,
    groupIds: known.map((g) => g.id),
    text: `${counted(known.length, 'Gruppe', 'Gruppen')}: ${counted(
      members.size,
      'Kind',
      'Kinder',
    )}, ${counted(measurements, 'Messwert', 'Messwerte')}.`,
  };
}

/** „6 Codes · 3,2 KB (komprimiert)“ */
export function packedSummary(packed: Packed): string {
  const kb = (bytes: number) => `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${counted(packed.chunks.length, 'Code', 'Codes')} · ${kb(packed.sentBytes)}${
    packed.compressed ? ' (komprimiert)' : ''
  }`;
}

/** A name for the file of the transfer text, like the saved file's but readable as text. */
export const TRANSFER_SUFFIX = '.uebertragung.txt';

/** A file's content is a saved workbook (JSON) or a transfer text (Base64url). */
export const looksLikeWorkbookFile = (text: string): boolean => text.trimStart().startsWith('{');

// ----- the preview -----------------------------------------------------------------------------

export function counted(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const NEW_PARTS: readonly [keyof MergePlan['neu'], string, string][] = [
  ['kinder', 'Kind', 'Kinder'],
  ['messwerte', 'Messwert', 'Messwerte'],
  ['gruppen', 'Gruppe', 'Gruppen'],
  ['plaene', 'geplante Übung', 'geplante Übungen'],
  ['wertungen', 'Wertung', 'Wertungen'],
  ['profilwahl', 'Profilwahl', 'Profilwahlen'],
];

const list = (parts: string[]) => parts.join(', ');

/** „Neu: 2 Kinder, 5 Messwerte“ and „Schon vorhanden: …“ — only what is not zero. */
export function summaryLines(plan: MergePlan): string[] {
  const neu = NEW_PARTS.filter(([key]) => plan.neu[key].length > 0).map(([key, one, many]) =>
    counted(plan.neu[key].length, one, many),
  );
  const gleich = NEW_PARTS.filter(([key]) => plan.gleich[key] > 0).map(([key, one, many]) =>
    counted(plan.gleich[key], one, many),
  );
  return [
    neu.length > 0 ? `Neu: ${list(neu)}` : 'Neu: nichts',
    gleich.length > 0 ? `Schon vorhanden: ${list(gleich)}` : 'Schon vorhanden: nichts',
  ];
}

/** Nothing would change on its own: no new record, no question. */
export function isNothingToDo(plan: MergePlan): boolean {
  return (
    NEW_PARTS.every(([key]) => plan.neu[key].length === 0) &&
    plan.konflikte.length === 0 &&
    plan.kandidaten.length === 0 &&
    plan.loeschvorschlaege.length === 0 &&
    plan.wiederherstellungen.length === 0
  );
}

/** Children recognised from an earlier „dasselbe Kind“ — told, not asked again. */
export function recognizedLines(plan: MergePlan): string[] {
  return plan.erkannt.map(
    (e) =>
      `${e.bezeichnung} – als dasselbe Kind wie ${e.lokal} erkannt (so früher entschieden), keine neue Frage.`,
  );
}

export type Answer = 'offen' | 'ja' | 'nein';

/** Candidate child: undecided / the same as one local child / another child. */
export function childAnswer(decisions: MergeDecisions, kandidat: Kandidat): Answer {
  const choice = decisions.kinder?.[kandidat.eingehendId];
  if (choice === undefined) return 'offen';
  return choice === null ? 'nein' : 'ja';
}

export function groupAnswer(decisions: MergeDecisions, kandidat: Kandidat): Answer {
  const choice = decisions.gruppen?.[kandidat.eingehendId];
  if (choice === undefined) return 'offen';
  return choice === null ? 'nein' : 'ja';
}

/** The local id chosen for an incoming child (null = another child, undefined = not decided). */
export const chosenLocal = (decisions: MergeDecisions, kandidat: Kandidat) =>
  (kandidat.art === 'kind' ? decisions.kinder : decisions.gruppen)?.[kandidat.eingehendId];

/** The decisions with one candidate answered; `lokalId` null = another child / a group of its own. */
export function withCandidate(
  decisions: MergeDecisions,
  kandidat: Kandidat,
  lokalId: string | null,
): MergeDecisions {
  const key = kandidat.art === 'kind' ? 'kinder' : 'gruppen';
  const next: MergeDecisions = {
    ...decisions,
    [key]: { ...decisions[key], [kandidat.eingehendId]: lokalId },
  };
  if (kandidat.art !== 'kind') return next;
  // field choices belonged to the earlier answer — a changed answer starts them afresh
  const felder = Object.fromEntries(
    Object.entries(decisions.felder ?? {}).filter(
      ([k]) => !kandidat.lokalIds.some((id) => k.startsWith(`${id}:`)),
    ),
  );
  return { ...next, felder };
}

export function withField(
  decisions: MergeDecisions,
  schluessel: string,
  side: Side,
): MergeDecisions {
  return { ...decisions, felder: { ...decisions.felder, [schluessel]: side } };
}

export const sideOf = (decisions: MergeDecisions, konflikt: Konflikt): Side =>
  decisions.felder?.[konflikt.schluessel] ?? 'lokal';

export function withRemoval(
  decisions: MergeDecisions,
  vorschlag: Loeschvorschlag,
  remove: boolean,
): MergeDecisions {
  return { ...decisions, loeschen: { ...decisions.loeschen, [vorschlag.schluessel]: remove } };
}

export function withRestore(
  decisions: MergeDecisions,
  vorschlag: Loeschvorschlag,
  restore: boolean,
): MergeDecisions {
  return {
    ...decisions,
    wiederherstellen: { ...decisions.wiederherstellen, [vorschlag.schluessel]: restore },
  };
}

export const removeChosen = (decisions: MergeDecisions, v: Loeschvorschlag): boolean =>
  decisions.loeschen?.[v.schluessel] === true;
export const restoreChosen = (decisions: MergeDecisions, v: Loeschvorschlag): boolean =>
  decisions.wiederherstellen?.[v.schluessel] === true;

/** Questions still unanswered — they count as the cautious answer, which the page says out loud. */
export function openQuestions(plan: MergePlan, decisions: MergeDecisions): string[] {
  const out: string[] = [];
  for (const k of plan.kandidaten) {
    if (k.art === 'kind' && childAnswer(decisions, k) === 'offen') {
      out.push(
        `${k.bezeichnung}: noch nicht entschieden, ob es dasselbe Kind ist – gilt als anderes Kind.`,
      );
    }
    if (k.art === 'gruppe' && groupAnswer(decisions, k) === 'offen') {
      out.push(`Gruppe „${k.bezeichnung}“: noch nicht entschieden – bleibt eine eigene Gruppe.`);
    }
  }
  return out;
}

/** The year question: another year needs a ticked confirmation before „Übernehmen“. */
export const needsYearConfirmation = (plan: MergePlan): boolean =>
  plan.warnungen.some((w) => w.art === 'jahr');

/** Warnings other than the year (that one has its own confirmation). */
export const otherWarnings = (plan: MergePlan): string[] =>
  plan.warnungen.filter((w) => w.art !== 'jahr').map((w) => w.text);

export function canApply(plan: MergePlan, decisions: MergeDecisions): boolean {
  return !needsYearConfirmation(plan) || decisions.jahrBestaetigt === true;
}

// ----- naming things ---------------------------------------------------------------------------

const FIELD_NAMES: Readonly<Record<string, string>> = {
  stammdaten: 'Name, Jahrgang und Angaben',
  klassen: 'Behinderungsklassen',
  einwilligung: 'Einwilligung (Gesundheitsdaten)',
  schwimmnachweis: 'Schwimmnachweis',
  name: 'Name der Gruppe',
  zaehlendeWertung: 'Welche Entscheidung zählt (Ausgleichsbedingung / Klassenkombination)',
};

export const fieldName = (feld: string): string => FIELD_NAMES[feld] ?? feld;

/** The value of a conflict as the preview shows it (merge.ts hands it over as ` · ` joined parts). */
export function conflictValue(feld: string, raw: string): string {
  const parts = raw.split(' · ');
  const none = (v: string | undefined) => v === undefined || v === '–' || v === '' || v === 'null';
  switch (feld) {
    case 'einwilligung':
      return raw === 'true' ? 'liegt vor' : 'liegt nicht vor';
    case 'klassen': {
      const [track, classes, inactive] = parts;
      const bereich = track === 'mmb' ? 'MmB' : 'regulär';
      const own = none(classes) ? 'keine Klasse' : `Klasse ${classes}`;
      return none(inactive)
        ? `${bereich}, ${own}`
        : `${bereich}, ${own}, abgeschaltet: ${inactive}`;
    }
    case 'stammdaten': {
      const [name, year, sex, dsa, plz, city] = parts;
      const rest = [dsa, plz, city].filter((v) => !none(v));
      return [`${name}, Jahrgang ${year}, ${sex}`, ...rest].join(', ');
    }
    case 'schwimmnachweis': {
      const [year, way, first] = parts;
      const proof = none(year)
        ? 'kein Nachweis'
        : `Nachweis ${year}${none(way) ? '' : ` (${way})`}`;
      return `${proof}${first === 'true' ? ', erstmaliger Erwerb' : ''}`;
    }
    default:
      return raw;
  }
}

/** Why a conflict is not asked: the cautious side stays and is only shown. */
export function lockedReason(konflikt: Konflikt): string {
  if (konflikt.feld === 'einwilligung') {
    return 'Eine vorhandene Einwilligung wird nie durch „liegt nicht vor“ ersetzt – sie bleibt.';
  }
  return 'Bleibt, wie es hier ist – zur Ansicht.';
}

/** „Mia (2015)“ + where it is, for the question „Ist das dasselbe Kind?“. */
export function localChildText(workbook: Workbook, athleteId: string): string {
  const athlete: Athlete | undefined = workbook.athletes.find((a) => a.id === athleteId);
  if (!athlete) return athleteId;
  const groups = workbook.groups.filter((g) => g.athleteIds.includes(athleteId)).map((g) => g.name);
  const values = workbook.measurements.filter((m) => m.athleteId === athleteId).length;
  return `${athlete.firstName} (${athlete.birthYear}, ${athlete.sex})${
    groups.length > 0 ? ` in ${groups.map((g) => `„${g}“`).join(', ')}` : ''
  }, ${counted(values, 'Messwert', 'Messwerte')} hier`;
}

export function incomingChildText(plan: MergePlan, kandidat: Kandidat): string {
  const athlete = plan.eingehend.athletes.find((a) => a.id === kandidat.eingehendId);
  if (!athlete) return kandidat.bezeichnung;
  const values = plan.eingehend.measurements.filter((m) => m.athleteId === athlete.id).length;
  return `${athlete.firstName} (${athlete.birthYear}, ${athlete.sex}), ${counted(
    values,
    'Messwert',
    'Messwerte',
  )} dort`;
}

/** A removal proposal in words; a measurement is named by its child and exercise. */
export function proposalText(
  workbook: Workbook,
  vorschlag: Loeschvorschlag,
  exerciseName: (exerciseId: string) => string,
  incoming?: Workbook,
): string {
  if (vorschlag.kind !== 'measurement') return vorschlag.bezeichnung;
  const m =
    workbook.measurements.find((x) => x.id === vorschlag.id) ??
    incoming?.measurements.find((x) => x.id === vorschlag.id);
  if (!m) return vorschlag.bezeichnung;
  const owner =
    workbook.athletes.find((a) => a.id === m.athleteId) ??
    incoming?.athletes.find((a) => a.id === m.athleteId);
  return `Messwert ${exerciseName(m.exerciseId)}${owner ? ` von ${owner.firstName} (${owner.birthYear})` : ''}`;
}

/**
 * What agreeing to a removal takes with it, in words for the question: deleting a child also deletes
 * THIS device's values, plans and assessments of that child (the other device's removal knows
 * nothing of what was recorded here since). The default answer stays „Behalten“.
 */
export function removalConsequence(workbook: Workbook, vorschlag: Loeschvorschlag): string {
  if (vorschlag.kind === 'group') return ' – nur die Gruppe, die Kinder bleiben';
  if (vorschlag.kind !== 'athlete') return '';
  const mine = <T extends { athleteId: string }>(list: readonly T[]) =>
    list.filter((entry) => entry.athleteId === vorschlag.id).length;
  const parts = [
    [mine(workbook.measurements), 'Messwert', 'Messwerte'],
    [mine(workbook.plans), 'Plan', 'Pläne'],
    [mine(workbook.manualAssessments), 'Wertung von Hand', 'Wertungen von Hand'],
  ] as const;
  const named = parts.filter(([n]) => n > 0).map(([n, one, many]) => counted(n, one, many));
  return named.length === 0
    ? ' – hier gibt es zu diesem Kind keine Messwerte oder Pläne'
    : ` – mit allen Werten des Kindes: hier gehen ${named.join(', ')} mit verloren`;
}

/** The time of a removal for the question, „am 02.12.2026, 14:05“ (empty where unknown). */
export function removalTime(at: string): string {
  const date = new Date(at);
  if (at === '' || Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const time = date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `am ${day}, ${time}`;
}

// ----- after taking over -----------------------------------------------------------------------

/** What the merge changed, counted from the two workbooks (never from the plan: the real result). */
export function mergeResultLines(before: Workbook, after: Workbook): string[] {
  const diff = (n: number, one: string, many: string, sign: '+' | '−') =>
    n === 0 ? null : `${sign}${counted(Math.abs(n), one, many)}`;
  const parts = [
    ['Kinder', 'Kind', 'Kinder', after.athletes.length - before.athletes.length],
    ['Messwerte', 'Messwert', 'Messwerte', after.measurements.length - before.measurements.length],
    ['Gruppen', 'Gruppe', 'Gruppen', after.groups.length - before.groups.length],
  ] as const;
  const changes = parts
    .map(([, one, many, n]) => diff(n, one, many, n > 0 ? '+' : '−'))
    .filter((p): p is string => p !== null);
  const memberAdds = after.groups.reduce((sum, g) => {
    const old = before.groups.find((x) => x.id === g.id);
    return sum + (old ? g.athleteIds.filter((id) => !old.athleteIds.includes(id)).length : 0);
  }, 0);
  const lines = [
    changes.length > 0 ? `Übernommen: ${changes.join(', ')}.` : 'Es hat sich nichts geändert.',
  ];
  if (memberAdds > 0)
    lines.push(`${counted(memberAdds, 'Kind', 'Kinder')} in bestehende Gruppen aufgenommen.`);
  lines.push(
    `Jetzt in der Mappe: ${counted(after.athletes.length, 'Kind', 'Kinder')}, ${counted(
      after.groups.length,
      'Gruppe',
      'Gruppen',
    )}, ${counted(after.measurements.length, 'Messwert', 'Messwerte')}.`,
  );
  return lines;
}
