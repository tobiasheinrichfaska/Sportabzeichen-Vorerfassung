// Audit fixes of the merge (2026-12-03): removal marks and aliases, marks in group transfers,
// „Behalten“ remembered, time checks, session storage. Invented data.
import { parseWorkbook, serializeWorkbook } from '../../src/logic/fileFormat';
import { applyMerge, planMerge, type MergeDecisions } from '../../src/logic/merge';
import { withoutAthlete, withoutMeasurement } from '../../src/logic/removal';
import { PUBLIC_CATALOG, athlete, YEAR } from '../fixtures/testCatalog';
import { packText, readTransferText, selectGroups } from '../../src/logic/transfer';
import { parseSession } from '../../src/logic/session';
import type { Workbook } from '../../src/logic/types';
import { emptyWorkbook } from '../../src/logic/workbook';

const book = (patch: Partial<Workbook> = {}): Workbook => ({ ...emptyWorkbook(YEAR), ...patch });
const m = (id: string, athleteId: string, value = 70) => ({
  id,
  athleteId,
  exerciseId: 'sprint',
  value,
});
const leo = (id: string) => athlete({ id, firstName: 'Leo', birthYear: 2015, sex: 'm' });
const T1 = '2026-12-03T10:00:00.000Z';
const T2 = '2026-12-03T11:00:00.000Z';
const T3 = '2026-12-03T12:00:00.000Z';

function merged(local: Workbook, incoming: Workbook, decisions: MergeDecisions = {}): Workbook {
  const result = applyMerge(local, planMerge(local, incoming), decisions);
  if (!result.ok) throw new Error(result.errors.join('; '));
  return result.workbook;
}
/** B holds child L, which it knows as X on device A. */
const aliased = () =>
  merged(book({ athletes: [leo('L')] }), book({ athletes: [leo('X')] }), { kinder: { X: 'L' } });

describe('removal marks and remembered ids', () => {
  it('a child removed here comes back from the other device only as a question', () => {
    const there = book({ athletes: [leo('X')], measurements: [m('m1', 'X')] });
    const once = merged(book({ athletes: [leo('L')] }), there, { kinder: { X: 'L' } });
    const gone = withoutAthlete(once, 'L', T1);
    const plan = planMerge(gone, there);
    expect(plan.neu.kinder).toEqual([]);
    expect(plan.kandidaten).toEqual([]);
    expect(plan.wiederherstellungen.map((v) => v.schluessel)).toEqual(['athlete:X']);
    // unanswered: stays removed; answered: comes back
    expect(merged(gone, there).athletes).toEqual([]);
    expect(merged(gone, there, { wiederherstellen: { 'athlete:X': true } }).athletes).toHaveLength(
      1,
    );
  });

  it('a removal of the other id is offered for the local child (and applied only on yes)', () => {
    const onA = withoutAthlete(book({ athletes: [leo('X')] }), 'X', T1);
    const onB = aliased();
    const plan = planMerge(onB, onA);
    expect(plan.loeschvorschlaege.map((v) => v.schluessel)).toEqual(['athlete:L']);
    expect(merged(onB, onA).athletes.map((a) => a.id)).toEqual(['L']);
    const removed = merged(onB, onA, { loeschen: { 'athlete:L': true } });
    expect(removed.athletes).toEqual([]);
    // both ids carry the mark now, so neither comes back unasked
    expect((removed.removed ?? []).map((r) => r.id).sort()).toEqual(['L', 'X']);
  });

  it('the child of the other device is not laid out again where its other id was removed', () => {
    const onA = withoutAthlete(book({ athletes: [leo('X')] }), 'X', T1);
    const onB = aliased();
    const plan = planMerge(onA, onB);
    expect(plan.neu.kinder).toEqual([]);
    expect(plan.wiederherstellungen).toHaveLength(1);
    expect(merged(onA, onB).athletes).toEqual([]);
    const back = merged(onA, onB, { wiederherstellen: { 'athlete:L': true } });
    expect(back.athletes.map((a) => a.id)).toEqual(['L']);
    expect(back.aliases).toEqual([{ id: 'X', athleteId: 'L' }]);
    // answered on both ids: the old mark of X no longer asks anything
    expect(planMerge(back, onA).loeschvorschlaege).toEqual([]);
  });

  it('both ids arriving at once are asked as a candidate, not created twice', () => {
    const here = aliased();
    const third = book({ athletes: [leo('X'), leo('L')] });
    const plan = planMerge(here, third);
    expect(plan.kandidaten.map((k) => k.eingehendId)).toEqual(['X']);
    expect(plan.kandidaten[0]?.lokalIds).toEqual(['L']);
    const same = merged(here, third, { kinder: { X: 'L' } });
    expect(same.athletes.map((a) => a.id)).toEqual(['L']);
    expect(same.aliases).toEqual([{ id: 'X', athleteId: 'L' }]);
  });
});

describe('„Behalten“ is remembered', () => {
  const base = () => book({ athletes: [leo('C')], measurements: [m('m1', 'C')] });

  it('the same removal mark is not asked again, a newer one is', () => {
    const there = withoutAthlete(base(), 'C', T1);
    const plan = planMerge(base(), there);
    expect(plan.loeschvorschlaege).toHaveLength(1);
    const kept = merged(base(), there, { loeschen: {}, am: T2 });
    expect(kept.athletes).toHaveLength(1);
    expect(kept.restored).toEqual([{ kind: 'athlete', id: 'C', at: T2 }]);
    expect(planMerge(kept, there).loeschvorschlaege).toEqual([]);
    const again = withoutAthlete(base(), 'C', T3);
    expect(planMerge(kept, again).loeschvorschlaege).toHaveLength(1);
  });

  it('works for measurements and without a merge time, too', () => {
    const there = withoutMeasurement(base(), 'm1', T1);
    const kept = merged(base(), there);
    expect(planMerge(kept, there).loeschvorschlaege).toEqual([]);
  });
});

describe('removal marks in a group transfer', () => {
  const full = () => {
    let w = book({
      athletes: [
        leo('A'),
        athlete({ id: 'B', firstName: 'Bo' }),
        athlete({ id: 'D', firstName: 'Di' }),
      ],
      groups: [
        { id: 'g', name: 'G', athleteIds: ['A', 'B'] },
        { id: 'h', name: 'H', athleteIds: ['D'] },
      ],
      measurements: [m('m1', 'A'), m('m2', 'A'), m('m3', 'D')],
    });
    w = withoutMeasurement(w, 'm1', T1); // of a sent child
    w = withoutMeasurement(w, 'm3', T1); // of another group's child
    w = withoutAthlete(w, 'B', T2); // was in the sent group
    w = withoutAthlete(w, 'D', T2); // was in the other group
    return w;
  };

  it('carries the marks of the sent groups only', () => {
    const sent = selectGroups(full(), ['g']);
    expect((sent.removed ?? []).map((r) => `${r.kind}:${r.id}`).sort()).toEqual([
      'athlete:B',
      'measurement:m1',
    ]);
  });

  it('survives the text round trip', async () => {
    const txt = await packText(full(), { session: 1, groupIds: ['g'] } as never);
    const back = await readTransferText(txt, [PUBLIC_CATALOG], null);
    expect(back.ok && (back.workbook.removed ?? []).map((r) => r.id).sort()).toEqual(['B', 'm1']);
  });

  it('offers the receiving device the removals', () => {
    const sent = selectGroups(full(), ['g']);
    const there = book({
      athletes: [leo('A'), athlete({ id: 'B', firstName: 'Bo' })],
      groups: [{ id: 'g', name: 'G', athleteIds: ['A', 'B'] }],
      measurements: [m('m1', 'A'), m('m2', 'A')],
    });
    expect(
      planMerge(there, sent)
        .loeschvorschlaege.map((v) => v.schluessel)
        .sort(),
    ).toEqual(['athlete:B', 'measurement:m1']);
  });
});

describe('times of removal marks', () => {
  const marked = (at: string): string =>
    serializeWorkbook(book({ athletes: [leo('A')], removed: [{ kind: 'athlete', id: 'Z', at }] }));
  it('are ISO times', () => {
    const bad = parseWorkbook(marked('gestern'), [PUBLIC_CATALOG]);
    expect(!bad.ok && bad.errors.join(' ')).toContain('keine gültige Zeit');
    expect(parseWorkbook(marked(T1), [PUBLIC_CATALOG]).ok).toBe(true);
    expect(parseWorkbook(marked('2026-12-03T10:00:00+01:00'), [PUBLIC_CATALOG]).ok).toBe(true);
    expect(parseWorkbook(marked('2026-13-45T10:00:00Z'), [PUBLIC_CATALOG]).ok).toBe(false);
  });
  it('keep the whereabouts of a mark through the file', () => {
    const w = book({
      athletes: [leo('A')],
      removed: [
        { kind: 'measurement', id: 'q', at: T1, athleteId: 'A' },
        { kind: 'athlete', id: 'Z', at: T1, groupIds: ['g'] },
      ],
    });
    const back = parseWorkbook(serializeWorkbook(w), [PUBLIC_CATALOG]);
    expect(back.ok && back.workbook.removed).toEqual(w.removed);
  });
});

describe('session storage', () => {
  const rec = {
    at: T1,
    incoming: { children: 0, measurements: 0 },
    here: { children: 0, measurements: 0 },
    added: { children: 0, measurements: 0 },
  };
  const text = (partners: unknown[], pending: unknown[] = []) =>
    JSON.stringify({ version: 1, deviceName: 'a', partners, pending });

  it('does not take prototype keys for sources', () => {
    const s = parseSession(
      text([
        { ...rec, source: 'constructor', name: 'p', merges: 1 },
        { ...rec, source: 'qr', name: 'q', merges: 1 },
      ]),
    );
    expect(s.partners.map((p) => p.name)).toEqual(['q']);
  });

  it('unites a device written in two spellings', () => {
    const s = parseSession(
      text([
        { ...rec, source: 'qr', name: 'Tablet', merges: 2 },
        { ...rec, at: T3, source: 'text', name: 'tablet', merges: 1 },
      ]),
    );
    expect(s.partners).toHaveLength(1);
    expect(s.partners[0]).toMatchObject({ name: 'Tablet', merges: 3, source: 'text', at: T3 });
  });
});
