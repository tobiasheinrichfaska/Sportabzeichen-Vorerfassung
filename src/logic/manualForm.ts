// Form for a manual decision of one Disziplingruppe (Einstufung Stufe 2, Tobias 2026-12-03:
// „Ausgleichsbedingung bauen“): create, show, change and delete a ManualAssessment. Pure: ids and
// the date come from the caller. The level is the examiner's — nothing here judges a condition or
// a performance, and nothing forbids a combination.
import { isIsoDate } from './age.ts';
import { GROUPS } from './reference.ts';
import type { Athlete, GroupId, Level, ManualAssessment, ManualBasis, Workbook } from './types.ts';

export const MAX_CONDITION = 500;
export const MAX_PERFORMANCE = 300;
export const MAX_SET_BY = 80;

/** The notice shown with every form and every entry (platform: only with the final result). */
export const MANUAL_PAPER_NOTICE =
  'Ergebnis nur auf der Papierkarte – die Plattform nimmt Ausgleichsbedingungen nur mit dem Endergebnis auf.';

export const MANUAL_BASES: readonly { id: ManualBasis; label: string; hint: string }[] = [
  {
    id: 'compensation',
    label: 'Ausgleichsbedingung',
    hint: 'Eine andere Bedingung ersetzt die Anforderung (DBS-Handbuch 4.8).',
  },
  {
    id: 'combinedClasses',
    label: 'Klassenkombination',
    hint: 'Mehrere Behinderungsklassen zusammen, das Ergebnis legt der Prüfer fest.',
  },
];

/** What the form holds — text as typed; `level` null means „Entscheidung offen“. */
export interface ManualInput {
  basis: ManualBasis | null;
  condition: string;
  performance: string;
  setBy: string;
  level: Level | null;
}

export interface ManualValues {
  basis: ManualBasis;
  condition: string;
  performance: string;
  setBy: string;
  level: Level | null;
}

export type ManualCheck = { ok: true; value: ManualValues } | { ok: false; errors: string[] };

export const emptyManualInput = (): ManualInput => ({
  basis: null,
  condition: '',
  performance: '',
  setBy: '',
  level: null,
});

export function inputOfManual(assessment: ManualAssessment): ManualInput {
  const { basis, condition, performance, setBy, level } = assessment;
  return { basis, condition, performance, setBy, level };
}

const squeeze = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Every reason the entry cannot be taken, in the order of the fields. */
export function checkManual(input: ManualInput): ManualCheck {
  const errors: string[] = [];
  const condition = squeeze(input.condition);
  const performance = squeeze(input.performance);
  const setBy = squeeze(input.setBy);
  if (input.basis === null) errors.push('Art wählen: Ausgleichsbedingung oder Klassenkombination.');
  if (condition === '') errors.push('Bedingung fehlt (was wurde festgelegt?).');
  else if (condition.length > MAX_CONDITION) {
    errors.push(`Bedingung zu lang (höchstens ${MAX_CONDITION} Zeichen).`);
  }
  if (performance.length > MAX_PERFORMANCE) {
    errors.push(`Leistung zu lang (höchstens ${MAX_PERFORMANCE} Zeichen).`);
  }
  if (input.level !== null && performance === '') {
    errors.push('Leistung fehlt – ohne Leistung bleibt die Entscheidung offen (Stufe „offen“).');
  }
  if (setBy === '') errors.push('„Festgelegt von“ fehlt (Prüfer*in oder Arzt/Ärztin).');
  else if (setBy.length > MAX_SET_BY) {
    errors.push(`„Festgelegt von“ zu lang (höchstens ${MAX_SET_BY} Zeichen).`);
  }
  if (errors.length > 0 || input.basis === null) return { ok: false, errors };
  return {
    ok: true,
    value: { basis: input.basis, condition, performance, setBy, level: input.level },
  };
}

/** A new entry; `date` is the day it is made (ISO), left out when it is not one. */
export function newManualAssessment(
  values: ManualValues,
  athleteId: string,
  group: GroupId,
  id: string,
  date: string,
): ManualAssessment {
  return { id, athleteId, group, ...values, ...(isIsoDate(date) ? { date } : {}) };
}

/** The same entry with the form's values; child, group, id and date stay. */
export function changedManualAssessment(
  assessment: ManualAssessment,
  values: ManualValues,
): ManualAssessment {
  return { ...assessment, ...values };
}

/** The entries of one child in one Disziplingruppe (normally none or one). */
export function assessmentsOf(
  workbook: Pick<Workbook, 'manualAssessments'>,
  athleteId: string,
  group: GroupId,
): ManualAssessment[] {
  return workbook.manualAssessments.filter(
    (entry) => entry.athleteId === athleteId && entry.group === group,
  );
}

/**
 * What the page offers for a child and a group. A manual decision is a rule of the MmB track
 * (DBS); the evaluation does not look at the track, so an entry that exists for a regular child
 * stays visible and can be changed or deleted — but a new one is not offered there.
 *  - `new`: no entry yet, the form can create one (MmB);
 *  - `existing`: show the entries (a second one is not offered — the evaluation takes the last);
 *  - `none`: nothing.
 */
export function manualOffer(
  athlete: Pick<Athlete, 'id' | 'track'>,
  workbook: Pick<Workbook, 'manualAssessments'>,
  group: GroupId,
): 'new' | 'existing' | 'none' {
  if (assessmentsOf(workbook, athlete.id, group).length > 0) return 'existing';
  return athlete.track === 'mmb' ? 'new' : 'none';
}

const LEVEL_WORD: Record<Level, string> = { bronze: 'Bronze', silver: 'Silber', gold: 'Gold' };

/** The entry in words, one line per part, for the display. */
export function manualLines(assessment: ManualAssessment): string[] {
  const basis = MANUAL_BASES.find((entry) => entry.id === assessment.basis)?.label ?? '';
  return [
    `Art: ${basis}`,
    `Bedingung: ${assessment.condition}`,
    `Leistung: ${assessment.performance === '' ? '–' : assessment.performance}`,
    `Festgelegt von: ${assessment.setBy}`,
    assessment.level ? `Stufe: ${LEVEL_WORD[assessment.level]}` : 'Entscheidung offen',
  ];
}

export const groupName = (id: GroupId): string =>
  GROUPS.find((entry) => entry.id === id)?.label ?? id;
