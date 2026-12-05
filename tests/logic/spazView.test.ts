import { existsSync } from 'node:fs';
import { loadCatalogs } from '../../src/build/catalogFiles';
import { findRequirements } from '../../src/logic/catalog';
import { assembleCatalog } from '../../src/logic/catalogPackage';
import { formatMeasure, parseMeasure } from '../../src/logic/measure';
import {
  deriveByNumbers,
  numbersIn,
  spazText,
  spazView,
  type SpazRow,
} from '../../src/logic/spazView';
import type { Catalog, Measurement, Workbook } from '../../src/logic/types';
import { exerciseById } from '../../src/logic/catalog';
import { NOTE_TEXT } from '../../src/logic/evaluation';
import { PUBLIC_FILES, TEST_CATALOG, YEAR, athlete, sampleWorkbook } from '../fixtures/testCatalog';

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('missing');
  return value;
}

let next = 0;
function measured(
  catalog: Catalog,
  athleteId: string,
  exerciseId: string,
  input: string,
  extra: Partial<Measurement> = {},
): Measurement {
  const exercise = exerciseById(catalog, exerciseId);
  const parsed = parseMeasure(exercise?.measure ?? 'points', input);
  if (!parsed.ok) throw new Error(parsed.error);
  return { id: `s${++next}`, athleteId, exerciseId, value: parsed.value, ...extra };
}

const book = (...measurements: Measurement[]): Workbook => ({
  ...sampleWorkbook(),
  measurements,
});
const erika = () => must(sampleWorkbook().athletes[0]);
const max = () => must(sampleWorkbook().athletes[1]);
const row = (rows: readonly SpazRow[], group: string) =>
  must(rows.find((entry) => entry.group === group));

describe('numbersIn / deriveByNumbers', () => {
  it('writes numbers alike', () => {
    expect(numbersIn('3.000 m Lauf')).toEqual(['3000']);
    expect(numbersIn('Laufen (3000m)')).toEqual(['3000']);
    expect(numbersIn('Kugelstoßen (7,26 kg)')).toEqual(['7,26']);
    expect(numbersIn('Kugelstoßen (7,26kg)')).toEqual(['7,26']);
    expect(numbersIn('Laufen (800m)')).toEqual(['800']);
    expect(numbersIn('Gerätturnen')).toEqual([]);
  });
  it('derives only a unique fit', () => {
    const labels = ['Laufen (3000m)', 'Laufen (800m)'];
    expect(deriveByNumbers('800 m Lauf', labels)).toBe('Laufen (800m)');
    expect(deriveByNumbers('3.000 m Lauf', labels)).toBe('Laufen (3000m)');
    expect(deriveByNumbers('1.500 m Lauf', labels)).toBeNull();
    expect(deriveByNumbers('Lauf', labels)).toBeNull();
    expect(deriveByNumbers('800 m', ['Laufen (800m)', 'Gehen (800m)'])).toBeNull();
    expect(deriveByNumbers('2,5 km', ['Rad (2,5km)'])).toBe('Rad (2,5km)');
  });
});

describe('spazView', () => {
  it('shows a child without values as open, in the order of the groups', () => {
    const view = spazView(erika(), book(), TEST_CATALOG);
    expect(view.empty).toBe(true);
    expect(view.rows.map((entry) => [entry.group, entry.state])).toEqual([
      ['endurance', 'open'],
      ['strength', 'open'],
      ['speed', 'open'],
      ['coordination', 'open'],
    ]);
    expect(spazText('Erika', erika(), YEAR, view)).toBe(
      [
        'Erika (Jg. 2017, w) – Normal – 2026',
        'Ausdauer: offen',
        'Kraft: offen',
        'Schnelligkeit: offen',
        'Koordination: offen',
        '',
      ].join('\n'),
    );
  });

  it('names one SpAz label where the catalog knows one, derives by numbers where several fit', () => {
    const view = spazView(
      erika(),
      book(
        measured(TEST_CATALOG, 'p1', 'run-endurance', '4:30'),
        measured(TEST_CATALOG, 'p1', 'medicine-ball', '4,50'),
      ),
      TEST_CATALOG,
    );
    const endurance = row(view.rows, 'endurance');
    expect(endurance.name).toEqual({ kind: 'derived', label: 'Laufen (800m)' });
    expect(endurance.value).toBe('04:30');
    expect(endurance.level).toBe('silver');
    expect(row(view.rows, 'strength').name).toEqual({ kind: 'unique', label: 'Medizinballwurf' });
    expect(row(view.rows, 'strength').value).toBe('4,50');
    expect(view.empty).toBe(false);
    expect(view.undecided).toBe(0);
  });

  const noNumber: Catalog = (() => {
    const result = assembleCatalog({
      ...PUBLIC_FILES,
      localRequirements: {
        rows: [
          {
            exerciseId: 'run-endurance',
            track: 'regular',
            sex: 'w',
            ageFrom: 8,
            ageTo: 9,
            label: 'Ausdauerlauf',
            bronze: '05:33',
            silver: '04:52',
            gold: '04:12',
          },
        ],
      },
    });
    if (!result.ok) throw new Error(result.errors.join('\n'));
    return result.catalog;
  })();

  it('never guesses: several labels without a fitting number are all named', () => {
    const m = measured(noNumber, 'p1', 'run-endurance', '4:30');
    const view = spazView(erika(), book(m), noNumber);
    const endurance = row(view.rows, 'endurance');
    expect(endurance.name).toEqual({
      kind: 'choose',
      candidates: ['Laufen (3000m)', 'Laufen (800m)'],
    });
    expect(endurance.choiceKey).toBe(m.id);
    expect(view.undecided).toBe(1);
    const text = spazText('Erika', erika(), YEAR, view);
    expect(text).toContain(
      'Ausdauer: SpAz-Bezeichnung bitte wählen: Laufen (3000m) / Laufen (800m) (Laufen, Ausdauerlauf) | 04:30 | Silber',
    );
  });

  it("takes the examiner's choice, but only one of the candidates", () => {
    const m = measured(noNumber, 'p1', 'run-endurance', '4:30');
    const chosen = spazView(erika(), book(m), noNumber, { [m.id]: 'Laufen (800m)' });
    expect(row(chosen.rows, 'endurance').name).toEqual({ kind: 'chosen', label: 'Laufen (800m)' });
    expect(chosen.undecided).toBe(0);
    const foreign = spazView(erika(), book(m), noNumber, { [m.id]: 'Schwimmen (200m)' });
    expect(row(foreign.rows, 'endurance').name?.kind).toBe('choose');
  });

  it('states the label of the stored variant, not a guess from the child', () => {
    const m = measured(TEST_CATALOG, 'p1', 'run-endurance', '4:30', { variant: '800 m' });
    const view = spazView(erika(), book(m), TEST_CATALOG);
    expect(row(view.rows, 'endurance').name).toEqual({ kind: 'derived', label: 'Laufen (800m)' });
  });

  it('keeps the catalog note of a label as a hint', () => {
    const cycle: Catalog = (() => {
      const result = assembleCatalog({
        ...PUBLIC_FILES,
        localRequirements: {
          rows: [
            {
              exerciseId: 'cycle-sprint',
              track: 'mmb',
              sex: 'm',
              ageFrom: 18,
              ageTo: 29,
              classId: 'A',
              label: '200 m Radfahren',
              bronze: '61,7',
              silver: '52,3',
              gold: '43,9',
            },
          ],
        },
      });
      if (!result.ok) throw new Error(result.errors.join('\n'));
      return result.catalog;
    })();
    const subject = athlete({ id: 'p2', track: 'mmb', sex: 'm', birthYear: 2001, classIds: ['A'] });
    const m = measured(cycle, 'p2', 'cycle-sprint', '55,0');
    const view = spazView(subject, { ...book(m), athletes: [subject] }, cycle);
    const speed = row(view.rows, 'speed');
    expect(speed.name).toEqual({
      kind: 'unique',
      label: 'Radfahren / Dreirad / Tandem / Handbike - Langstrecke',
    });
    expect(speed.hints.join(' ')).toContain('vermutlich die Kurzstrecke');
  });

  it('gives the Ausgleichsbedingung its own line with the free text', () => {
    const workbook: Workbook = {
      ...book(),
      manualAssessments: [
        {
          id: 'a1',
          athleteId: 'p2',
          group: 'endurance',
          basis: 'compensation',
          condition: 'Ausdauerschwimmen 400 m statt 800 m',
          performance: '400 m in 11:20',
          setBy: 'Dr. Muster',
          level: 'silver',
        },
        {
          id: 'a2',
          athleteId: 'p2',
          group: 'strength',
          basis: 'combinedClasses',
          condition: 'A und H zusammen',
          performance: 'Wurf',
          setBy: 'Prüfer',
          level: null,
        },
      ],
    };
    const view = spazView(max(), workbook, TEST_CATALOG);
    const endurance = row(view.rows, 'endurance');
    expect(endurance.state).toBe('manual');
    expect(endurance.name).toEqual({ kind: 'manual', label: 'Ausgleichsbedingung' });
    const text = spazText('Max', max(), YEAR, view);
    expect(text).toContain(
      'Ausdauer: Ausgleichsbedingung | Bedingung: Ausdauerschwimmen 400 m statt 800 m | Leistung: 400 m in 11:20 | Festgelegt von: Dr. Muster | Ergebnis: Silber',
    );
    expect(text).toContain('Entscheidung offen');
    expect(text).toContain('Behindertensport');
    expect(row(view.rows, 'strength').hints).toContain('Die Entscheidung ist noch offen.');
  });

  it('follows the evaluation: manual decision > profile choice > best value', () => {
    const best = measured(TEST_CATALOG, 'p1', 'run-endurance', '4:30');
    const worse = measured(TEST_CATALOG, 'p1', 'run-endurance', '5:10');
    const workbook: Workbook = {
      ...book(best, worse),
      profileChoices: [{ athleteId: 'p1', group: 'endurance', measurementId: worse.id }],
    };
    expect(row(spazView(erika(), workbook, TEST_CATALOG).rows, 'endurance').value).toBe('05:10');
    expect(row(spazView(erika(), book(best, worse), TEST_CATALOG).rows, 'endurance').value).toBe(
      '04:30',
    );
  });

  it('carries the Endprofil hint when the chosen value is below the best, without limits', () => {
    const best = measured(TEST_CATALOG, 'p1', 'run-endurance', '4:30');
    const worse = measured(TEST_CATALOG, 'p1', 'run-endurance', '5:10');
    const workbook: Workbook = {
      ...book(best, worse),
      profileChoices: [{ athleteId: 'p1', group: 'endurance', measurementId: worse.id }],
    };
    const rows = spazView(erika(), workbook, TEST_CATALOG).rows;
    expect(row(rows, 'endurance').hints).toContain(NOTE_TEXT.choiceBelowBest);
    expect(
      row(spazView(erika(), book(best, worse), TEST_CATALOG).rows, 'endurance').hints,
    ).not.toContain(NOTE_TEXT.choiceBelowBest);
    expect(NOTE_TEXT.choiceBelowBest).not.toMatch(/\d/);
  });

  it('names the real reason for a profile-chosen value under a deactivated class', () => {
    const under = measured(TEST_CATALOG, 'p2', 'run-endurance', '4:45', { classId: 'H' });
    const workbook: Workbook = {
      ...book(under),
      athletes: sampleWorkbook().athletes.map((entry) =>
        entry.id === 'p2' ? { ...entry, inactiveClassIds: ['H'] } : entry,
      ),
      profileChoices: [{ athleteId: 'p2', group: 'endurance', measurementId: under.id }],
    };
    const child = must(workbook.athletes.find((entry) => entry.id === 'p2'));
    const endurance = row(spazView(child, workbook, TEST_CATALOG).rows, 'endurance');
    expect(endurance.state).toBe('value');
    expect(endurance.level).toBeNull();
    expect(endurance.hints).toContain(NOTE_TEXT.classInactive);
    expect(endurance.hints.join(' ')).not.toContain('unter Bronze');
  });

  it('prints a dash for an empty performance of an open entry', () => {
    const workbook: Workbook = {
      ...book(),
      manualAssessments: [
        {
          id: 'a1',
          athleteId: 'p2',
          group: 'endurance',
          basis: 'compensation',
          condition: 'Bedingung',
          performance: '',
          setBy: 'Prüfer',
          level: null,
        },
      ],
    };
    const text = spazText('Max', max(), YEAR, spazView(max(), workbook, TEST_CATALOG));
    expect(text).toContain('| Leistung: – |');
  });

  it('says so when values exist but none counts', () => {
    const slow = measured(TEST_CATALOG, 'p1', 'run-endurance', '9:59');
    const view = spazView(erika(), book(slow), TEST_CATALOG);
    const endurance = row(view.rows, 'endurance');
    expect(endurance.state).toBe('open');
    expect(endurance.hints.join(' ')).toContain('keiner erreicht Bronze');
  });

  it('works without a SpAz list', () => {
    const m = measured(TEST_CATALOG, 'p1', 'run-endurance', '4:30');
    const view = spazView(erika(), book(m), { ...TEST_CATALOG, spaz: null });
    expect(row(view.rows, 'endurance').name).toEqual({ kind: 'unknown' });
    expect(row(view.rows, 'endurance').hints).toContain('Der Katalog hat keine SpAz-Liste.');
  });

  it('is deterministic and carries no limits', () => {
    const workbook = book(
      measured(TEST_CATALOG, 'p1', 'run-endurance', '4:30'),
      measured(TEST_CATALOG, 'p1', 'medicine-ball', '4,50'),
      measured(TEST_CATALOG, 'p1', 'run-continuous', '17:30'),
    );
    const view = spazView(erika(), workbook, TEST_CATALOG);
    const text = spazText('Erika', erika(), YEAR, view);
    expect(spazText('Erika', erika(), YEAR, spazView(erika(), workbook, TEST_CATALOG))).toBe(text);
    expect(JSON.stringify(view)).not.toMatch(/thresholds|bronze":\d/i);
    for (const m of workbook.measurements) {
      const exercise = must(exerciseById(TEST_CATALOG, m.exerciseId));
      for (const requirement of findRequirements(TEST_CATALOG, {
        exerciseId: m.exerciseId,
        track: 'regular',
        sex: 'w',
        age: 9,
        classId: null,
      })) {
        const { bronze, silver, gold } = must(requirement.thresholds);
        for (const limit of [bronze, silver, gold]) {
          expect(text).not.toContain(formatMeasure(exercise.measure, limit));
        }
      }
    }
  });
});

const hasLocal = existsSync(new URL('../../catalog/local/2026.requirements.json', import.meta.url));

describe('real package (only where catalog/local exists)', () => {
  it.skipIf(!hasLocal)('derives every numbered regular variant to exactly one SpAz label', () => {
    const [catalog] = loadCatalogs(new URL('../../catalog', import.meta.url).pathname);
    expect(catalog).toBeDefined();
    const labels = must(catalog?.spaz ?? undefined).labels;
    const problems: string[] = [];
    for (const requirement of must(catalog).requirements) {
      if (requirement.track !== 'regular') continue;
      const exercise = must(exerciseById(must(catalog), requirement.exerciseId));
      const candidates = labels
        .filter(
          (entry) =>
            entry.track === 'regular' &&
            entry.group === exercise.group &&
            entry.exerciseIds.includes(exercise.id),
        )
        .map((entry) => entry.label);
      if (candidates.length < 2 || numbersIn(requirement.label).length === 0) continue;
      if (/Seilspringen|Pull-Ups/.test(candidates.join())) continue;
      if (deriveByNumbers(requirement.label, candidates) === null) {
        problems.push(`${exercise.id}: ${requirement.label}`);
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});
