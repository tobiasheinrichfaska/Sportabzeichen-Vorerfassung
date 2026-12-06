// Endprofil (the examiner's choice of the counting attempt per child and Disziplingruppe,
// `Workbook.profileChoices`): which choices still fit. UI-free; the evaluation uses the same check,
// so the page and the evaluation never disagree about a choice.
import { exerciseById } from './catalog.ts';
import type { Catalog, ProfileChoice, Workbook } from './types.ts';

export type ChoiceProblem =
  'athleteMissing' | 'measurementMissing' | 'otherChild' | 'exerciseUnknown' | 'otherGroup';

export const CHOICE_PROBLEM_TEXT: Readonly<Record<ChoiceProblem, string>> = {
  athleteMissing: 'Das Kind gibt es nicht mehr.',
  measurementMissing: 'Den gewählten Messwert gibt es nicht mehr.',
  otherChild: 'Der gewählte Messwert gehört zu einem anderen Kind.',
  exerciseUnknown: 'Die Übung des gewählten Messwerts ist unbekannt.',
  otherGroup: 'Der gewählte Messwert gehört zu einer anderen Disziplingruppe.',
};

/** Why a choice no longer fits, or null when it does. */
export function choiceProblem(
  choice: ProfileChoice,
  workbook: Workbook,
  catalog: Catalog,
): ChoiceProblem | null {
  if (!workbook.athletes.some((athlete) => athlete.id === choice.athleteId)) {
    return 'athleteMissing';
  }
  const measurement = workbook.measurements.find((entry) => entry.id === choice.measurementId);
  if (!measurement) return 'measurementMissing';
  if (measurement.athleteId !== choice.athleteId) return 'otherChild';
  const exercise = exerciseById(catalog, measurement.exerciseId);
  if (!exercise) return 'exerciseUnknown';
  return exercise.group === choice.group ? null : 'otherGroup';
}

export interface InvalidChoice {
  choice: ProfileChoice;
  problem: ChoiceProblem;
  text: string;
}

/** Choices that no longer fit (value gone, other group …), in file order; never dropped silently. */
export function invalidChoices(
  workbook: Workbook,
  catalog: Catalog,
  athleteId?: string,
): InvalidChoice[] {
  const found: InvalidChoice[] = [];
  for (const choice of workbook.profileChoices) {
    if (athleteId !== undefined && choice.athleteId !== athleteId) continue;
    const problem = choiceProblem(choice, workbook, catalog);
    if (problem) found.push({ choice, problem, text: CHOICE_PROBLEM_TEXT[problem] });
  }
  return found;
}
