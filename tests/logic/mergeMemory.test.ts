// Remembered answers of the merge (2026-12, Tobias): „dasselbe Kind“ is kept as an alias, a
// restoring leaves a counter-mark that answers older removal marks on every device. Invented data.
import { parseWorkbook, serializeWorkbook } from '../../src/logic/fileFormat';
import { applyMerge, mergeInto, planMerge, type MergeDecisions } from '../../src/logic/merge';
import { selectGroups } from '../../src/logic/transfer';
import { recognizedLines, summaryLines } from '../../src/logic/transferView';
import type { Athlete, Workbook } from '../../src/logic/types';
import { emptyWorkbook, workbookReducer } from '../../src/logic/workbook';
import { athlete, PUBLIC_CATALOG, YEAR } from '../fixtures/testCatalog';

const book = (patch: Partial<Workbook> = {}): Workbook => ({ ...emptyWorkbook(YEAR), ...patch });
const sprint = (id: string, athleteId: string, value = 70) => ({
  id,
  athleteId,
  exerciseId: 'sprint',
  value,
});

function merged(local: Workbook, incoming: Workbook, decisions: MergeDecisions = {}): Workbook {
  const result = applyMerge(local, planMerge(local, incoming), decisions);
  if (!result.ok) throw new Error(result.errors.join('; '));
  return result.workbook;
}

const sameLeo = { kinder: { B1: 'A1' } };
const leoHere = () =>
  book({
    athletes: [athlete({ id: 'A1', firstName: 'Leo', birthYear: 2015, sex: 'm' })],
    measurements: [sprint('m1', 'A1')],
  });
const leoThere = () =>
  book({
    athletes: [athlete({ id: 'B1', firstName: 'Leo', birthYear: 2015, sex: 'm' })],
    groups: [{ id: 'g', name: 'Klasse 3a', athleteIds: ['B1'] }],
    measurements: [sprint('m2', 'B1', 65)],
  });

describe('remembered „dasselbe Kind“', () => {
  it("stores the other device's id as an alias of the local child", () => {
    const once = merged(leoHere(), leoThere(), sameLeo);
    expect(once.athletes).toHaveLength(1);
    expect(once.aliases).toEqual([{ id: 'B1', athleteId: 'A1' }]);
  });

  it('recognises the child next time: no question, no duplicate, nothing new', () => {
    const once = merged(leoHere(), leoThere(), sameLeo);
    const plan = planMerge(once, leoThere());
    expect(plan.kandidaten).toEqual([]);
    expect(plan.erkannt).toEqual([
      { eingehendId: 'B1', lokalId: 'A1', bezeichnung: 'Leo (2015)', lokal: 'Leo (2015)' },
    ]);
    expect(recognizedLines(plan)[0]).toContain('als dasselbe Kind');
    expect(summaryLines(plan)[0]).toBe('Neu: nichts');
    const twice = merged(once, leoThere());
    expect(twice).toEqual(once);
  });

  it('is idempotent with several children, groups and values (second time: Neu nichts)', () => {
    const local = book({
      athletes: [athlete({ id: 'A1', firstName: 'Leo', birthYear: 2015, sex: 'm' })],
    });
    const incoming = book({
      athletes: [
        athlete({ id: 'B1', firstName: 'Leo', birthYear: 2015, sex: 'm' }),
        athlete({ id: 'B2', firstName: 'Mia', birthYear: 2016 }),
      ],
      groups: [{ id: 'g', name: 'G', athleteIds: ['B1', 'B2'] }],
      measurements: [sprint('m2', 'B1'), sprint('m3', 'B2')],
    });
    const once = merged(local, incoming, sameLeo);
    const plan = planMerge(once, incoming);
    expect(summaryLines(plan)[0]).toBe('Neu: nichts');
    expect(merged(once, incoming)).toEqual(once);
  });

  it('never overwrites fields silently: a differing field is asked again, local stays', () => {
    const once = merged(leoHere(), leoThere(), sameLeo);
    const other = leoThere();
    other.athletes = [
      { ...(other.athletes[0] as Athlete), consentOnFile: true, swimProofYear: 2020 },
    ];
    const plan = planMerge(once, other);
    expect(plan.kandidaten).toEqual([]);
    expect(plan.konflikte.map((k) => k.schluessel).sort()).toEqual([
      'A1:einwilligung',
      'A1:schwimmnachweis',
    ]);
    const kept = merged(once, other);
    expect(kept.athletes[0]).toEqual(once.athletes[0]);
    const taken = merged(once, other, { felder: { 'A1:schwimmnachweis': 'eingehend' } });
    expect(taken.athletes[0]?.swimProofYear).toBe(2020);
    expect(taken.athletes[0]?.consentOnFile).toBe(false);
  });

  it('does not remember „anderes Kind“: the question comes again, no alias', () => {
    const once = merged(leoHere(), leoThere(), { kinder: { B1: null } });
    expect(once.athletes).toHaveLength(2);
    expect(once.aliases).toBeUndefined();
    const twice = merged(once, leoThere());
    expect(twice.athletes).toHaveLength(2);
  });

  it('works the other way round: the other device learns the alias from the received file', () => {
    // A (here) merged B's Leo; B now receives A's workbook, which carries the alias B1 -> A1
    const onA = merged(leoHere(), leoThere(), sameLeo);
    const onB = leoThere();
    const plan = planMerge(onB, onA);
    expect(plan.kandidaten).toEqual([]);
    expect(plan.erkannt).toMatchObject([{ eingehendId: 'A1', lokalId: 'B1' }]);
    const result = merged(onB, onA);
    expect(result.athletes.map((a) => a.id)).toEqual(['B1']);
    expect(result.measurements.map((m) => m.athleteId)).toEqual(['B1', 'B1']);
    expect(result.aliases).toEqual([{ id: 'A1', athleteId: 'B1' }]);
    // and again: nothing new
    expect(summaryLines(planMerge(result, onA))[0]).toBe('Neu: nichts');
  });

  it("forgets an alias with its child; the other device's child is then a candidate again", () => {
    const once = merged(leoHere(), leoThere(), sameLeo);
    const without = workbookReducer(once, { type: 'removeAthlete', athleteId: 'A1', at: 't1' });
    expect(without.aliases).toBeUndefined();
    const plan = planMerge(without, leoThere());
    expect(plan.erkannt).toEqual([]);
    // never silently back: the removal here is asked about (the other id keeps its own mark)
    expect(plan.neu.kinder).toHaveLength(0);
    expect(plan.wiederherstellungen.map((v) => v.schluessel)).toEqual(['athlete:B1']);
  });

  it('ignores an alias whose id is a child here (the real id wins)', () => {
    const odd = { ...leoHere(), aliases: [{ id: 'B1', athleteId: 'A1' }] };
    const incoming = leoThere();
    const local = { ...odd, athletes: [...odd.athletes, athlete({ id: 'B1', firstName: 'Zoe' })] };
    const plan = planMerge(local, incoming);
    expect(plan.erkannt).toEqual([]);
  });

  it('travels through mergeInto and the file format', () => {
    const result = mergeInto(leoHere(), leoThere(), sameLeo);
    if (!result.ok) throw new Error('refused');
    const parsed = parseWorkbook(serializeWorkbook(result.workbook), [PUBLIC_CATALOG]);
    expect(parsed).toEqual({ ok: true, workbook: result.workbook });
  });
});

describe('file format of aliases and restorings', () => {
  const parse = (data: unknown) => parseWorkbook(JSON.stringify(data), [PUBLIC_CATALOG]);
  const base = () => JSON.parse(serializeWorkbook(leoHere())) as Record<string, unknown>;

  it('loads an old file without them unchanged', () => {
    const result = parse(base());
    expect(result.ok && result.workbook.aliases).toBeUndefined();
    expect(result.ok && result.workbook.restored).toBeUndefined();
  });

  it('refuses an alias to an unknown child, one that is a child itself and doubles', () => {
    const errors = (aliases: unknown) => {
      const result = parse({ ...base(), aliases });
      return result.ok ? [] : result.errors.join(' | ');
    };
    expect(errors([{ id: 'B1', athleteId: 'zz' }])).toContain('unbekannte Teilnehmende');
    expect(errors([{ id: 'A1', athleteId: 'A1' }])).toContain('selbst ein Kind');
    expect(
      errors([
        { id: 'B1', athleteId: 'A1' },
        { id: 'B1', athleteId: 'A1' },
      ]),
    ).toContain('doppelt');
    expect(errors('x')).toContain('muss eine Liste');
  });

  it('checks restorings like removal marks', () => {
    const errors = (restored: unknown) => {
      const result = parse({ ...base(), restored });
      return result.ok ? [] : result.errors.join(' | ');
    };
    expect(errors([{ kind: 'zebra', id: 'x', at: 't' }])).toContain('Art ungültig');
    expect(errors([{ kind: 'group', id: '', at: 't' }])).toContain('„id“ fehlt');
    expect(errors([{ kind: 'group', id: 'g', at: 5 }])).toContain('Text');
    expect(
      errors([
        { kind: 'group', id: 'g', at: '2026-12-03T10:00:00.000Z' },
        { kind: 'group', id: 'g', at: '2026-12-03T11:00:00.000Z' },
      ]),
    ).toContain('doppelt');
    expect(errors([{ kind: 'group', id: 'g', at: 't' }])).toContain('keine gültige Zeit');
    expect(
      parse({ ...base(), restored: [{ kind: 'group', id: 'g', at: '2026-12-03T10:00:00.000Z' }] })
        .ok,
    ).toBe(true);
  });
});

// ---- restorings --------------------------------------------------------------------------------

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-01T11:00:00.000Z';
const T3 = '2026-12-01T12:00:00.000Z';
const X = athlete({ id: 'x1', firstName: 'Xaver', birthYear: 2014, sex: 'm' });
const withX = (extra: Partial<Workbook> = {}) =>
  book({ athletes: [X], measurements: [sprint('mx', 'x1')], ...extra });
const removedAt = (b: Workbook, at: string) =>
  workbookReducer(b, { type: 'removeAthlete', athleteId: 'x1', at });

const questions = (local: Workbook, incoming: Workbook) => {
  const plan = planMerge(local, incoming);
  return plan.loeschvorschlaege.length + plan.wiederherstellungen.length;
};

describe('restoring leaves a counter-mark', () => {
  it('restoring writes `restored` with the time of the merge and drops the removal mark', () => {
    const deleted = removedAt(withX(), T1);
    const back = merged(deleted, withX(), { wiederherstellen: { 'athlete:x1': true }, am: T2 });
    expect(back.athletes.map((a) => a.id)).toEqual(['x1']);
    expect(back.removed).toBeUndefined();
    expect(back.restored).toEqual([{ kind: 'athlete', id: 'x1', at: T2 }]);
  });

  it('without a time of the merge the removal time is used (never earlier than the mark)', () => {
    const deleted = removedAt(withX(), T1);
    const back = merged(deleted, withX(), { wiederherstellen: { 'athlete:x1': true } });
    expect(back.restored).toEqual([{ kind: 'athlete', id: 'x1', at: T1 }]);
    const early = merged(deleted, withX(), {
      wiederherstellen: { 'athlete:x1': true },
      am: '2020-01-01T00:00:00.000Z',
    });
    expect(early.restored).toEqual([{ kind: 'athlete', id: 'x1', at: T1 }]);
  });

  it('a device that still has the removal mark takes the thing back without a question', () => {
    const restoredOnB = merged(removedAt(withX(), T1), withX(), {
      wiederherstellen: { 'athlete:x1': true },
      am: T2,
    });
    const d = removedAt(withX(), '2026-12-01T09:00:00.000Z'); // removed there too, earlier
    expect(questions(d, restoredOnB)).toBe(0);
    const result = merged(d, restoredOnB);
    expect(result.athletes.map((a) => a.id)).toEqual(['x1']);
    expect(result.measurements).toHaveLength(1);
    expect(result.removed).toBeUndefined();
    expect(result.restored).toEqual(restoredOnB.restored);
  });

  it('the old code asked again: a device with the thing gets no removal proposal after a restoring', () => {
    const marksOld = removedAt(withX(), T1); // the other device's mark, still there
    const restoredHere = merged(removedAt(withX(), T1), withX(), {
      wiederherstellen: { 'athlete:x1': true },
      am: T2,
    });
    expect(planMerge(restoredHere, marksOld).loeschvorschlaege).toEqual([]);
    expect(planMerge(withX(), marksOld).loeschvorschlaege).toHaveLength(1); // unrestored: asked
  });

  it('a newer removal after the restoring is a question again', () => {
    const restoredOnB = merged(removedAt(withX(), T1), withX(), {
      wiederherstellen: { 'athlete:x1': true },
      am: T2,
    });
    const removedAgain = removedAt(restoredOnB, T3);
    expect(removedAgain.restored).toBeUndefined(); // the newest decision counts
    const onA = merged(withX(), restoredOnB); // A learns the restoring
    expect(onA.restored).toHaveLength(1);
    const plan = planMerge(onA, removedAgain);
    expect(plan.loeschvorschlaege.map((v) => v.schluessel)).toEqual(['athlete:x1']);
    // not accepted: stays, still holds its restoring
    const kept = merged(onA, removedAgain);
    expect(kept.athletes).toHaveLength(1);
    // „Behalten“ answers the newer mark too: the restoring moves to the time of that mark
    expect(kept.restored).toEqual([{ kind: 'athlete', id: 'x1', at: T3 }]);
    // accepted: removed, the restoring is replaced by the newer mark
    const gone = merged(onA, removedAgain, { loeschen: { 'athlete:x1': true } });
    expect(gone.athletes).toEqual([]);
    expect(gone.restored).toBeUndefined();
    expect(gone.removed).toEqual([{ kind: 'athlete', id: 'x1', at: T3, groupIds: [] }]);
  });

  it('a removal mark of the same time as the restoring is answered, a later one is not', () => {
    const r = merged(removedAt(withX(), T1), withX(), {
      wiederherstellen: { 'athlete:x1': true },
      am: T2,
    });
    expect(questions(r, removedAt(withX(), T2))).toBe(0);
    expect(questions(r, removedAt(withX(), '2026-12-01T11:00:00.001Z'))).toBe(1);
  });

  it('works for measurements and groups too', () => {
    const w = book({
      athletes: [X],
      groups: [{ id: 'g', name: 'G', athleteIds: ['x1'] }],
      measurements: [sprint('mx', 'x1')],
    });
    const gone = workbookReducer(
      workbookReducer(w, { type: 'removeMeasurement', measurementId: 'mx', at: T1 }),
      { type: 'removeGroup', groupId: 'g', at: T1 },
    );
    const back = merged(gone, w, {
      wiederherstellen: { 'measurement:mx': true, 'group:g': true },
      am: T2,
    });
    expect(back.restored?.map((r) => r.kind).sort()).toEqual(['group', 'measurement']);
    expect(back.removed).toBeUndefined();
    expect(questions(gone, back)).toBe(0);
    expect(merged(gone, back).measurements).toHaveLength(1);
  });

  it('nothing is lost: declining to restore keeps it removed and asks again', () => {
    const deleted = removedAt(withX(), T1);
    expect(merged(deleted, withX()).athletes).toEqual([]);
    expect(questions(deleted, withX())).toBe(1);
  });
});

const dev = (list: Workbook[], index: number): Workbook => {
  const found = list[index];
  if (!found) throw new Error('no device');
  return found;
};

describe('three or four devices converge in any order', () => {
  // A and C still have X (C with an extra value), B removed it at T1 and restores it from A at
  // T2, D removed it earlier on its own. Merged in any order (cautious defaults), every device ends
  // with X and no removal mark, and the last round asks nothing.
  const setup = () => {
    const a = withX();
    const c = withX({ measurements: [sprint('mx', 'x1'), sprint('mc', 'x1', 50)] });
    const d = removedAt(withX(), '2026-12-01T09:00:00.000Z');
    const b = merged(removedAt(withX(), T1), a, {
      wiederherstellen: { 'athlete:x1': true },
      am: T2,
    });
    return [a, b, c, d];
  };

  const rand = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  it('random merge orders end equal and finally ask nothing', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const next = rand(seed);
      const devices = setup();
      // before a device has heard of the restoring, an older mark of another device may still be
      // asked about (the cautious defaults keep everything); after a full round nothing is asked
      const step = (from: number, to: number, quiet = false) => {
        if (quiet) expect(questions(dev(devices, to), dev(devices, from))).toBe(0);
        devices[to] = merged(dev(devices, to), dev(devices, from));
      };
      for (let i = 0; i < 12; i++) {
        const from = Math.floor(next() * 4);
        const to = (from + 1 + Math.floor(next() * 3)) % 4;
        step(from, to);
      }
      for (let round = 0; round < 3; round++)
        for (let from = 0; from < 4; from++)
          for (let to = 0; to < 4; to++) if (from !== to) step(from, to, round === 2);
      for (const device of devices) {
        expect(device.athletes.map((x) => x.id)).toEqual(['x1']);
        expect(device.measurements.map((m) => m.id).sort()).toEqual(['mc', 'mx']);
        expect(device.removed).toBeUndefined();
        expect(device.restored).toEqual([{ kind: 'athlete', id: 'x1', at: T2 }]);
      }
    }
  });

  it('a newer removal after the restoring reaches every device as a question (any order)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const next = rand(seed);
      const devices = setup();
      for (let from = 0; from < 4; from++)
        for (let to = 0; to < 4; to++)
          if (from !== to) devices[to] = merged(dev(devices, to), dev(devices, from));
      devices[1] = removedAt(dev(devices, 1), T3); // B removes X again
      const order = [0, 2, 3].sort(() => next() - 0.5);
      for (const to of order) {
        const plan = planMerge(dev(devices, to), dev(devices, 1));
        expect(plan.loeschvorschlaege.map((v) => v.at)).toEqual([T3]);
        expect(plan.wiederherstellungen).toEqual([]);
      }
    }
  });
});

describe('group transfers carry only what belongs to the sent children', () => {
  it('filters aliases and restorings with the removal marks', () => {
    const w = book({
      athletes: [X, athlete({ id: 'y1', firstName: 'Yara' })],
      groups: [
        { id: 'g1', name: 'Eins', athleteIds: ['x1'] },
        { id: 'g2', name: 'Zwei', athleteIds: ['y1'] },
      ],
      aliases: [
        { id: 'q1', athleteId: 'x1' },
        { id: 'q2', athleteId: 'y1' },
      ],
      restored: [
        { kind: 'athlete', id: 'x1', at: T2 },
        { kind: 'athlete', id: 'y1', at: T2 },
      ],
    });
    const sent = selectGroups(w, ['g1']);
    expect(sent.aliases).toEqual([{ id: 'q1', athleteId: 'x1' }]);
    expect(sent.restored).toEqual([{ kind: 'athlete', id: 'x1', at: T2 }]);
  });
});
