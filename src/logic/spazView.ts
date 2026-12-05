// SpAz-Übertragungsansicht (Stufe 1): what a child achieved, per Disziplingruppe, named as SpAz
// names its disciplines, so the examiner can type it into SpAz (its import is switched off for
// examiners, see CLAUDE.md „Target systems“). Display and text only — nothing is sent anywhere and
// nothing is stored in the workbook. The result per group is the one of the evaluation (manual
// decision > profile choice > best value). No limits appear here: only the child's own values.
// Where the catalog knows several SpAz names for the exercise, the name is derived only if the
// numbers in it fit the variant exactly one way, otherwise the examiner is asked — never guessed.
import { combine } from './combinations.ts';
import { exerciseById, exerciseName, variantName } from './catalog.ts';
import { evaluateAthlete, NOTE_TEXT } from './evaluation.ts';
import { formatMeasure } from './measure.ts';
import { GROUPS, LEVELS } from './reference.ts';
import type {
  Athlete,
  Catalog,
  GroupId,
  Level,
  Measurement,
  SpazLabel,
  Workbook,
} from './types.ts';

/** How the SpAz name of a row came about (or why there is none yet). */
export type SpazName =
  /** The catalog knows exactly one SpAz name for this exercise. */
  | { kind: 'unique'; label: string }
  /** Several names, one fits the variant's numbers (distance, weight, …) and no other. */
  | { kind: 'derived'; label: string }
  /** Several names, the examiner chose one on the page (kept in page state only). */
  | { kind: 'chosen'; label: string }
  /** Several names and no safe way to tell — the examiner must choose. */
  | { kind: 'choose'; candidates: string[] }
  /** The „Ausgleichsbedingung“ entry of SpAz. */
  | { kind: 'manual'; label: string }
  /** SpAz's list (as far as the catalog knows it) has no entry for this. */
  | { kind: 'unknown' };

export interface SpazManual {
  basis: 'compensation' | 'combinedClasses';
  condition: string;
  performance: string;
  setBy: string;
  /** The examiner's decision; null while open. */
  level: Level | null;
}

export interface SpazRow {
  group: GroupId;
  groupLabel: string;
  state: 'open' | 'value' | 'manual';
  name: SpazName | null;
  /** The exercise as the app names it (variant included), for the examiner's orientation. */
  exercise: string | null;
  /** The value in card notation. */
  value: string | null;
  level: Level | null;
  manual: SpazManual | null;
  /** Page-state key of the choice (the counting measurement); null where nothing is asked. */
  choiceKey: string | null;
  hints: string[];
}

export interface SpazChildView {
  athleteId: string;
  rows: SpazRow[];
  /** No group has a value or a decision. */
  empty: boolean;
  /** Rows waiting for the examiner's choice of a SpAz name. */
  undecided: number;
}

/** Choices by `SpazRow.choiceKey` (a measurement id) → SpAz label. */
export type SpazChoices = Readonly<Record<string, string>>;

const levelLabel = (level: Level | null) =>
  level ? (LEVELS.find((entry) => entry.id === level)?.label ?? level) : null;

/** The numbers in a text, written alike: „3.000 m“ → 3000, „7,26 kg“ → 7,26, „800m“ → 800. */
export function numbersIn(text: string): string[] {
  const found = text.match(/\d+(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?/g) ?? [];
  return [
    ...new Set(
      found.map((entry) => (/^\d+(\.\d{3})+$/.test(entry) ? entry.replace(/\./g, '') : entry)),
    ),
  ].sort();
}

/**
 * The one label whose numbers equal the variant's numbers; null when there are none to compare, no
 * label fits, or more than one does.
 */
export function deriveByNumbers(variantText: string, labels: readonly string[]): string | null {
  const wanted = numbersIn(variantText);
  if (wanted.length === 0) return null;
  const fitting = labels.filter((label) => {
    const have = numbersIn(label);
    return have.length === wanted.length && have.every((entry, index) => entry === wanted[index]);
  });
  return fitting.length === 1 ? (fitting[0] ?? null) : null;
}

/** The variant a measurement was made under: the stored one, else the only option there is. */
function variantLabelOf(
  measurement: Measurement,
  athlete: Athlete,
  catalog: Catalog,
  year: number,
): string | null {
  if (measurement.variant !== undefined) return measurement.variant;
  const exercise = exerciseById(catalog, measurement.exerciseId);
  if (!exercise) return null;
  const chosen =
    measurement.classId !== undefined
      ? { ...athlete, classIds: [measurement.classId], inactiveClassIds: [] }
      : athlete;
  const combination = combine(chosen, exercise, catalog, year);
  if (combination.status !== 'possible' || combination.classDecisive) return null;
  const options = combination.variants.find((variant) => variant.options.length > 0)?.options ?? [];
  return options.length === 1 ? (options[0]?.label ?? null) : null;
}

function nameFor(
  candidates: readonly SpazLabel[],
  variantText: string | null,
  chosen: string | undefined,
): SpazName {
  const labels = candidates.map((entry) => entry.label);
  const [only] = labels;
  if (only !== undefined && labels.length === 1) return { kind: 'unique', label: only };
  if (labels.length === 0) return { kind: 'unknown' };
  if (chosen !== undefined && labels.includes(chosen)) return { kind: 'chosen', label: chosen };
  const derived = variantText === null ? null : deriveByNumbers(variantText, labels);
  return derived === null
    ? { kind: 'choose', candidates: labels }
    : { kind: 'derived', label: derived };
}

/** One child, per Disziplingruppe, in the order of the app's groups. */
export function spazView(
  athlete: Athlete,
  workbook: Workbook,
  catalog: Catalog,
  choices: SpazChoices = {},
): SpazChildView {
  const evaluation = evaluateAthlete(athlete, workbook, catalog);
  const labels = catalog.spaz?.labels ?? [];
  const rows: SpazRow[] = GROUPS.map((group) => {
    const result = evaluation.groups.find((entry) => entry.group === group.id);
    const base = {
      group: group.id,
      groupLabel: group.label,
      exercise: null,
      value: null,
      level: null,
      manual: null,
      choiceKey: null,
    };
    const hints: string[] = [];
    if (catalog.spaz === null) hints.push('Der Katalog hat keine SpAz-Liste.');

    if (result?.source === 'manual') {
      const assessment = workbook.manualAssessments.find((entry) => entry.id === result.sourceId);
      const manualLabel = labels.find(
        (entry) => entry.manual && entry.track === athlete.track && entry.group === group.id,
      );
      if (assessment?.level === null) hints.push('Die Entscheidung ist noch offen.');
      if (!manualLabel) hints.push('SpAz kennt hier keinen Eintrag „Ausgleichsbedingung“.');
      return {
        ...base,
        state: 'manual' as const,
        name: manualLabel
          ? { kind: 'manual' as const, label: manualLabel.label }
          : { kind: 'unknown' as const },
        level: assessment?.level ?? null,
        manual: assessment
          ? {
              basis: assessment.basis,
              condition: assessment.condition,
              performance: assessment.performance,
              setBy: assessment.setBy,
              level: assessment.level,
            }
          : null,
        hints,
      };
    }

    const measurement =
      result?.source === 'measurement'
        ? workbook.measurements.find((entry) => entry.id === result.sourceId)
        : undefined;
    const exercise = measurement && exerciseById(catalog, measurement.exerciseId);
    if (!measurement || !exercise) {
      const unrated = workbook.measurements.some(
        (entry) =>
          entry.athleteId === athlete.id &&
          exerciseById(catalog, entry.exerciseId)?.group === group.id,
      );
      if (unrated) hints.push('Es gibt Werte, aber keiner erreicht Bronze oder ist auswertbar.');
      return { ...base, state: 'open' as const, name: null, hints };
    }

    const variant = variantLabelOf(measurement, athlete, catalog, workbook.year);
    const variantText = variant === null ? null : variantName(catalog, exercise.id, variant);
    const candidates = labels.filter(
      (entry) =>
        !entry.manual &&
        entry.track === athlete.track &&
        entry.group === group.id &&
        entry.exerciseIds.includes(exercise.id),
    );
    const name = nameFor(candidates, variantText, choices[measurement.id]);
    if (name.kind === 'unknown' && catalog.spaz !== null) {
      hints.push('SpAz-Bezeichnung nicht bekannt – in SpAz selbst suchen.');
    }
    // notes of the catalog travel with the label they belong to
    const shown = name.kind === 'choose' ? name.candidates : 'label' in name ? [name.label] : [];
    for (const entry of candidates) {
      if (entry.note && shown.includes(entry.label) && !hints.includes(entry.note)) {
        hints.push(entry.note);
      }
    }
    if (result?.level === null) {
      // the real reason, where the evaluation gave one for exactly this measurement
      const why = evaluation.notes.find((note) => note.measurementId === measurement.id);
      hints.push(why ? NOTE_TEXT[why.code] : 'Der Wert liegt unter Bronze.');
    }
    if (evaluation.notes.some((n) => n.code === 'choiceBelowBest' && n.group === group.id)) {
      hints.push(NOTE_TEXT.choiceBelowBest);
    }
    const trackName = exerciseName(exercise, athlete.track);
    return {
      ...base,
      state: 'value' as const,
      name,
      exercise:
        variantText !== null && variantText !== trackName
          ? `${trackName}, ${variantText}`
          : trackName,
      value: formatMeasure(exercise.measure, measurement.value),
      level: result?.level ?? null,
      choiceKey: name.kind === 'choose' || name.kind === 'chosen' ? measurement.id : null,
      hints,
    };
  });
  return {
    athleteId: athlete.id,
    rows,
    empty: rows.every((row) => row.state === 'open'),
    undecided: rows.filter((row) => row.name?.kind === 'choose').length,
  };
}

export const SPAZ_TRACK_TEXT = { regular: 'Normal', mmb: 'Behindertensport' } as const;

/** The name part of a row in the text, with what is still open said plainly. */
export function spazNameText(row: SpazRow): string {
  const { name } = row;
  if (!name) return '';
  switch (name.kind) {
    case 'unique':
    case 'derived':
    case 'chosen':
    case 'manual':
      return name.label;
    case 'choose':
      return `SpAz-Bezeichnung bitte wählen: ${name.candidates.join(' / ')}`;
    case 'unknown':
      return 'SpAz-Bezeichnung unbekannt';
  }
}

/** The text for one child, to copy: one line per Disziplingruppe, hints indented below. Deterministic. */
export function spazText(
  childLabel: string,
  athlete: Athlete,
  year: number,
  view: SpazChildView,
): string {
  const lines = [
    `${childLabel} (Jg. ${athlete.birthYear}, ${athlete.sex}) – ${SPAZ_TRACK_TEXT[athlete.track]} – ${year}`,
  ];
  for (const row of view.rows) {
    if (row.state === 'open') {
      lines.push(`${row.groupLabel}: offen`);
    } else if (row.state === 'manual' && row.manual) {
      lines.push(
        `${row.groupLabel}: ${spazNameText(row)} | Bedingung: ${row.manual.condition} | Leistung: ${row.manual.performance === '' ? '–' : row.manual.performance} | Festgelegt von: ${row.manual.setBy} | ${
          row.manual.level ? `Ergebnis: ${levelLabel(row.manual.level)}` : 'Entscheidung offen'
        }`,
      );
    } else {
      const own = row.exercise ? ` (${row.exercise})` : '';
      lines.push(
        `${row.groupLabel}: ${spazNameText(row)}${row.name?.kind === 'choose' || row.name?.kind === 'unknown' ? own : ''} | ${row.value ?? ''} | ${levelLabel(row.level) ?? 'ohne Stufe'}`,
      );
    }
    for (const hint of row.hints) lines.push(`  Hinweis: ${hint}`);
  }
  return `${lines.join('\n')}\n`;
}
