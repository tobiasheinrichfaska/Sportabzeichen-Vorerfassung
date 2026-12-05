// Endprofil: weaker choice warns (never locks), stale choices are listed, attempts are told apart.
import { attemptLabel } from '../../src/logic/capture';
import { NOTE_TEXT, evaluateAthlete } from '../../src/logic/evaluation';
import { invalidChoices } from '../../src/logic/profile';
import { workbookReducer } from '../../src/logic/workbook';
import type { Catalog, Measurement, Workbook } from '../../src/logic/types';
import { TEST_CATALOG, sampleWorkbook } from '../fixtures/testCatalog';

const run = (id: string, value: number, extra: Partial<Measurement> = {}): Measurement => ({
  id,
  athleteId: 'p1',
  exerciseId: 'run-endurance',
  value,
  ...extra,
});
const withBook = (measurements: Measurement[], choiceId?: string): Workbook => ({
  ...sampleWorkbook(),
  measurements,
  profileChoices: choiceId
    ? [{ athleteId: 'p1', group: 'endurance', measurementId: choiceId }]
    : [],
});
const evaluate = (workbook: Workbook) => {
  const child = workbook.athletes.find((entry) => entry.id === 'p1');
  if (!child) throw new Error('fixture');
  return evaluateAthlete(child, workbook, TEST_CATALOG);
};

describe('choiceBelowBest', () => {
  const slow = run('slow', 290); // bronze
  const fast = run('fast', 250); // gold

  it('warns when the choice is below the best value, names the best, never blocks', () => {
    const result = evaluate(withBook([slow, fast], 'slow'));
    expect(result.groups.find((g) => g.group === 'endurance')).toMatchObject({
      sourceId: 'slow',
      chosen: true,
    });
    expect(result.notes).toEqual([
      { code: 'choiceBelowBest', measurementId: 'fast', group: 'endurance' },
    ]);
    expect(NOTE_TEXT.choiceBelowBest.length).toBeGreaterThan(10);
  });

  it('keeps the choice when a better value comes later, with the hint', () => {
    const before = evaluate(withBook([slow], 'slow'));
    expect(before.notes).toEqual([]);
    const after = evaluate(withBook([slow, fast], 'slow'));
    expect(after.groups.find((g) => g.group === 'endurance')?.sourceId).toBe('slow');
    expect(after.notes.map((n) => n.code)).toEqual(['choiceBelowBest']);
  });

  it('is silent when the choice is the best or equal in level', () => {
    expect(evaluate(withBook([slow, fast], 'fast')).notes).toEqual([]);
    expect(evaluate(withBook([run('a', 250), run('b', 251)], 'b')).notes).toEqual([]);
  });

  it('warns for a choice below Bronze', () => {
    const none = run('none', 900);
    expect(evaluate(withBook([none, slow], 'none')).notes.map((n) => n.code)).toEqual([
      'choiceBelowBest',
    ]);
  });
});

describe('invalidChoices', () => {
  it('lists gone, foreign and wrong-group choices, with a reason; valid ones not', () => {
    const base = withBook([run('ok', 250), { ...run('sp', 7), exerciseId: 'sprint' }]);
    const workbook: Workbook = {
      ...base,
      profileChoices: [
        { athleteId: 'p1', group: 'endurance', measurementId: 'ok' },
        { athleteId: 'p1', group: 'strength', measurementId: 'gone' },
        { athleteId: 'p1', group: 'endurance', measurementId: 'sp' },
        { athleteId: 'p2', group: 'endurance', measurementId: 'ok' },
        { athleteId: 'zz', group: 'endurance', measurementId: 'ok' },
      ],
    };
    expect(invalidChoices(workbook, TEST_CATALOG).map((c) => c.problem)).toEqual([
      'measurementMissing',
      'otherGroup',
      'otherChild',
      'athleteMissing',
    ]);
    expect(invalidChoices(workbook, TEST_CATALOG, 'p1').map((c) => c.problem)).toEqual([
      'measurementMissing',
      'otherGroup',
    ]);
  });

  it('"Wahl entfernen" (measurementId null) clears it and the evaluation is back to the best', () => {
    const workbook: Workbook = {
      ...withBook([run('ok', 250)]),
      profileChoices: [{ athleteId: 'p1', group: 'endurance', measurementId: 'gone' }],
    };
    expect(invalidChoices(workbook, TEST_CATALOG)).toHaveLength(1);
    const cleared = workbookReducer(workbook, {
      type: 'setProfileChoice',
      athleteId: 'p1',
      group: 'endurance',
      measurementId: null,
    });
    expect(invalidChoices(cleared, TEST_CATALOG)).toEqual([]);
  });
});

describe('attemptLabel', () => {
  const [first] = TEST_CATALOG.requirements;
  if (!first) throw new Error('fixture');
  const catalog: Catalog = {
    ...TEST_CATALOG,
    details: [
      { exerciseId: 'run-endurance', label: '800 m', title: 'Lauf 800 m', source: 'S' },
      { exerciseId: 'run-endurance', label: '3000 m', title: 'Lauf 3000 m', source: 'S' },
    ],
  };

  it('tells attempts of different variants apart, with class and German date', () => {
    const attempts: Measurement[] = [
      run('a', 250, { variant: '800 m' }),
      run('b', 250, { variant: '3000 m' }),
      run('c', 250, { variant: '800 m', classId: 'H' }),
      run('d', 250, { variant: '800 m', date: '2026-07-03' }),
      run('e', 250),
    ];
    const labels = attempts.map((m) => attemptLabel(m, catalog));
    expect(new Set(labels).size).toBe(attempts.length);
    expect(labels[3]).toContain('03.07.2026');
    expect(labels[2]).toContain('Klasse');
    expect(labels[0]).toContain('800 m');
    expect(labels[1]).toContain('3000 m');
  });

  it('names an unknown exercise instead of failing', () => {
    expect(attemptLabel(run('x', 1, { exerciseId: 'nope' }), catalog)).toBe('Unbekannte Übung');
  });
});
