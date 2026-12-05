import { parseWorkbook, serializeWorkbook } from '../../src/logic/fileFormat';
import { applyMerge, planMerge, previewMerge, type MergeDecisions } from '../../src/logic/merge';
import type { Workbook } from '../../src/logic/types';
import { emptyWorkbook, workbookReducer } from '../../src/logic/workbook';
import { athlete, TEST_CATALOG, YEAR } from '../fixtures/testCatalog';

const base = (): Workbook => ({
  ...emptyWorkbook(YEAR),
  athletes: [athlete({ id: 'a1', firstName: 'Mia' })],
  groups: [{ id: 'g1', name: 'Klasse 3a', athleteIds: ['a1'] }],
  measurements: [{ id: 'm1', athleteId: 'a1', exerciseId: 'sprint', value: 70 }],
});

function merged(local: Workbook, incoming: Workbook, decisions: MergeDecisions = {}): Workbook {
  const result = applyMerge(local, planMerge(local, incoming), decisions);
  if (!result.ok) throw new Error(result.errors.join('; '));
  return result.workbook;
}

/** Order of lists does not matter between devices. */
function normal(book: Workbook): unknown {
  const byId = <T extends { id: string }>(list: readonly T[]) =>
    [...list].sort((a, b) => a.id.localeCompare(b.id));
  return {
    ...book,
    athletes: byId(book.athletes),
    groups: byId(book.groups).map((g) => ({ ...g, athleteIds: [...g.athleteIds].sort() })),
    measurements: byId(book.measurements),
    manualAssessments: byId(book.manualAssessments),
    plans: [...book.plans].sort((a, b) =>
      `${a.athleteId}${a.exerciseId}`.localeCompare(`${b.athleteId}${b.exerciseId}`),
    ),
    removed: [...(book.removed ?? [])].sort((a, b) =>
      `${a.kind}${a.id}`.localeCompare(`${b.kind}${b.id}`),
    ),
  };
}

const withoutAliases = (book: Workbook): Workbook => {
  const { aliases: _aliases, ...rest } = book;
  void _aliases;
  return rest;
};

describe('planMerge / applyMerge — basics', () => {
  it('a workbook merged with itself changes nothing and is all „gleich“', () => {
    const book = base();
    const plan = planMerge(book, book);
    expect(plan.neu.kinder).toEqual([]);
    expect(plan.gleich).toMatchObject({ kinder: 1, messwerte: 1, gruppen: 1 });
    expect(plan.konflikte).toEqual([]);
    expect(normal(merged(book, book))).toEqual(normal(book));
  });

  it('unites new children, measurements, groups and plans by id', () => {
    const local = base();
    const incoming: Workbook = {
      ...base(),
      athletes: [...base().athletes, athlete({ id: 'b2', firstName: 'Paul', sex: 'm' })],
      groups: [{ id: 'g1', name: 'Klasse 3a', athleteIds: ['a1', 'b2'] }],
      measurements: [
        ...base().measurements,
        { id: 'm2', athleteId: 'b2', exerciseId: 'sprint', value: 65 },
        { id: 'm3', athleteId: 'a1', exerciseId: 'sprint', value: 68 },
      ],
      plans: [{ athleteId: 'b2', exerciseId: 'sprint' }],
    };
    const result = merged(local, incoming);
    expect(result.athletes.map((a) => a.id).sort()).toEqual(['a1', 'b2']);
    expect(result.measurements.map((m) => m.id).sort()).toEqual(['m1', 'm2', 'm3']);
    expect(result.groups[0]?.athleteIds).toEqual(['a1', 'b2']);
    expect(result.plans).toEqual([{ athleteId: 'b2', exerciseId: 'sprint' }]);
  });

  it('keeps both attempts of the same child and exercise with different values', () => {
    const incoming = {
      ...base(),
      measurements: [{ id: 'x9', athleteId: 'a1', exerciseId: 'sprint', value: 71 }],
    };
    const result = merged(base(), incoming);
    expect(result.measurements.map((m) => m.value).sort()).toEqual([70, 71]);
  });

  it('is idempotent: taking the same workbook twice changes nothing more', () => {
    const incoming: Workbook = {
      ...base(),
      athletes: [...base().athletes, athlete({ id: 'b2', firstName: 'Mia' })],
      measurements: [{ id: 'm9', athleteId: 'b2', exerciseId: 'sprint', value: 60 }],
      plans: [{ athleteId: 'b2', exerciseId: 'sprint' }],
    };
    const once = merged(base(), incoming);
    const twice = merged(once, incoming);
    expect(normal(twice)).toEqual(normal(once));
    expect(planMerge(once, incoming).neu.kinder).toEqual([]);
  });

  it('needs a confirmation for another exam year', () => {
    const other = { ...base(), year: 2025 };
    const plan = planMerge(base(), other);
    expect(plan.warnungen.some((w) => w.art === 'jahr')).toBe(true);
    expect(applyMerge(base(), plan, {}).ok).toBe(false);
    expect(applyMerge(base(), plan, { jahrBestaetigt: true }).ok).toBe(true);
  });
});

describe('merge — three devices', () => {
  it('gives the same result whatever order two others come in', () => {
    const a = base();
    const b: Workbook = {
      ...base(),
      athletes: [...base().athletes, athlete({ id: 'b', firstName: 'Ben', sex: 'm' })],
      groups: [{ id: 'g1', name: 'Klasse 3a', athleteIds: ['a1', 'b'] }],
      measurements: [
        ...base().measurements,
        { id: 'mb', athleteId: 'b', exerciseId: 'sprint', value: 1 },
      ],
    };
    const c: Workbook = {
      ...base(),
      athletes: [...base().athletes, athlete({ id: 'c', firstName: 'Cleo' })],
      groups: [
        { id: 'g1', name: 'Klasse 3a', athleteIds: ['a1', 'c'] },
        { id: 'g2', name: 'AG', athleteIds: ['c'] },
      ],
      measurements: [
        ...base().measurements,
        { id: 'mc', athleteId: 'c', exerciseId: 'sprint', value: 2 },
      ],
      plans: [{ athleteId: 'c', exerciseId: 'sprint' }],
    };
    const bc = merged(merged(a, b), c);
    const cb = merged(merged(a, c), b);
    expect(normal(bc)).toEqual(normal(cb));
    expect(bc.athletes).toHaveLength(3);
  });
});

describe('merge — the same child under two ids', () => {
  const twin = (): Workbook => ({
    ...emptyWorkbook(YEAR),
    athletes: [athlete({ id: 'z1', firstName: 'MIA' })],
    groups: [{ id: 'gz', name: 'Anders', athleteIds: ['z1'] }],
    measurements: [{ id: 'mz', athleteId: 'z1', exerciseId: 'sprint', value: 66 }],
    plans: [{ athleteId: 'z1', exerciseId: 'sprint' }],
    profileChoices: [{ athleteId: 'z1', group: 'speed', measurementId: 'mz' }],
    manualAssessments: [
      {
        id: 'w1',
        athleteId: 'z1',
        group: 'endurance',
        basis: 'compensation',
        condition: 'c',
        performance: 'p',
        setBy: 's',
        level: null,
      },
    ],
  });

  it('asks and, undecided, adds the child separately — never merges by itself', () => {
    const plan = planMerge(base(), twin());
    expect(plan.kandidaten).toMatchObject([{ art: 'kind', eingehendId: 'z1', lokalIds: ['a1'] }]);
    const result = merged(base(), twin());
    expect(result.athletes.map((a) => a.id).sort()).toEqual(['a1', 'z1']);
  });

  it('with „dasselbe Kind“ rewrites every reference', () => {
    const result = merged(base(), twin(), { kinder: { z1: 'a1' } });
    expect(result.athletes.map((a) => a.id)).toEqual(['a1']);
    expect(result.measurements.find((m) => m.id === 'mz')?.athleteId).toBe('a1');
    expect(result.plans).toEqual([{ athleteId: 'a1', exerciseId: 'sprint' }]);
    expect(result.profileChoices).toEqual([
      { athleteId: 'a1', group: 'speed', measurementId: 'mz' },
    ]);
    expect(result.manualAssessments[0]?.athleteId).toBe('a1');
    expect(result.groups.find((g) => g.id === 'gz')?.athleteIds).toEqual(['a1']);
    // the old id survives only as the remembered alias, in no reference
    expect(result.aliases).toEqual([{ id: 'z1', athleteId: 'a1' }]);
    const text = serializeWorkbook(withoutAliases(result));
    expect(text).not.toContain('"z1"');
    expect(parseWorkbook(text, [TEST_CATALOG]).ok).toBe(true);
  });

  it('refuses a local id that is no candidate', () => {
    const result = applyMerge(base(), planMerge(base(), twin()), { kinder: { z1: 'nope' } });
    expect(result.ok).toBe(false);
  });

  it('another sex or birth year is no candidate', () => {
    const other = {
      ...twin(),
      athletes: [athlete({ id: 'z1', firstName: 'Mia', birthYear: 2016 })],
    };
    expect(planMerge(base(), other).kandidaten).toEqual([]);
  });

  it('asks before joining same-named groups of another id', () => {
    const incoming: Workbook = {
      ...base(),
      groups: [{ id: 'gx', name: 'klasse 3A', athleteIds: ['a1'] }],
    };
    const local = { ...base(), groups: [{ id: 'g1', name: 'Klasse 3a', athleteIds: [] }] };
    expect(planMerge(local, incoming).kandidaten.map((k) => k.art)).toEqual(['gruppe']);
    expect(merged(local, incoming).groups).toHaveLength(2);
    const joined = merged(local, incoming, { gruppen: { gx: 'g1' } });
    expect(joined.groups).toEqual([{ id: 'g1', name: 'Klasse 3a', athleteIds: ['a1'] }]);
  });
});

describe('merge — differing fields of one child', () => {
  const mmb = (consent: boolean, classes: string[]): Workbook => ({
    ...emptyWorkbook(YEAR),
    athletes: [
      athlete({
        id: 'p',
        track: 'mmb',
        classIds: classes,
        consentOnFile: consent,
        swimProofYear: 2024,
      }),
    ],
  });

  it('keeps local by default and lists the conflict', () => {
    const plan = planMerge(mmb(false, ['A']), mmb(true, ['A', 'H']));
    expect(plan.konflikte.map((k) => k.schluessel).sort()).toEqual(['p:einwilligung', 'p:klassen']);
    const result = merged(mmb(false, ['A']), mmb(true, ['A', 'H']));
    expect(result.athletes[0]).toMatchObject({ consentOnFile: false, classIds: ['A'] });
  });

  it('takes the other side per field when decided', () => {
    const result = merged(mmb(false, ['A']), mmb(true, ['A', 'H']), {
      felder: { 'p:klassen': 'eingehend' },
    });
    expect(result.athletes[0]).toMatchObject({ consentOnFile: false, classIds: ['A', 'H'] });
  });

  it('never replaces a consent „ja“ by „nein“', () => {
    const plan = planMerge(mmb(true, ['A']), mmb(false, ['A']));
    expect(plan.konflikte[0]).toMatchObject({ feld: 'einwilligung', entscheidbar: false });
    const refused = applyMerge(mmb(true, ['A']), plan, {
      felder: { 'p:einwilligung': 'eingehend' },
    });
    expect(refused.ok).toBe(false);
    expect(merged(mmb(true, ['A']), mmb(false, ['A'])).athletes[0]?.consentOnFile).toBe(true);
  });

  it('takes the swim proof as one piece', () => {
    const local = mmb(false, []);
    const incoming: Workbook = {
      ...local,
      athletes: [
        athlete({ id: 'p', track: 'mmb', swimProofYear: 2026, swimProofWay: 'badgeRescue' }),
      ],
    };
    const taken = merged(local, incoming, { felder: { 'p:schwimmnachweis': 'eingehend' } });
    expect(taken.athletes[0]).toMatchObject({ swimProofYear: 2026, swimProofWay: 'badgeRescue' });
  });

  it('keeps the local profile choice and manual assessment in a conflict, and shows them', () => {
    const local: Workbook = {
      ...base(),
      measurements: [
        { id: 'm1', athleteId: 'a1', exerciseId: 'sprint', value: 70 },
        { id: 'm2', athleteId: 'a1', exerciseId: 'sprint', value: 60 },
      ],
      profileChoices: [{ athleteId: 'a1', group: 'speed', measurementId: 'm1' }],
    };
    const incoming: Workbook = {
      ...local,
      profileChoices: [{ athleteId: 'a1', group: 'speed', measurementId: 'm2' }],
    };
    const plan = planMerge(local, incoming);
    expect(plan.konflikte).toMatchObject([{ feld: 'Profilwahl speed', entscheidbar: false }]);
    expect(merged(local, incoming).profileChoices).toEqual(local.profileChoices);
  });
});

describe('merge — references to missing children', () => {
  it('refuses them and names them', () => {
    const incoming: Workbook = {
      ...base(),
      measurements: [{ id: 'bad', athleteId: 'ghost', exerciseId: 'sprint', value: 1 }],
      plans: [{ athleteId: 'ghost', exerciseId: 'sprint' }],
      groups: [{ id: 'g1', name: 'Klasse 3a', athleteIds: ['ghost'] }],
    };
    const plan = planMerge(base(), incoming);
    expect(plan.warnungen.filter((w) => w.art === 'abgewiesen')).toHaveLength(3);
    const result = merged(base(), incoming);
    expect(result.measurements.map((m) => m.id)).toEqual(['m1']);
    expect(parseWorkbook(serializeWorkbook(result), [TEST_CATALOG]).ok).toBe(true);
  });
});

describe('merge — removals', () => {
  const removedOn = (book: Workbook, ...actions: Parameters<typeof workbookReducer>[1][]) =>
    actions.reduce(workbookReducer, book);

  it('writes marks when removing a child, measurement or group', () => {
    const book = removedOn(
      { ...base(), athletes: [...base().athletes, athlete({ id: 'b', firstName: 'Ben' })] },
      { type: 'removeMeasurement', measurementId: 'm1', at: 't1' },
      { type: 'removeAthlete', athleteId: 'b', at: 't2' },
      { type: 'removeGroup', groupId: 'g1', at: 't3' },
    );
    expect(book.removed).toEqual([
      { kind: 'measurement', id: 'm1', at: 't1', athleteId: 'a1' },
      { kind: 'athlete', id: 'b', at: 't2', groupIds: [] },
      { kind: 'group', id: 'g1', at: 't3' },
    ]);
  });

  it('offers a removal as a question and deletes only when told', () => {
    const there = removedOn(base(), { type: 'removeMeasurement', measurementId: 'm1', at: 't' });
    const plan = planMerge(base(), there);
    expect(plan.loeschvorschlaege).toMatchObject([
      { schluessel: 'measurement:m1', kind: 'measurement' },
    ]);
    expect(merged(base(), there).measurements).toHaveLength(1);
    expect(merged(base(), there, { loeschen: { 'measurement:m1': true } }).measurements).toEqual(
      [],
    );
  });

  it('a removed child goes with everything of theirs, and the mark is kept for the next device', () => {
    const there = removedOn(base(), { type: 'removeAthlete', athleteId: 'a1', at: 't' });
    const result = merged(base(), there, { loeschen: { 'athlete:a1': true } });
    expect(result.athletes).toEqual([]);
    expect(result.measurements).toEqual([]);
    expect(result.groups[0]?.athleteIds).toEqual([]);
    expect(result.removed).toEqual([{ kind: 'athlete', id: 'a1', at: 't', groupIds: ['g1'] }]);
  });

  it('a mark for something already gone here is taken over without a question', () => {
    const here = removedOn(base(), { type: 'removeMeasurement', measurementId: 'm1', at: '' });
    const there = removedOn(base(), { type: 'removeMeasurement', measurementId: 'm1', at: 't' });
    const plan = planMerge(here, there);
    expect(plan.loeschvorschlaege).toEqual([]);
    // the later time of the two marks is kept, so every device ends with the same mark
    expect(merged(here, there).removed).toEqual([
      { kind: 'measurement', id: 'm1', at: 't', athleteId: 'a1' },
    ]);
    // a third device now learns of it from either one
    expect(planMerge(base(), merged(here, there)).loeschvorschlaege).toHaveLength(1);
  });

  it('does not bring back, unasked, what was removed here', () => {
    const here = removedOn(base(), {
      type: 'removeMeasurement',
      measurementId: 'm1',
      at: '2026-12-01T09:30:00Z',
    });
    const plan = planMerge(here, base());
    // the question carries the time of the removal HERE (it was always empty)
    expect(plan.wiederherstellungen).toMatchObject([
      { schluessel: 'measurement:m1', at: '2026-12-01T09:30:00Z' },
    ]);
    expect(merged(here, base()).measurements).toEqual([]);
    const back = merged(here, base(), { wiederherstellen: { 'measurement:m1': true } });
    expect(back.measurements.map((m) => m.id)).toEqual(['m1']);
    expect(back.removed ?? []).toEqual([]);
  });

  it('declining a removal is stable when merged again', () => {
    const there = removedOn(base(), { type: 'removeMeasurement', measurementId: 'm1', at: 't' });
    const once = merged(base(), there);
    expect(normal(merged(once, there))).toEqual(normal(once));
    const del = merged(base(), there, { loeschen: { 'measurement:m1': true } });
    expect(normal(merged(del, there, { loeschen: { 'measurement:m1': true } }))).toEqual(
      normal(del),
    );
  });

  it('removing an unknown id leaves no mark', () => {
    expect(
      workbookReducer(base(), { type: 'removeAthlete', athleteId: 'nope', at: '' }).removed,
    ).toBeUndefined();
  });
});

describe('file format — removal marks', () => {
  it('loads an old file without marks unchanged and round-trips marks', () => {
    const old = serializeWorkbook(base());
    const parsed = parseWorkbook(old, [TEST_CATALOG]);
    expect(parsed.ok && parsed.workbook.removed).toBeUndefined();
    const marked = {
      ...base(),
      removed: [{ kind: 'group' as const, id: 'old', at: '2026-12-03T10:00:00.000Z' }],
    };
    const again = parseWorkbook(serializeWorkbook(marked), [TEST_CATALOG]);
    expect(again.ok && again.workbook.removed).toEqual(marked.removed);
  });

  it('refuses broken or doubled marks', () => {
    const bad = (removed: unknown) =>
      parseWorkbook(JSON.stringify({ ...base(), removed }), [TEST_CATALOG]);
    expect(bad([{ kind: 'plan', id: 'x', at: '' }]).ok).toBe(false);
    expect(bad([{ kind: 'group', id: '', at: '' }]).ok).toBe(false);
    expect(bad([{ kind: 'group', id: 'x' }]).ok).toBe(false);
    expect(
      bad([
        { kind: 'group', id: 'x', at: '' },
        { kind: 'group', id: 'x', at: '' },
      ]).ok,
    ).toBe(false);
    expect(bad('x').ok).toBe(false);
  });
});

describe('reducer action merge', () => {
  it('takes the merge in, and a refused one changes nothing', () => {
    const incoming = { ...base(), year: 2025, measurements: [] };
    const plan = planMerge(base(), incoming);
    expect(workbookReducer(base(), { type: 'merge', plan, decisions: {} })).toEqual(base());
    const done = workbookReducer(base(), {
      type: 'merge',
      plan,
      decisions: { jahrBestaetigt: true },
    });
    expect(done.year).toBe(YEAR);
  });
});

describe('merge — several manual assessments for one child and group', () => {
  const entry = (
    id: string,
    level: 'silver' | 'gold' | null,
  ): Workbook['manualAssessments'][number] => ({
    id,
    athleteId: 'a1',
    group: 'endurance',
    basis: 'compensation',
    condition: `Bedingung ${id}`,
    performance: 'p',
    setBy: 's',
    level,
  });
  const withEntries = (...ids: [string, 'silver' | 'gold' | null][]): Workbook => ({
    ...base(),
    manualAssessments: ids.map(([id, level]) => entry(id, level)),
  });
  const counting = (book: Workbook) => book.manualAssessments.at(-1)?.id;

  it('asks which one counts and, undecided, keeps the local one counting — both stay', () => {
    const local = withEntries(['x', 'silver']);
    const incoming = withEntries(['y', 'gold']);
    const plan = planMerge(local, incoming);
    expect(plan.konflikte).toMatchObject([
      { schluessel: 'wertung-zaehlt:y', feld: 'zaehlendeWertung', entscheidbar: true },
    ]);
    const result = merged(local, incoming);
    expect(result.manualAssessments.map((a) => a.id).sort()).toEqual(['x', 'y']);
    expect(counting(result)).toBe('x');
  });

  it('lets the incoming one count only on an explicit answer, plan and apply agree', () => {
    const local = withEntries(['x', 'silver']);
    const incoming = withEntries(['y', 'gold']);
    const decisions: MergeDecisions = { felder: { 'wertung-zaehlt:y': 'eingehend' } };
    const result = merged(local, incoming, decisions);
    expect(result.manualAssessments.map((a) => a.id).sort()).toEqual(['x', 'y']);
    expect(counting(result)).toBe('y');
    const preview = previewMerge(local, planMerge(local, incoming), decisions);
    expect(preview.konflikte.map((c) => c.schluessel)).toEqual(['wertung-zaehlt:y']);
    expect(preview.neu.wertungen.map((a) => a.id)).toEqual(['y']);
  });

  it('does not ask again for the same pair once merged, whichever way it was answered', () => {
    const local = withEntries(['x', 'silver']);
    const incoming = withEntries(['y', 'gold']);
    for (const decisions of [{}, { felder: { 'wertung-zaehlt:y': 'eingehend' as const } }]) {
      const after = merged(local, incoming, decisions);
      const again = planMerge(after, incoming);
      expect(again.konflikte).toEqual([]);
      expect(again.gleich.wertungen).toBe(1);
      expect(counting(merged(after, incoming))).toBe(counting(after));
    }
  });

  it('asks nothing where the child has no entry for that group yet, or the same entry', () => {
    expect(planMerge(base(), withEntries(['y', 'gold'])).konflikte).toEqual([]);
    expect(counting(merged(base(), withEntries(['y', 'gold'])))).toBe('y');
    const same = withEntries(['x', 'silver']);
    expect(planMerge(same, same).konflikte).toEqual([]);
  });

  it('puts earlier incoming entries behind the local counting one and asks once for the last', () => {
    const local = withEntries(['x', 'silver']);
    const incoming = withEntries(['y1', null], ['y2', 'gold']);
    expect(planMerge(local, incoming).konflikte).toHaveLength(1);
    expect(counting(merged(local, incoming))).toBe('x');
    const taken = merged(local, incoming, { felder: { 'wertung-zaehlt:y2': 'eingehend' } });
    expect(taken.manualAssessments.map((a) => a.id)).toEqual(['y1', 'x', 'y2']);
  });
});
