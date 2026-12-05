// Merging two workbooks (one device -> another, Tobias 2026-12). Pure, UI-free.
// Rules (his decisions): NEVER merge automatically — every doubt is a question; nothing is lost.
//  - the same id is the same record; measurements are unchangeable and united by id;
//  - a child with another id but the same first name + birth year + sex is a CANDIDATE: the examiner
//    says „dasselbe Kind“ (ids are rewritten everywhere) or „anderes Kind“ (default, nothing merged);
//  - differing fields of one child (classes, consent, swim proof, master data): the local value
//    stays unless decided per field; a consent „ja“ is never replaced by „nein“;
//  - groups: members are united; groups of the same name but another id only on request;
//  - plans are united; profile choices in conflict stay local (shown); manual assessments of another id
//    for a group that has one are a question (default: the local one keeps counting, both stay);
//  - another exam year: a warning that needs a confirmation;
//  - references to missing children are refused (named in the warnings);
//  - removals of the other device only come as a question (removal marks, `Workbook.removed`);
//  - „dasselbe Kind“ is remembered (`Workbook.aliases`: the other device's id -> the local child):
//    next time that id is recognised without a question, differing fields are still asked;
//    „anderes Kind“ is never remembered;
//  - taking a removed thing back leaves a restoring (`Workbook.restored`, with its time): a removal
//    mark that is not newer than it counts as answered on every device — no question again; a newer
//    removal is a question again.
// planMerge shows what would happen; applyMerge does it as decided. Both rest on one pass.
import type {
  Athlete,
  ChildAlias,
  AthleteGroup,
  ManualAssessment,
  Measurement,
  Plan,
  ProfileChoice,
  Removal,
  RemovalKind,
  Restoration,
  Workbook,
} from './types.ts';
import {
  isRestoredSince,
  notBefore,
  withLatest,
  withList,
  withoutAthlete,
  withoutGroup,
  withoutMeasurement,
} from './removal.ts';

/** The groups of fields of a child that are decided as one. */
export type AthleteField = 'stammdaten' | 'klassen' | 'einwilligung' | 'schwimmnachweis';

const FIELD_PARTS: Readonly<Record<AthleteField, readonly (keyof Athlete)[]>> = {
  stammdaten: ['firstName', 'birthYear', 'sex', 'dsaId', 'postalCode', 'city'],
  klassen: ['track', 'classIds', 'inactiveClassIds'],
  einwilligung: ['consentOnFile'],
  schwimmnachweis: ['swimProofYear', 'swimProofWay', 'firstTime'],
};
const FIELDS = Object.keys(FIELD_PARTS) as AthleteField[];

export type Side = 'lokal' | 'eingehend';

/** What the examiner decided. Whatever is missing takes the cautious default (nothing merged). */
export interface MergeDecisions {
  /** The other workbook is of another exam year and that is meant. */
  jahrBestaetigt?: boolean;
  /** Incoming child id -> id of the local child it is the same as; null / missing = another child. */
  kinder?: Record<string, string | null>;
  /** Incoming group id -> id of the local group to join; null / missing = a group of its own. */
  gruppen?: Record<string, string | null>;
  /** `<kindId>:<feld>` or `gruppe:<id>:name` -> which side counts; missing = local. */
  felder?: Record<string, Side>;
  /** `<kind>:<id>` -> true: removed on the other device, remove here too. Missing = keep. */
  loeschen?: Record<string, boolean>;
  /** `<kind>:<id>` -> true: removed here, but the other device has it — take it back. Missing = stays removed. */
  wiederherstellen?: Record<string, boolean>;
  /** The time of this merge (ISO); stamps restorings. Missing = the time of the removal taken back. */
  am?: string;
}

export interface Warnung {
  art: 'jahr' | 'abgewiesen' | 'abweichend' | 'klasseVerworfen';
  text: string;
}

export interface Konflikt {
  /** Key in `MergeDecisions.felder` (where `entscheidbar`). */
  schluessel: string;
  wo: string;
  feld: string;
  lokal: string;
  eingehend: string;
  /** false: the local value stays, shown only (profile choice, manual assessment, locked consent). */
  entscheidbar: boolean;
}

export interface Kandidat {
  art: 'kind' | 'gruppe';
  /** Key in `MergeDecisions.kinder` / `.gruppen`. */
  eingehendId: string;
  bezeichnung: string;
  /** Local ids it could be the same as. */
  lokalIds: readonly string[];
  /** Per local child: the fields that differ (decided afterwards under `<lokalId>:<feld>`). */
  felder: Readonly<Record<string, readonly AthleteField[]>>;
}

export interface Loeschvorschlag {
  /** Key in `MergeDecisions.loeschen` / `.wiederherstellen`. */
  schluessel: string;
  kind: RemovalKind;
  id: string;
  bezeichnung: string;
  at: string;
}

/** A child of the other device recognised from an earlier „dasselbe Kind“ — no question. */
export interface Erkannt {
  eingehendId: string;
  lokalId: string;
  bezeichnung: string;
  lokal: string;
}

export interface MergePlan {
  /** The other workbook; applyMerge works from it and from the current local one. */
  eingehend: Workbook;
  neu: {
    kinder: Athlete[];
    gruppen: AthleteGroup[];
    messwerte: Measurement[];
    plaene: Plan[];
    wertungen: ManualAssessment[];
    profilwahl: ProfileChoice[];
  };
  /** How many records are already the same here. */
  gleich: {
    kinder: number;
    gruppen: number;
    messwerte: number;
    plaene: number;
    wertungen: number;
    profilwahl: number;
  };
  konflikte: Konflikt[];
  kandidaten: Kandidat[];
  /** Removed on the other device, still here: „hier auch löschen?“ */
  loeschvorschlaege: Loeschvorschlag[];
  /** Removed here, still on the other device: „wieder übernehmen?“ (stays removed unless said). */
  wiederherstellungen: Loeschvorschlag[];
  warnungen: Warnung[];
  /** Children recognised as the same from an earlier answer (remembered, not asked again). */
  erkannt: Erkannt[];
}

export type MergeResult = { ok: true; workbook: Workbook } | { ok: false; errors: string[] };

const sameText = (a: string, b: string) => a.localeCompare(b, 'de', { sensitivity: 'base' }) === 0;

/** The twin rule of `twinHint`: same first name, birth year and sex. */
const isTwin = (a: Athlete, b: Athlete) =>
  sameText(a.firstName, b.firstName) && a.birthYear === b.birthYear && a.sex === b.sex;

const sortedIfList = (value: unknown) => (Array.isArray(value) ? [...value].sort() : value);

function partsOf(athlete: Athlete, field: AthleteField): unknown[] {
  return FIELD_PARTS[field].map((key) => sortedIfList(athlete[key]) ?? null);
}

const showParts = (athlete: Athlete, field: AthleteField) =>
  partsOf(athlete, field)
    .map((part) => (Array.isArray(part) ? part.join(', ') || '–' : String(part ?? '–')))
    .join(' · ');

function differingFields(a: Athlete, b: Athlete): AthleteField[] {
  return FIELDS.filter((f) => JSON.stringify(partsOf(a, f)) !== JSON.stringify(partsOf(b, f)));
}

/** Takes the parts of one field group from `from`, then restores what must hold for a child. */
function takeField(into: Athlete, from: Athlete, field: AthleteField): Athlete {
  const parts = FIELD_PARTS[field];
  const kept = Object.entries(into).filter(([key]) => !parts.some((part) => part === key));
  const taken = Object.entries(from).filter(([key]) => parts.some((part) => part === key));
  const next = Object.fromEntries([...kept, ...taken]) as unknown as Athlete;
  if (field !== 'klassen') return next;
  const classIds = next.track === 'mmb' ? next.classIds : [];
  return {
    ...next,
    classIds,
    inactiveClassIds: next.inactiveClassIds.filter((c) => classIds.includes(c)),
  };
}

const label = (a: Athlete) => `${a.firstName} (${a.birthYear})`;
const markKey = (kind: RemovalKind, id: string) => `${kind}:${id}`;

function run(
  local: Workbook,
  incoming: Workbook,
  d: MergeDecisions,
): { plan: Omit<MergePlan, 'eingehend'>; workbook: Workbook; errors: string[] } {
  const errors: string[] = [];
  const plan: Omit<MergePlan, 'eingehend'> = {
    neu: { kinder: [], gruppen: [], messwerte: [], plaene: [], wertungen: [], profilwahl: [] },
    gleich: { kinder: 0, gruppen: 0, messwerte: 0, plaene: 0, wertungen: 0, profilwahl: 0 },
    konflikte: [],
    kandidaten: [],
    loeschvorschlaege: [],
    wiederherstellungen: [],
    warnungen: [],
    erkannt: [],
  };
  const warn = (art: Warnung['art'], text: string) => plan.warnungen.push({ art, text });

  if (incoming.year !== local.year) {
    warn(
      'jahr',
      `Die andere Arbeitsmappe ist vom Prüfungsjahr ${incoming.year}, diese vom Jahr ${local.year}. Nur nach Bestätigung zusammenführen.`,
    );
    if (!d.jahrBestaetigt) errors.push('Anderes Prüfungsjahr: bitte bestätigen.');
  }

  // one child under several ids: the remembered „dasselbe Kind“ rows of both sides link the ids, so
  // a removal mark on any of them speaks for the child (a mark must not be dodged by an id)
  const links = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const)
      links.set(x, (links.get(x) ?? new Set<string>()).add(y));
  };
  for (const alias of [...(local.aliases ?? []), ...(incoming.aliases ?? [])])
    link(alias.id, alias.athleteId);
  const sameIds = (kind: RemovalKind, id: string): string[] => {
    if (kind !== 'athlete') return [id];
    const seen = new Set<string>([id]);
    for (const next of seen) for (const other of links.get(next) ?? []) seen.add(other);
    return [...seen];
  };

  // restorings of both sides, the latest per thing; a removal mark they are not older than is done
  let restorings: readonly Restoration[] = local.restored ?? [];
  for (const r of incoming.restored ?? []) restorings = withLatest(restorings, r);
  const isAnswered = (mark: Removal): boolean =>
    sameIds(mark.kind, mark.id).some((id) => isRestoredSince(restorings, { ...mark, id }));
  const restored = new Set<string>(); // keys of removals taken back
  const wantsBack = (kind: RemovalKind, id: string) =>
    d.wiederherstellen?.[markKey(kind, id)] === true;
  /** Answers every removal mark of the thing (all its ids) as of `at`, or of this merge if later. */
  const answer = (kind: RemovalKind, id: string, markAt: string): void => {
    const when = d.am !== undefined && notBefore(d.am, markAt) ? d.am : markAt;
    for (const other of sameIds(kind, id)) {
      restored.add(markKey(kind, other));
      restorings = withLatest(restorings, { kind, id: other, at: when });
    }
  };
  /** A record the other device has but this one removed: a question, never silently back. */
  const goneHere = (kind: RemovalKind, id: string, bezeichnung: string): boolean => {
    const ids = sameIds(kind, id);
    const mark = (local.removed ?? []).find((m) => m.kind === kind && ids.includes(m.id));
    if (!mark) return false;
    if (isAnswered(mark)) return false; // taken back elsewhere: answered
    const at = mark.at; // when it was removed HERE, for the question
    const key = markKey(kind, id);
    plan.wiederherstellungen.push({ schluessel: key, kind, id, bezeichnung, at });
    if (!wantsBack(kind, id)) return true;
    answer(kind, id, at);
    return false;
  };

  // ---- children
  const athletes = new Map(local.athletes.map((a) => [a.id, a]));
  const localIds = new Set(athletes.keys());
  const incomingIds = new Set(incoming.athletes.map((a) => a.id));
  const idMap = new Map<string, string>(); // incoming id -> id in the result
  // remembered „dasselbe Kind“: an incoming id that is a known alias of a local child (ours or,
  // the other way round, theirs) — only where the target is really here and not itself incoming
  const aliasTargets = (incomingId: string): string[] =>
    [
      ...(local.aliases ?? []).filter((a) => a.id === incomingId).map((a) => a.athleteId),
      ...(incoming.aliases ?? []).filter((a) => a.athleteId === incomingId).map((a) => a.id),
    ].filter((id) => id !== incomingId && localIds.has(id));
  const rememberedLocal = (incomingId: string): string | undefined =>
    aliasTargets(incomingId).find((id) => !incomingIds.has(id));
  const decidedFields = (athleteId: string, fields: readonly AthleteField[], inc: Athlete) => {
    for (const field of fields) {
      const own = athletes.get(athleteId);
      if (!own) continue;
      const key = `${athleteId}:${field}`;
      const locked = field === 'einwilligung' && own.consentOnFile && !inc.consentOnFile;
      plan.konflikte.push({
        schluessel: key,
        wo: label(own),
        feld: field,
        lokal: showParts(own, field),
        eingehend: showParts(inc, field),
        entscheidbar: !locked,
      });
      if (d.felder?.[key] !== 'eingehend') continue;
      if (locked) {
        errors.push(`${label(own)}: Die Einwilligung (ja) wird nicht durch „nein“ ersetzt.`);
        continue;
      }
      athletes.set(athleteId, takeField(own, inc, field));
    }
  };

  for (const inc of incoming.athletes) {
    const same = athletes.get(inc.id);
    if (same && localIds.has(inc.id)) {
      idMap.set(inc.id, inc.id);
      const fields = differingFields(same, inc);
      if (fields.length === 0) plan.gleich.kinder += 1;
      else decidedFields(inc.id, fields, inc);
      continue;
    }
    const remembered = rememberedLocal(inc.id);
    if (remembered !== undefined) {
      idMap.set(inc.id, remembered);
      const own = athletes.get(remembered) ?? inc;
      plan.erkannt.push({
        eingehendId: inc.id,
        lokalId: remembered,
        bezeichnung: label(inc),
        lokal: label(own),
      });
      const fields = differingFields(own, inc);
      if (fields.length === 0) plan.gleich.kinder += 1;
      else decidedFields(remembered, fields, inc);
      continue;
    }
    // a remembered target that the incoming workbook holds itself (so both ids arrive) is not
    // taken for granted: it is asked as a candidate, so nothing is created twice unasked
    const linked = aliasTargets(inc.id);
    const twins = local.athletes.filter(
      (l) => (!incomingIds.has(l.id) && isTwin(l, inc)) || linked.includes(l.id),
    );
    if (twins.length > 0) {
      plan.kandidaten.push({
        art: 'kind',
        eingehendId: inc.id,
        bezeichnung: label(inc),
        lokalIds: twins.map((t) => t.id),
        felder: Object.fromEntries(twins.map((t) => [t.id, differingFields(t, inc)])),
      });
      const choice = d.kinder?.[inc.id];
      if (typeof choice === 'string') {
        if (!twins.some((t) => t.id === choice)) {
          errors.push(`${label(inc)}: ${choice} ist kein Kandidat für „dasselbe Kind“.`);
        } else {
          idMap.set(inc.id, choice);
          decidedFields(choice, differingFields(athletes.get(choice) ?? inc, inc), inc);
          continue;
        }
      }
    }
    if (goneHere('athlete', inc.id, label(inc))) continue;
    athletes.set(inc.id, inc);
    idMap.set(inc.id, inc.id);
    plan.neu.kinder.push(inc);
  }

  const nameOf = (id: string) => {
    const found = athletes.get(id);
    return found ? label(found) : id;
  };
  const mapAthlete = (id: string): string | undefined => idMap.get(id);

  // ---- measurements
  const measurements = new Map(local.measurements.map((m) => [m.id, m]));
  for (const inc of incoming.measurements) {
    const owner = mapAthlete(inc.athleteId);
    const own = measurements.get(inc.id);
    if (own) {
      if (own.athleteId !== owner || own.exerciseId !== inc.exerciseId || own.value !== inc.value) {
        warn('abweichend', `Messwert ${inc.id} ist hier und dort verschieden; der lokale bleibt.`);
      } else plan.gleich.messwerte += 1;
      continue;
    }
    if (owner === undefined || !athletes.has(owner)) {
      warn(
        'abgewiesen',
        `Messwert ${inc.id} verweist auf ein fehlendes Kind und wird nicht übernommen.`,
      );
      continue;
    }
    if (goneHere('measurement', inc.id, `Messwert ${inc.id}`)) continue;
    const item: Measurement = { ...inc, athleteId: owner };
    const classes = athletes.get(owner)?.classIds ?? [];
    if (item.classId !== undefined && !classes.includes(item.classId)) {
      delete item.classId;
      warn(
        'klasseVerworfen',
        `Messwert ${inc.id}: die Klasse gehört nicht zum Kind hier; der Wert bleibt ohne Klasse.`,
      );
    }
    measurements.set(item.id, item);
    plan.neu.messwerte.push(item);
  }

  // ---- groups
  const groups = new Map(local.groups.map((g) => [g.id, g]));
  const incomingGroupIds = new Set(incoming.groups.map((g) => g.id));
  const members = (g: AthleteGroup): string[] => {
    const out: string[] = [];
    for (const id of g.athleteIds) {
      const mapped = mapAthlete(id);
      if (mapped === undefined || !athletes.has(mapped)) {
        warn(
          'abgewiesen',
          `Gruppe „${g.name}“: ein Mitglied gibt es hier nicht und wird nicht übernommen.`,
        );
      } else out.push(mapped);
    }
    return out;
  };
  const join = (into: AthleteGroup, extra: readonly string[]): AthleteGroup => ({
    ...into,
    athleteIds: [...into.athleteIds, ...extra.filter((id) => !into.athleteIds.includes(id))],
  });
  for (const inc of incoming.groups) {
    const extra = members(inc);
    const own = groups.get(inc.id);
    let target: AthleteGroup | undefined = own;
    if (!own) {
      const twins = local.groups.filter(
        (g) => !incomingGroupIds.has(g.id) && sameText(g.name, inc.name),
      );
      if (twins.length > 0) {
        plan.kandidaten.push({
          art: 'gruppe',
          eingehendId: inc.id,
          bezeichnung: inc.name,
          lokalIds: twins.map((t) => t.id),
          felder: {},
        });
        const choice = d.gruppen?.[inc.id];
        if (typeof choice === 'string') {
          target = twins.find((t) => t.id === choice);
          if (!target) errors.push(`Gruppe „${inc.name}“: ${choice} ist kein Kandidat.`);
        }
      }
    }
    if (target) {
      const joined = join(groups.get(target.id) ?? target, extra);
      const added = joined.athleteIds.length - target.athleteIds.length;
      groups.set(target.id, joined);
      if (added === 0) plan.gleich.gruppen += 1;
      if (target.id === inc.id && target.name !== inc.name) {
        const key = `gruppe:${inc.id}:name`;
        plan.konflikte.push({
          schluessel: key,
          wo: `Gruppe „${target.name}“`,
          feld: 'name',
          lokal: target.name,
          eingehend: inc.name,
          entscheidbar: true,
        });
        if (d.felder?.[key] === 'eingehend') groups.set(target.id, { ...joined, name: inc.name });
      }
      continue;
    }
    if (goneHere('group', inc.id, `Gruppe „${inc.name}“`)) continue;
    const item = { ...inc, athleteIds: extra };
    groups.set(item.id, item);
    plan.neu.gruppen.push(item);
  }

  // ---- plans
  const plans = [...local.plans];
  const hasPlan = (p: Plan) =>
    plans.some((q) => q.athleteId === p.athleteId && q.exerciseId === p.exerciseId);
  for (const inc of incoming.plans) {
    const owner = mapAthlete(inc.athleteId);
    if (owner === undefined || !athletes.has(owner)) {
      warn(
        'abgewiesen',
        'Ein geplanter Eintrag verweist auf ein fehlendes Kind und wird nicht übernommen.',
      );
      continue;
    }
    const item = { athleteId: owner, exerciseId: inc.exerciseId };
    if (hasPlan(item)) plan.gleich.plaene += 1;
    else {
      plans.push(item);
      plan.neu.plaene.push(item);
    }
  }

  // ---- profile choices (a conflict stays local and is shown)
  const choices = [...local.profileChoices];
  for (const inc of incoming.profileChoices) {
    const owner = mapAthlete(inc.athleteId);
    const target = measurements.get(inc.measurementId);
    if (owner === undefined || !athletes.has(owner) || !target || target.athleteId !== owner) {
      warn(
        'abgewiesen',
        'Eine Profilwahl verweist auf ein fehlendes Kind oder einen fehlenden Messwert und wird nicht übernommen.',
      );
      continue;
    }
    const own = choices.find((c) => c.athleteId === owner && c.group === inc.group);
    if (!own) {
      const item = { ...inc, athleteId: owner };
      choices.push(item);
      plan.neu.profilwahl.push(item);
    } else if (own.measurementId === inc.measurementId) plan.gleich.profilwahl += 1;
    else {
      plan.konflikte.push({
        schluessel: `profil:${owner}:${inc.group}`,
        wo: nameOf(owner),
        feld: `Profilwahl ${inc.group}`,
        lokal: own.measurementId,
        eingehend: inc.measurementId,
        entscheidbar: false,
      });
    }
  }

  // ---- manual assessments
  // Per child and group the LAST entry of the list counts (evaluation). A new entry of the other
  // device (another id) for a group where one is already here is a question: undecided, the local
  // entry stays the counting one (the new one is put before it), only an explicit answer lets the
  // incoming one count (put after). Both entries stay in the data.
  const assessments: ManualAssessment[] = [...local.manualAssessments];
  const groupKey = (athleteId: string, group: string) => `${athleteId}:${group}`;
  const lastIncomingId = new Map<string, string>();
  for (const inc of incoming.manualAssessments) {
    const owner = mapAthlete(inc.athleteId);
    if (owner !== undefined && athletes.has(owner)) {
      lastIncomingId.set(groupKey(owner, inc.group), inc.id);
    }
  }
  const textOf = (a: ManualAssessment) => `${a.condition} → ${a.level ?? 'offen'}`;
  for (const inc of incoming.manualAssessments) {
    const owner = mapAthlete(inc.athleteId);
    if (owner === undefined || !athletes.has(owner)) {
      warn(
        'abgewiesen',
        `Wertung ${inc.id} verweist auf ein fehlendes Kind und wird nicht übernommen.`,
      );
      continue;
    }
    const item: ManualAssessment = { ...inc, athleteId: owner };
    const own = assessments.find((a) => a.id === inc.id);
    if (!own) {
      const same = (a: ManualAssessment) => a.athleteId === owner && a.group === inc.group;
      const counting = assessments.filter(same).at(-1);
      plan.neu.wertungen.push(item);
      if (!counting) {
        assessments.push(item);
        continue;
      }
      let incomingCounts = false;
      if (lastIncomingId.get(groupKey(owner, inc.group)) === inc.id) {
        const key = `wertung-zaehlt:${inc.id}`;
        plan.konflikte.push({
          schluessel: key,
          wo: `${nameOf(owner)}, ${inc.group}`,
          feld: 'zaehlendeWertung',
          lokal: textOf(counting),
          eingehend: textOf(item),
          entscheidbar: true,
        });
        incomingCounts = d.felder?.[key] === 'eingehend';
      }
      if (incomingCounts) assessments.push(item);
      else assessments.splice(assessments.findIndex(same), 0, item);
    } else if (JSON.stringify(own) === JSON.stringify(item)) plan.gleich.wertungen += 1;
    else {
      plan.konflikte.push({
        schluessel: `wertung:${inc.id}`,
        wo: nameOf(owner),
        feld: 'Ausgleich/Kombination',
        lokal: textOf(own),
        eingehend: textOf(item),
        entscheidbar: false,
      });
    }
  }

  // ---- result so far
  let removed: readonly Removal[] = (local.removed ?? []).filter(
    (mark) => !restored.has(markKey(mark.kind, mark.id)) && !isAnswered(mark),
  );
  // a class the child no longer has (taken over from the other side) leaves the value without class
  const keptClasses = [...measurements.values()].map((m) => {
    const classes = athletes.get(m.athleteId)?.classIds ?? [];
    if (m.classId === undefined || classes.includes(m.classId)) return m;
    warn(
      'klasseVerworfen',
      `Messwert ${m.id}: die Klasse gehört nicht mehr zum Kind; der Wert bleibt ohne Klasse.`,
    );
    const copy = { ...m };
    delete copy.classId;
    return copy;
  });
  let result: Workbook = {
    ...local,
    athletes: [...athletes.values()],
    groups: [...groups.values()],
    measurements: keptClasses,
    manualAssessments: assessments,
    profileChoices: choices,
    plans,
  };

  // ---- removals of the other device
  for (const mark of incoming.removed ?? []) {
    if (isAnswered(mark)) continue; // taken back since: answered, no question
    const ids = sameIds(mark.kind, mark.id);
    const present =
      mark.kind === 'athlete'
        ? (local.athletes.find((a) => a.id === mark.id) ??
          local.athletes.find((a) => ids.includes(a.id)))
        : mark.kind === 'group'
          ? local.groups.find((g) => g.id === mark.id)
          : local.measurements.find((m) => m.id === mark.id);
    if (!present) {
      // nothing to ask: it is gone here already (whose value it was: as it is called here)
      const owner = mark.athleteId === undefined ? undefined : idMap.get(mark.athleteId);
      removed = withLatest(removed, owner === undefined ? mark : { ...mark, athleteId: owner });
      continue;
    }
    const key = markKey(mark.kind, present.id);
    if (plan.loeschvorschlaege.some((v) => v.schluessel === key)) continue;
    const name =
      mark.kind === 'athlete'
        ? label(present as Athlete)
        : mark.kind === 'group'
          ? `Gruppe „${(present as AthleteGroup).name}“`
          : `Messwert ${mark.id}`;
    plan.loeschvorschlaege.push({
      schluessel: key,
      kind: mark.kind,
      id: present.id,
      bezeichnung: name,
      at: mark.at,
    });
    if (d.loeschen?.[key] !== true) {
      // „Behalten“ (the shown default included) is an answer: remembered as a restoring, so the same
      // mark is not asked again; a newer removal is a question again
      answer(mark.kind, present.id, mark.at);
      continue;
    }
    result = { ...result, removed };
    result =
      mark.kind === 'athlete'
        ? withoutAthlete(result, present.id, mark.at)
        : mark.kind === 'group'
          ? withoutGroup(result, present.id, mark.at)
          : withoutMeasurement(result, present.id, mark.at);
    removed = result.removed ?? removed;
    if (mark.id !== present.id) removed = withLatest(removed, mark); // the other id's mark stays too
  }
  result = withList(result, 'removed', removed);
  // restorings stay (a third device learns of them); a restoring a newer removal here replaced is gone
  result = withList(
    result,
    'restored',
    restorings.filter(
      (r) => !removed.some((m) => m.kind === r.kind && m.id === r.id && !notBefore(r.at, m.at)),
    ),
  );
  // remembered answers: every incoming child that took a local id, plus the other device's own
  const present = new Set(result.athletes.map((a) => a.id));
  let aliases: readonly ChildAlias[] = local.aliases ?? [];
  const learn = (id: string, athleteId: string) => {
    if (id === athleteId || present.has(id) || !present.has(athleteId)) return;
    if (!aliases.some((a) => a.id === id)) aliases = [...aliases, { id, athleteId }];
  };
  for (const [incomingId, localId] of idMap) learn(incomingId, localId);
  for (const alias of incoming.aliases ?? []) {
    const target = idMap.get(alias.athleteId);
    if (target !== undefined) learn(alias.id, target);
  }
  result = withList(
    result,
    'aliases',
    aliases.filter((a) => present.has(a.athleteId) && !present.has(a.id)),
  );
  return { plan, workbook: result, errors };
}

/** What would happen if the other workbook came in — nothing is changed. */
export function planMerge(local: Workbook, incoming: Workbook): MergePlan {
  return { eingehend: incoming, ...run(local, incoming, {}).plan };
}

/** Takes the other workbook in as decided; refused (with reasons) on a wrong decision. */
export function applyMerge(
  local: Workbook,
  plan: MergePlan,
  decisions: MergeDecisions,
): MergeResult {
  const { workbook, errors } = run(local, plan.eingehend, decisions);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, workbook };
}

/**
 * The plan as it looks under the decisions made so far: a child said to be „dasselbe Kind“ now
 * shows its field conflicts. Nothing is changed, errors of wrong decisions are left to `applyMerge`.
 */
export function previewMerge(
  local: Workbook,
  plan: MergePlan,
  decisions: MergeDecisions,
): MergePlan {
  return { eingehend: plan.eingehend, ...run(local, plan.eingehend, decisions).plan };
}

/** The result of `mergeInto`: the state it was applied to is returned too, for the summary. */
export type MergeIntoResult =
  { ok: true; before: Workbook; workbook: Workbook } | { ok: false; errors: string[] };

/**
 * Plans and applies in one go against the given state — the caller passes the NEWEST workbook (not a
 * rendered copy), so the page's summary and the stored result are the same, and a refusal is
 * reported instead of being swallowed by the reducer.
 */
export function mergeInto(
  newest: Workbook,
  incoming: Workbook,
  decisions: MergeDecisions,
): MergeIntoResult {
  const merged = applyMerge(newest, planMerge(newest, incoming), decisions);
  return merged.ok ? { ok: true, before: newest, workbook: merged.workbook } : merged;
}
