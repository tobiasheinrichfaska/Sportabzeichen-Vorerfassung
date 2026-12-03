// Removing a child, measurement or group and leaving a removal mark (Löschmarke) behind, so that a
// later merge with another device can offer the same removal there. Pure; shared by the reducer
// and the merge (which must not import the reducer).
import type { Removal, RemovalKind, Restoration, Workbook } from './types.ts';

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

/**
 * `a` is the same time as `b` or later, compared by value. A time that cannot be read cannot say
 * „newer“: against a readable one it counts as not before (a restoring then answers, nothing is
 * deleted on a guess); two unreadable ones compare as text.
 */
export function notBefore(a: string, b: string): boolean {
  const x = Date.parse(a);
  const y = Date.parse(b);
  if (Number.isNaN(x) && Number.isNaN(y)) return a >= b;
  return Number.isNaN(x) || Number.isNaN(y) ? true : x >= y;
}

type Stamped = { kind: RemovalKind; id: string; at: string };

/** The entry added once per kind and id; an existing one stays unless the new one is later. */
export function withLatest<T extends Stamped>(
  list: readonly T[] | undefined,
  entry: T,
): readonly T[] {
  const old = (list ?? []).find((e) => e.kind === entry.kind && e.id === entry.id);
  if (!old) return [...(list ?? []), entry];
  if (notBefore(old.at, entry.at)) return list ?? [];
  return (list ?? []).map((e) => (e === old ? entry : e));
}

/** The restorings, one per kind and id, the latest time kept. */
export function withRestoration(
  list: readonly Restoration[] | undefined,
  entry: Restoration,
): readonly Restoration[] {
  return withLatest(list, entry);
}

/** A removal mark is answered (done) when a restoring of it is not older than the mark. */
export const isRestoredSince = (
  restored: readonly Restoration[] | undefined,
  mark: Stamped,
): boolean =>
  (restored ?? []).some(
    (r) => r.kind === mark.kind && r.id === mark.id && notBefore(r.at, mark.at),
  );

/** The list as a workbook field: empty = no key (old files and tests stay as they were). */
export function withList<K extends 'removed' | 'restored' | 'aliases'>(
  state: Workbook,
  key: K,
  list: NonNullable<Workbook[K]>,
): Workbook {
  const { [key]: _old, ...rest } = state;
  void _old;
  return list.length === 0 ? (rest as Workbook) : ({ ...rest, [key]: list } as unknown as Workbook);
}

/** A fresh removal here replaces the restoring of the same thing: the newest decision counts. */
const withoutRestoration = (
  state: Workbook,
  kind: RemovalKind,
  ...ids: readonly string[]
): Workbook => {
  const rest = (state.restored ?? []).filter((r) => !(r.kind === kind && ids.includes(r.id)));
  return rest.length === (state.restored ?? []).length ? state : withList(state, 'restored', rest);
};

export const hasMark = (state: Workbook, kind: RemovalKind, id: string): boolean =>
  (state.removed ?? []).some((entry) => entry.kind === kind && entry.id === id);

/** The child with everything of theirs; an unknown child changes nothing (and leaves no mark). */
export function withoutAthlete(state: Workbook, athleteId: string, at: string): Workbook {
  if (!state.athletes.some((athlete) => athlete.id === athleteId)) return state;
  const other = (entry: { athleteId: string }) => entry.athleteId !== athleteId;
  // the ids other devices use for this child (remembered „dasselbe Kind“) get their own mark, so
  // the child cannot come back from there without a question once the alias row goes with it
  const aliasIds = (state.aliases ?? [])
    .filter((alias) => alias.athleteId === athleteId)
    .map((alias) => alias.id);
  const groupIds = state.groups
    .filter((group) => group.athleteIds.includes(athleteId))
    .map((group) => group.id);
  let removed = withMark(state.removed, { kind: 'athlete', id: athleteId, at, groupIds });
  for (const id of aliasIds) removed = withMark(removed, { kind: 'athlete', id, at, groupIds });
  const gone: Workbook = {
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
    removed,
  };
  // remembered „dasselbe Kind“ answers pointing at this child go with it
  const aliases = (state.aliases ?? []).filter((alias) => alias.athleteId !== athleteId);
  const kept =
    aliases.length === (state.aliases ?? []).length ? gone : withList(gone, 'aliases', aliases);
  return withoutRestoration(kept, 'athlete', athleteId, ...aliasIds);
}

/** The measurement, and a profile choice pointing at it. */
export function withoutMeasurement(state: Workbook, measurementId: string, at: string): Workbook {
  const found = state.measurements.find((m) => m.id === measurementId);
  if (!found) return state;
  return withoutRestoration(
    {
      ...state,
      measurements: state.measurements.filter((m) => m.id !== measurementId),
      profileChoices: state.profileChoices.filter((c) => c.measurementId !== measurementId),
      removed: withMark(state.removed, {
        kind: 'measurement',
        id: measurementId,
        at,
        athleteId: found.athleteId,
      }),
    },
    'measurement',
    measurementId,
  );
}

/** The group only; its children stay. */
export function withoutGroup(state: Workbook, groupId: string, at: string): Workbook {
  if (!state.groups.some((group) => group.id === groupId)) return state;
  return withoutRestoration(
    {
      ...state,
      groups: state.groups.filter((group) => group.id !== groupId),
      removed: withMark(state.removed, { kind: 'group', id: groupId, at }),
    },
    'group',
    groupId,
  );
}
