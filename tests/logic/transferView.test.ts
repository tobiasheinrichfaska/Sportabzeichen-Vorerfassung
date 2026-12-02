import { applyMerge, planMerge, previewMerge, type MergeDecisions } from '../../src/logic/merge';
import { packWorkbook } from '../../src/logic/transfer';
import {
  canApply,
  childAnswer,
  CODE_SIZES,
  conflictValue,
  frameLabel,
  isNothingToDo,
  looksLikeWorkbookFile,
  mergeResultLines,
  needsYearConfirmation,
  nextFrame,
  openQuestions,
  packedSummary,
  proposalText,
  removalConsequence,
  removalTime,
  removeChosen,
  sendAll,
  sendPlan,
  sideOf,
  summaryLines,
  toggleSendGroup,
  withCandidate,
  withField,
  withRemoval,
  withRestore,
  restoreChosen,
  groupAnswer,
} from '../../src/logic/transferView';
import type { Workbook } from '../../src/logic/types';
import { emptyWorkbook, workbookReducer } from '../../src/logic/workbook';
import { athlete, YEAR } from '../fixtures/testCatalog';

/** A value that must exist (no non-null assertions in tests). */
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

const base = (): Workbook => ({
  ...emptyWorkbook(YEAR),
  athletes: [athlete({ id: 'a1', firstName: 'Mia' })],
  groups: [{ id: 'g1', name: 'Klasse 3a', athleteIds: ['a1'] }],
  measurements: [{ id: 'm1', athleteId: 'a1', exerciseId: 'sprint', value: 70 }],
});

describe('QR loop', () => {
  it('steps forward and back and wraps around', () => {
    expect(nextFrame(0, 3, 1)).toBe(1);
    expect(nextFrame(2, 3, 1)).toBe(0);
    expect(nextFrame(0, 3, -1)).toBe(2);
    expect(nextFrame(0, 1, 1)).toBe(0);
    expect(nextFrame(5, 0, 1)).toBe(0);
  });
  it('labels from 1', () => {
    expect(frameLabel(2, 6)).toBe('3 von 6');
  });
  it('the coarser size has shorter codes', () => {
    expect(CODE_SIZES.coarse.chars).toBeLessThan(CODE_SIZES.normal.chars);
  });
});

describe('what to send', () => {
  const book = (): Workbook => ({
    ...base(),
    athletes: [athlete({ id: 'a1', firstName: 'Mia' }), athlete({ id: 'a2', firstName: 'Leo' })],
    groups: [
      { id: 'g1', name: 'A', athleteIds: ['a1'] },
      { id: 'g2', name: 'B', athleteIds: ['a2'] },
    ],
  });
  it('refuses an empty workbook, describes the whole one', () => {
    expect(sendPlan(emptyWorkbook(YEAR), sendAll)).toMatchObject({ ok: false });
    expect(sendPlan(book(), sendAll)).toMatchObject({ ok: true, groupIds: undefined });
  });
  it('toggles groups and needs at least one', () => {
    let choice = toggleSendGroup(sendAll, 'g1');
    expect(choice).toEqual({ all: false, groupIds: ['g1'] });
    expect(sendPlan(book(), choice)).toMatchObject({
      ok: true,
      groupIds: ['g1'],
      text: '1 Gruppe: 1 Kind, 1 Messwert.',
    });
    choice = toggleSendGroup(choice, 'g1');
    expect(sendPlan(book(), choice)).toMatchObject({ ok: false });
    expect(sendPlan(book(), { all: false, groupIds: ['gone'] })).toMatchObject({ ok: false });
  });
  it('summarises a pack and tells files apart', async () => {
    const packed = await packWorkbook(base(), { session: 1 });
    expect(packedSummary(packed)).toMatch(/^1 Code · \d+,\d KB$/);
    expect(looksLikeWorkbookFile('  {"format"')).toBe(true);
    expect(looksLikeWorkbookFile('p6cnAA')).toBe(false);
  });
});

describe('preview texts', () => {
  it('says what is new and what is there already', () => {
    const incoming = {
      ...base(),
      athletes: [...base().athletes, athlete({ id: 'a2', firstName: 'Leo' })],
      measurements: [
        ...base().measurements,
        { id: 'm2', athleteId: 'a2', exerciseId: 'sprint', value: 60 },
      ],
    };
    const plan = planMerge(base(), incoming);
    expect(summaryLines(plan)).toEqual([
      'Neu: 1 Kind, 1 Messwert',
      'Schon vorhanden: 1 Kind, 1 Messwert, 1 Gruppe',
    ]);
    expect(isNothingToDo(plan)).toBe(false);
    expect(isNothingToDo(planMerge(base(), base()))).toBe(true);
    expect(summaryLines(planMerge(base(), base()))[0]).toBe('Neu: nichts');
  });

  it('formats conflicts for people', () => {
    expect(conflictValue('einwilligung', 'true')).toBe('liegt vor');
    expect(conflictValue('einwilligung', 'false')).toBe('liegt nicht vor');
    expect(conflictValue('klassen', 'mmb · A, B · B')).toBe('MmB, Klasse A, B, abgeschaltet: B');
    expect(conflictValue('klassen', 'regular ·  · –')).toBe('regulär, keine Klasse');
    expect(conflictValue('stammdaten', 'Mia · 2015 · w · – · 80331 · –')).toBe(
      'Mia, Jahrgang 2015, w, 80331',
    );
    expect(conflictValue('schwimmnachweis', '2025 · 200m · true')).toBe(
      'Nachweis 2025 (200m), erstmaliger Erwerb',
    );
    expect(conflictValue('name', 'Klasse 3b')).toBe('Klasse 3b');
  });

  it('times of removals, empty where unknown', () => {
    expect(removalTime('')).toBe('');
    expect(removalTime('nonsense')).toBe('');
    expect(removalTime('2026-12-02T14:05:00')).toMatch(/^am 02\.12\.2026, 14:05$/);
  });

  it('names a measurement removal by child and exercise', () => {
    const there = workbookReducer(base(), {
      type: 'removeMeasurement',
      measurementId: 'm1',
      at: 't',
    });
    const plan = planMerge(base(), there);
    const [proposal] = plan.loeschvorschlaege;
    expect(proposal).toBeDefined();
    expect(proposalText(base(), must(proposal), (id) => `Übung ${id}`)).toBe(
      `Messwert Übung sprint von Mia (${must(base().athletes[0]).birthYear})`,
    );
  });
});

describe('removal question names what goes with a child', () => {
  it('counts the local values and plans of the child that would be deleted', () => {
    const local = base();
    const child = must(local.athletes[0]);
    const values = local.measurements.filter((m) => m.athleteId === child.id).length;
    const vorschlag = {
      schluessel: `athlete:${child.id}`,
      kind: 'athlete' as const,
      id: child.id,
      bezeichnung: child.firstName,
      at: '',
    };
    const text = removalConsequence(
      {
        ...local,
        plans: [{ athleteId: child.id, exerciseId: 'sprint' }],
      },
      vorschlag,
    );
    expect(text).toContain(`${values} Messwert`);
    expect(text).toContain('1 Plan');
    expect(text).toMatch(/gehen .* mit verloren/);
    const empty = removalConsequence(
      { ...local, measurements: [], plans: [], manualAssessments: [] },
      vorschlag,
    );
    expect(empty).toMatch(/keine Messwerte oder Pläne/);
    expect(removalConsequence(local, { ...vorschlag, kind: 'group' })).toMatch(/Kinder bleiben/);
  });
});

describe('decisions — the cautious default and the explicit answers', () => {
  const twin = () => ({
    ...base(),
    athletes: [athlete({ id: 'x9', firstName: 'Mia' })],
    groups: [{ id: 'gx', name: 'Klasse 3a', athleteIds: ['x9'] }],
    measurements: [{ id: 'mx', athleteId: 'x9', exerciseId: 'sprint', value: 66 }],
  });

  it('a double is asked and undecided means another child — shown as open', () => {
    const plan = planMerge(base(), twin());
    const [kind, gruppe] = plan.kandidaten;
    expect(kind?.art).toBe('kind');
    expect(childAnswer({}, must(kind))).toBe('offen');
    expect(groupAnswer({}, must(gruppe))).toBe('offen');
    expect(openQuestions(plan, {})).toHaveLength(2);
    const result = applyMerge(base(), plan, {});
    expect(result.ok && result.workbook.athletes).toHaveLength(2);
  });

  it('answers: same child joins, another child is explicit', () => {
    const plan = planMerge(base(), twin());
    const kind = must(plan.kandidaten[0]);
    const same = withCandidate({}, kind, 'a1');
    expect(childAnswer(same, kind)).toBe('ja');
    const other = withCandidate(same, kind, null);
    expect(childAnswer(other, kind)).toBe('nein');
    expect(openQuestions(plan, other)).toHaveLength(1);
    const joined = applyMerge(base(), plan, same);
    expect(joined.ok && joined.workbook.athletes).toHaveLength(1);
    expect(joined.ok && joined.workbook.measurements).toHaveLength(2);
  });

  it('changing the answer drops the field choices made for the old one', () => {
    const local = base();
    const incoming = twin();
    incoming.athletes = [athlete({ id: 'x9', firstName: 'Mia', consentOnFile: true })];
    const plan = planMerge(local, incoming);
    const kind = must(plan.kandidaten[0]);
    let d: MergeDecisions = withCandidate({}, kind, 'a1');
    const shown = previewMerge(local, plan, d);
    const conflict = shown.konflikte.find((k) => k.feld === 'einwilligung');
    expect(conflict).toMatchObject({ entscheidbar: true });
    d = withField(d, must(conflict).schluessel, 'eingehend');
    expect(sideOf(d, must(conflict))).toBe('eingehend');
    d = withCandidate(d, kind, null);
    expect(d.felder).toEqual({});
    expect(sideOf(d, must(conflict))).toBe('lokal');
  });

  it('consent yes is never replaced by no — locked in the preview and refused when forced', () => {
    const local = base();
    local.athletes = [athlete({ id: 'a1', firstName: 'Mia', consentOnFile: true })];
    const incoming = { ...base(), athletes: [athlete({ id: 'a1', firstName: 'Mia' })] };
    const plan = planMerge(local, incoming);
    const lock = must(plan.konflikte.find((k) => k.feld === 'einwilligung'));
    expect(lock.entscheidbar).toBe(false);
    const forced = applyMerge(local, plan, withField({}, lock.schluessel, 'eingehend'));
    expect(forced.ok).toBe(false);
  });

  it('removals: default keep, explicit yes deletes; restore default stays removed', () => {
    const there = workbookReducer(base(), {
      type: 'removeMeasurement',
      measurementId: 'm1',
      at: 't',
    });
    const plan = planMerge(base(), there);
    const v = must(plan.loeschvorschlaege[0]);
    expect(removeChosen({}, v)).toBe(false);
    const kept = applyMerge(base(), plan, {});
    expect(kept.ok && kept.workbook.measurements).toHaveLength(1);
    const del = applyMerge(base(), plan, withRemoval({}, v, true));
    expect(del.ok && del.workbook.measurements).toHaveLength(0);

    const here = workbookReducer(base(), {
      type: 'removeMeasurement',
      measurementId: 'm1',
      at: 't',
    });
    const back = planMerge(here, base());
    const w = must(back.wiederherstellungen[0]);
    expect(restoreChosen({}, w)).toBe(false);
    const stays = applyMerge(here, back, {});
    expect(stays.ok && stays.workbook.measurements).toHaveLength(0);
    const restored = applyMerge(here, back, withRestore({}, w, true));
    expect(restored.ok && restored.workbook.measurements).toHaveLength(1);
  });

  it('another year needs a confirmation', () => {
    const other = { ...base(), year: YEAR + 1 };
    const plan = planMerge(base(), other);
    expect(needsYearConfirmation(plan)).toBe(true);
    expect(canApply(plan, {})).toBe(false);
    expect(canApply(plan, { jahrBestaetigt: true })).toBe(true);
    expect(applyMerge(base(), plan, {}).ok).toBe(false);
    expect(canApply(planMerge(base(), base()), {})).toBe(true);
  });
});

describe('after taking over', () => {
  it('counts from the real result', () => {
    const before = base();
    const after = {
      ...before,
      athletes: [...before.athletes, athlete({ id: 'a2', firstName: 'Leo' })],
      measurements: [],
      groups: [{ ...must(before.groups[0]), athleteIds: ['a1', 'a2'] }],
    };
    expect(mergeResultLines(before, after)).toEqual([
      'Übernommen: +1 Kind, −1 Messwert.',
      '1 Kind in bestehende Gruppen aufgenommen.',
      'Jetzt in der Mappe: 2 Kinder, 1 Gruppe, 0 Messwerte.',
    ]);
    expect(mergeResultLines(before, before)[0]).toBe('Es hat sich nichts geändert.');
  });
});
