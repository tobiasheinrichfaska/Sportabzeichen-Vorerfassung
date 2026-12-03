// State transitions of the workbook. Pure: every action returns a new workbook; ids are created by
// the caller. Removing an athlete cascades to everything that belongs to them; removing a
// measurement drops a profile choice pointing at it.
import type {
  Athlete,
  AthleteGroup,
  GroupId,
  ManualAssessment,
  Measurement,
  Organisation,
  Workbook,
} from './types.ts';
import { WORKBOOK_FORMAT, WORKBOOK_VERSION } from './types.ts';
import { applyMerge, type MergeDecisions, type MergePlan } from './merge.ts';
import { withoutAthlete, withoutGroup, withoutMeasurement } from './removal.ts';
import { withClassToggled } from './classes.ts';

export function emptyWorkbook(year: number): Workbook {
  return {
    format: WORKBOOK_FORMAT,
    version: WORKBOOK_VERSION,
    year,
    organisation: { name: '', postalCode: '', city: '' },
    athletes: [],
    groups: [],
    measurements: [],
    manualAssessments: [],
    profileChoices: [],
    plans: [],
  };
}

export type WorkbookAction =
  | { type: 'setYear'; year: number }
  | { type: 'setOrganisation'; organisation: Organisation }
  | { type: 'addAthlete'; athlete: Athlete }
  /** A child entered on the page „Kinder“: added and put into the group shown there. */
  | { type: 'addChildToGroup'; athlete: Athlete; groupId: string }
  | { type: 'updateAthlete'; athlete: Athlete }
  /** `at` (ISO date-time of the removal, required) goes into the removal mark. */
  | { type: 'removeAthlete'; athleteId: string; at: string }
  | { type: 'addGroup'; group: AthleteGroup }
  | { type: 'updateGroup'; group: AthleteGroup }
  | { type: 'removeGroup'; groupId: string; at: string }
  /** The group and its children that are in no other group, with everything of theirs. */
  | { type: 'removeGroupWithChildren'; groupId: string; at: string }
  | { type: 'addMeasurement'; measurement: Measurement }
  | { type: 'removeMeasurement'; measurementId: string; at: string }
  | { type: 'addManualAssessment'; assessment: ManualAssessment }
  | { type: 'updateManualAssessment'; assessment: ManualAssessment }
  | { type: 'removeManualAssessment'; assessmentId: string }
  /** measurementId null removes the choice: the best result counts again. */
  | { type: 'setProfileChoice'; athleteId: string; group: GroupId; measurementId: string | null }
  /** The child will do the exercise — or no longer (a second toggle takes the plan back). */
  | { type: 'togglePlan'; athleteId: string; exerciseId: string }
  /**
   * Several children at once do the exercise, or no longer (page „Planen“: „Alle, die können“ /
   * „Keins“). Unknown children are skipped, a plan is never doubled.
   */
  | { type: 'setPlans'; athleteIds: readonly string[]; exerciseId: string; planned: boolean }
  /**
   * The examiner uses a possible class of the child or no longer (and again). An unknown child or a
   * class the child does not have changes nothing.
   */
  | { type: 'toggleClassActive'; athleteId: string; classId: string }
  | { type: 'replace'; workbook: Workbook }
  /** Takes another device's workbook in as decided (see merge.ts); a refused merge changes nothing. */
  | { type: 'merge'; plan: MergePlan; decisions: MergeDecisions };

/**
 * Deactivated classes stay a subset of the possible ones; regular athletes have none. A swim-proof
 * way never stays without its year.
 */
function normalizeClasses(athlete: Athlete): Athlete {
  const classIds = athlete.track === 'mmb' ? athlete.classIds : [];
  const inactiveClassIds = athlete.inactiveClassIds.filter((id) => classIds.includes(id));
  const normalized = { ...athlete, classIds, inactiveClassIds };
  if (normalized.swimProofYear === undefined) delete normalized.swimProofWay;
  return normalized;
}

/** A measurement keeps its value but loses a class the athlete no longer has. */
function dropStaleClass(measurement: Measurement, athlete: Athlete): Measurement {
  if (measurement.athleteId !== athlete.id || measurement.classId === undefined) return measurement;
  if (athlete.classIds.includes(measurement.classId)) return measurement;
  const copy = { ...measurement };
  delete copy.classId;
  return copy;
}

const hasId = (entries: readonly { id: string }[], id: string) =>
  entries.some((entry) => entry.id === id);

/** A group may only name children that exist (parseWorkbook refuses the whole file otherwise). */
const knowsAll = (state: Workbook, ids: readonly string[]) =>
  ids.every((id) => hasId(state.athletes, id));

export function workbookReducer(state: Workbook, action: WorkbookAction): Workbook {
  switch (action.type) {
    case 'setYear':
      return { ...state, year: action.year };
    case 'setOrganisation':
      return { ...state, organisation: action.organisation };
    case 'addAthlete':
      if (hasId(state.athletes, action.athlete.id)) return state;
      return { ...state, athletes: [...state.athletes, normalizeClasses(action.athlete)] };
    case 'addChildToGroup': {
      if (!state.groups.some((group) => group.id === action.groupId)) return state;
      if (hasId(state.athletes, action.athlete.id)) return state;
      return {
        ...state,
        athletes: [...state.athletes, normalizeClasses(action.athlete)],
        groups: state.groups.map((group) =>
          group.id === action.groupId
            ? { ...group, athleteIds: [...group.athleteIds, action.athlete.id] }
            : group,
        ),
      };
    }
    case 'updateAthlete': {
      const athlete = normalizeClasses(action.athlete);
      return {
        ...state,
        athletes: state.athletes.map((entry) => (entry.id === athlete.id ? athlete : entry)),
        measurements: state.measurements.map((m) => dropStaleClass(m, athlete)),
      };
    }
    case 'toggleClassActive': {
      const current = state.athletes.find((entry) => entry.id === action.athleteId);
      if (!current) return state;
      const changed = withClassToggled(current, action.classId);
      if (changed === current) return state;
      return {
        ...state,
        athletes: state.athletes.map((entry) => (entry === current ? changed : entry)),
      };
    }
    case 'removeAthlete':
      return withoutAthlete(state, action.athleteId, action.at);
    case 'addGroup':
      if (hasId(state.groups, action.group.id) || !knowsAll(state, action.group.athleteIds)) {
        return state;
      }
      return { ...state, groups: [...state.groups, action.group] };
    case 'updateGroup':
      if (!knowsAll(state, action.group.athleteIds)) return state;
      return {
        ...state,
        groups: state.groups.map((group) => (group.id === action.group.id ? action.group : group)),
      };
    case 'removeGroup':
      return withoutGroup(state, action.groupId, action.at);
    case 'removeGroupWithChildren': {
      const elsewhere = new Set(
        state.groups.filter((g) => g.id !== action.groupId).flatMap((g) => g.athleteIds),
      );
      const leaving =
        state.groups
          .find((group) => group.id === action.groupId)
          ?.athleteIds.filter((id) => !elsewhere.has(id)) ?? [];
      const at = action.at;
      return leaving.reduce(
        (book, athleteId) => withoutAthlete(book, athleteId, at),
        withoutGroup(state, action.groupId, at),
      );
    }
    case 'addMeasurement':
      if (
        !hasId(state.athletes, action.measurement.athleteId) ||
        hasId(state.measurements, action.measurement.id)
      ) {
        return state;
      }
      return { ...state, measurements: [...state.measurements, action.measurement] };
    case 'removeMeasurement':
      return withoutMeasurement(state, action.measurementId, action.at);
    case 'addManualAssessment':
      return { ...state, manualAssessments: [...state.manualAssessments, action.assessment] };
    case 'updateManualAssessment':
      return {
        ...state,
        manualAssessments: state.manualAssessments.map((entry) =>
          entry.id === action.assessment.id ? action.assessment : entry,
        ),
      };
    case 'removeManualAssessment':
      return {
        ...state,
        manualAssessments: state.manualAssessments.filter((e) => e.id !== action.assessmentId),
      };
    case 'setProfileChoice': {
      const others = state.profileChoices.filter(
        (c) => !(c.athleteId === action.athleteId && c.group === action.group),
      );
      const { athleteId, group, measurementId } = action;
      return {
        ...state,
        profileChoices:
          measurementId === null ? others : [...others, { athleteId, group, measurementId }],
      };
    }
    case 'togglePlan': {
      const same = (plan: { athleteId: string; exerciseId: string }) =>
        plan.athleteId === action.athleteId && plan.exerciseId === action.exerciseId;
      if (!state.athletes.some((athlete) => athlete.id === action.athleteId)) return state;
      return {
        ...state,
        plans: state.plans.some(same)
          ? state.plans.filter((plan) => !same(plan))
          : [...state.plans, { athleteId: action.athleteId, exerciseId: action.exerciseId }],
      };
    }
    case 'setPlans': {
      const known = new Set(state.athletes.map((athlete) => athlete.id));
      const chosen = new Set(action.athleteIds.filter((id) => known.has(id)));
      const hasPlan = (athleteId: string) =>
        state.plans.some((p) => p.athleteId === athleteId && p.exerciseId === action.exerciseId);
      const plans = action.planned
        ? [
            ...state.plans,
            ...[...chosen]
              .filter((athleteId) => !hasPlan(athleteId))
              .map((athleteId) => ({ athleteId, exerciseId: action.exerciseId })),
          ]
        : state.plans.filter(
            (p) => !(p.exerciseId === action.exerciseId && chosen.has(p.athleteId)),
          );
      return plans.length === state.plans.length ? state : { ...state, plans };
    }
    case 'replace':
      return action.workbook;
    case 'merge': {
      const merged = applyMerge(state, action.plan, action.decisions);
      return merged.ok ? merged.workbook : state;
    }
  }
}
