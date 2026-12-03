// Form of the Ausgleichsbedingung (Einstufung Stufe 2, 2026-12-03). Invented texts, no limits.
import { evaluateAthlete } from '../../src/logic/evaluation';
import { parseWorkbook, serializeWorkbook } from '../../src/logic/fileFormat';
import {
  MANUAL_PAPER_NOTICE,
  MAX_CONDITION,
  assessmentsOf,
  changedManualAssessment,
  checkManual,
  emptyManualInput,
  inputOfManual,
  manualLines,
  manualOffer,
  newManualAssessment,
  type ManualInput,
} from '../../src/logic/manualForm';
import { applyMerge, planMerge } from '../../src/logic/merge';
import { spazText, spazView } from '../../src/logic/spazView';
import { packText, readTransferText } from '../../src/logic/transfer';
import type { GroupId, ManualAssessment, Workbook } from '../../src/logic/types';
import { workbookReducer } from '../../src/logic/workbook';
import { PUBLIC_CATALOG, TEST_CATALOG, sampleWorkbook, YEAR } from '../fixtures/testCatalog';

const filled = (patch: Partial<ManualInput> = {}): ManualInput => ({
  basis: 'compensation',
  condition: 'Eine ruhigere Übungsform, mit dem Arzt abgesprochen',
  performance: 'in der Form durchgeführt',
  setBy: 'Frau Muster',
  level: 'silver',
  ...patch,
});

function made(input: ManualInput = filled(), group: GroupId = 'endurance'): ManualAssessment {
  const checked = checkManual(input);
  if (!checked.ok) throw new Error(checked.errors.join('; '));
  return newManualAssessment(checked.value, 'p2', group, 'aus-1', '2026-12-03');
}

describe('checkManual', () => {
  it('takes a complete entry and cleans the text', () => {
    const checked = checkManual(
      filled({ condition: '  Eine   Form \n anders ', setBy: ' Frau  Muster ' }),
    );
    expect(checked).toEqual({
      ok: true,
      value: {
        basis: 'compensation',
        condition: 'Eine Form anders',
        performance: 'in der Form durchgeführt',
        setBy: 'Frau Muster',
        level: 'silver',
      },
    });
  });

  it('names every reason at once, in the order of the fields', () => {
    const checked = checkManual({ ...emptyManualInput(), level: 'gold' });
    expect(checked.ok).toBe(false);
    if (checked.ok) return;
    expect(checked.errors).toEqual([
      'Art wählen: Ausgleichsbedingung oder Klassenkombination.',
      'Bedingung fehlt (was wurde festgelegt?).',
      'Leistung fehlt – ohne Leistung bleibt die Entscheidung offen (Stufe „offen“).',
      '„Festgelegt von“ fehlt (Prüfer*in oder Arzt/Ärztin).',
    ]);
  });

  it('allows „Entscheidung offen“ without a performance', () => {
    const checked = checkManual(filled({ performance: '', level: null }));
    expect(checked.ok && checked.value.level).toBeNull();
  });

  it('refuses over-long texts, never cuts them', () => {
    const checked = checkManual(filled({ condition: 'x'.repeat(MAX_CONDITION + 1) }));
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errors[0]).toContain('Bedingung zu lang');
  });

  it('does not judge the level against the text: any combination is the examiner’s', () => {
    for (const level of ['bronze', 'silver', 'gold', null] as const) {
      expect(checkManual(filled({ level })).ok).toBe(true);
    }
    for (const basis of ['compensation', 'combinedClasses'] as const) {
      expect(checkManual(filled({ basis })).ok).toBe(true);
    }
  });
});

describe('entries', () => {
  it('builds a new entry with date, and a change keeps child, group, id and date', () => {
    const entry = made();
    expect(entry).toMatchObject({
      id: 'aus-1',
      athleteId: 'p2',
      group: 'endurance',
      date: '2026-12-03',
    });
    const checked = checkManual({ ...inputOfManual(entry), level: null });
    if (!checked.ok) throw new Error('unexpected');
    expect(changedManualAssessment(entry, checked.value)).toEqual({ ...entry, level: null });
    expect(newManualAssessment(checked.value, 'p2', 'speed', 'x', 'kein Datum')).not.toHaveProperty(
      'date',
    );
  });

  it('shows the entry in words, open decisions as such', () => {
    expect(manualLines(made(filled({ basis: 'combinedClasses' })))).toEqual([
      'Art: Klassenkombination',
      'Bedingung: Eine ruhigere Übungsform, mit dem Arzt abgesprochen',
      'Leistung: in der Form durchgeführt',
      'Festgelegt von: Frau Muster',
      'Stufe: Silber',
    ]);
    expect(manualLines(made(filled({ performance: '', level: null }))).at(-1)).toBe(
      'Entscheidung offen',
    );
  });

  it('keeps the paper-card notice', () => {
    expect(MANUAL_PAPER_NOTICE).toContain('Ergebnis nur auf der Papierkarte');
    expect(MANUAL_PAPER_NOTICE).toContain('nur mit dem Endergebnis');
  });
});

describe('what is offered', () => {
  const [regular, mmb] = sampleWorkbook().athletes;
  if (!regular || !mmb) throw new Error('fixture');
  const empty = { manualAssessments: [] as ManualAssessment[] };

  it('offers a new entry for MmB only', () => {
    expect(manualOffer(mmb, empty, 'endurance')).toBe('new');
    expect(manualOffer(regular, empty, 'endurance')).toBe('none');
  });

  it('shows an existing entry whatever the track, and offers no second one', () => {
    const book = { manualAssessments: [made(), { ...made(), id: 'aus-2', athleteId: 'p1' }] };
    expect(manualOffer(mmb, book, 'endurance')).toBe('existing');
    expect(manualOffer(regular, book, 'endurance')).toBe('existing');
    expect(manualOffer(mmb, book, 'strength')).toBe('new');
    expect(assessmentsOf(book, 'p2', 'endurance')).toHaveLength(1);
  });
});

describe('workbook, evaluation and SpAz line use the entry unchanged', () => {
  const base = (): Workbook => sampleWorkbook();

  it('adds, changes and deletes through the reducer', () => {
    let book = workbookReducer(base(), { type: 'addManualAssessment', assessment: made() });
    expect(book.manualAssessments).toHaveLength(1);
    book = workbookReducer(book, {
      type: 'updateManualAssessment',
      assessment: { ...made(), level: 'gold' },
    });
    expect(book.manualAssessments.map((entry) => entry.level)).toEqual(['gold']);
    book = workbookReducer(book, { type: 'removeManualAssessment', assessmentId: 'aus-1' });
    expect(book.manualAssessments).toEqual([]);
  });

  it('decides the group in the evaluation, open blocks completion, paper card only', () => {
    const max = base().athletes[1];
    if (!max) throw new Error('fixture');
    const decided = { ...base(), manualAssessments: [made(filled({ level: 'gold' }))] };
    const result = evaluateAthlete(max, decided, TEST_CATALOG);
    expect(result.groups.find((entry) => entry.group === 'endurance')).toMatchObject({
      level: 'gold',
      source: 'manual',
      sourceId: 'aus-1',
    });
    expect(result.paperCardOnly).toBe(true);

    const open = { ...base(), manualAssessments: [made(filled({ performance: '', level: null }))] };
    const pending = evaluateAthlete(max, open, TEST_CATALOG);
    expect(pending.notes.map((note) => note.code)).toContain('manualOpen');
    expect(pending.complete).toBe(false);
  });

  it('gives the SpAz view its own line from the entry', () => {
    const max = base().athletes[1];
    if (!max) throw new Error('fixture');
    const book = { ...base(), manualAssessments: [made()] };
    const text = spazText('Max', max, YEAR, spazView(max, book, TEST_CATALOG));
    expect(text).toContain(
      'Bedingung: Eine ruhigere Übungsform, mit dem Arzt abgesprochen | Leistung: in der Form durchgeführt | Festgelegt von: Frau Muster | Ergebnis: Silber',
    );
  });
});

describe('round trip: file, transfer, merge', () => {
  const withEntry = (): Workbook => ({ ...sampleWorkbook(), manualAssessments: [made()] });

  it('survives the saved file, also a decision left open', () => {
    const book = {
      ...withEntry(),
      manualAssessments: [made(), made(filled({ performance: '', level: null }), 'speed')].map(
        (entry, i) => ({ ...entry, id: `aus-${i + 1}` }),
      ),
    };
    const back = parseWorkbook(serializeWorkbook(book), [PUBLIC_CATALOG]);
    expect(back.ok && back.workbook.manualAssessments).toEqual(book.manualAssessments);
  });

  it('survives the transfer text, new and changed', async () => {
    const book = withEntry();
    const back = await readTransferText(
      await packText(book, { session: 7 } as never),
      [PUBLIC_CATALOG],
      null,
    );
    expect(back.ok && back.workbook.manualAssessments).toEqual(book.manualAssessments);
    const changed = { ...book, manualAssessments: [{ ...made(), level: null, performance: '' }] };
    const again = await readTransferText(
      await packText(changed, { session: 8 } as never),
      [PUBLIC_CATALOG],
      null,
    );
    expect(again.ok && again.workbook.manualAssessments).toEqual(changed.manualAssessments);
  });

  it('merges a new entry in, and keeps a changed one local as a shown conflict', () => {
    const local = sampleWorkbook();
    const incoming = withEntry();
    const plan = planMerge(local, incoming);
    expect(plan.neu.wertungen).toHaveLength(1);
    const taken = applyMerge(local, plan, {});
    expect(taken.ok && taken.workbook.manualAssessments).toEqual(incoming.manualAssessments);

    const changed = { ...incoming, manualAssessments: [{ ...made(), level: 'gold' as const }] };
    const conflict = planMerge(incoming, changed);
    expect(conflict.konflikte.map((entry) => entry.schluessel)).toEqual(['wertung:aus-1']);
    const kept = applyMerge(incoming, conflict, {});
    expect(kept.ok && kept.workbook.manualAssessments.map((entry) => entry.level)).toEqual([
      'silver',
    ]);
  });
});
