// Removing a child, measurement or group and leaving a removal mark (Löschmarke) behind, so that a
// later merge with another device can offer the same removal there. Pure; shared by the reducer
// and the merge (which must not import the reducer).
import type { Removal, RemovalKind, Workbook } from './types.ts';

/** The mark added once per kind and id; an existing mark stays as it is. */
export function withMark(
  removed: readonly Removal[] | undefined,
  mark: Removal,
): readonly Removal[] {
  const list = removed ?? [];
  return list.some((entry) => entry.kind === mark.kind && entry.id === mark.id)
    ? list
    : [...list, mark];
}

export const hasMark = (state: Workbook, kind: RemovalKind, id: string): boolean =>
  (state.removed ?? []).some((entry) => entry.kind === kind && entry.id === id);

/** The child with everything of theirs; an unknown child changes nothing (and leaves no mark). */
export function withoutAthlete(state: Workbook, athleteId: string, at: string): Workbook {
  if (!state.athletes.some((athlete) => athlete.id === athleteId)) return state;
  const other = (entry: { athleteId: string }) => entry.athleteId !== athleteId;
  return {
    ...state,
    athletes: state.athletes.filter((athlete) => athlete.id !== athleteId),
    groups: state.groups.map((group) => ({
      ...group,
      athleteIds: group.athleteIds.filter((id) => id !== athleteId),
    })),
    measurements: state.measurements.filter(other),
    manualAssessments: state.manualAssessments.filter(other),
    profileChoices: state.profileChoices.filter(other),
    plans: state.plans.filter(other),
    removed: withMark(state.removed, { kind: 'athlete', id: athleteId, at }),
  };
}

/** The measurement, and a profile choice pointing at it. */
export function withoutMeasurement(state: Workbook, measurementId: string, at: string): Workbook {
  if (!state.measurements.some((m) => m.id === measurementId)) return state;
  return {
    ...state,
    measurements: state.measurements.filter((m) => m.id !== measurementId),
    profileChoices: state.profileChoices.filter((c) => c.measurementId !== measurementId),
    removed: withMark(state.removed, { kind: 'measurement', id: measurementId, at }),
  };
}

/** The group only; its children stay. */
export function withoutGroup(state: Workbook, groupId: string, at: string): Workbook {
  if (!state.groups.some((group) => group.id === groupId)) return state;
  return {
    ...state,
    groups: state.groups.filter((group) => group.id !== groupId),
    removed: withMark(state.removed, { kind: 'group', id: groupId, at }),
  };
}
