import { useState } from 'react';
import { evaluateAthlete } from '../../logic/evaluation';
import {
  MANUAL_BASES,
  MANUAL_PAPER_NOTICE,
  MAX_CONDITION,
  MAX_PERFORMANCE,
  MAX_SET_BY,
  assessmentsOf,
  changedManualAssessment,
  checkManual,
  emptyManualInput,
  groupName,
  inputOfManual,
  manualLines,
  manualOffer,
  newManualAssessment,
  type ManualInput,
} from '../../logic/manualForm';
import { GROUPS, LEVELS } from '../../logic/reference';
import type { Athlete, Catalog, GroupId, ManualAssessment, Workbook } from '../../logic/types';
import type { WorkbookAction } from '../../logic/workbook';
import { newId } from '../../io/ids';

interface Props {
  child: Athlete;
  workbook: Workbook;
  catalog: Catalog;
  dispatch: (action: WorkbookAction) => void;
}

/** What is being edited: a new entry for a group, or an existing one. */
type Editing = { group: GroupId; id: string | null };

/**
 * „Ausgleichsbedingung / Klassenkombination“ on „Je Kind“ (Einstufung Stufe 2): per Disziplingruppe
 * the entry of the examiner, shown, created, changed or deleted. The level is the examiner's own
 * choice; „offen“ is allowed. New entries only for MmB children; an entry that exists for a
 * regular child stays editable.
 */
export function ManualAssessmentForm({ child, workbook, catalog, dispatch }: Props) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [draft, setDraft] = useState<ManualInput>(emptyManualInput());
  const [errors, setErrors] = useState<string[]>([]);

  const evaluation = evaluateAthlete(child, workbook, catalog);
  const offers = GROUPS.map((group) => ({
    group: group.id,
    offer: manualOffer(child, workbook, group.id),
  }));
  if (offers.every((entry) => entry.offer === 'none')) {
    return (
      <p className="muted">
        Ausgleichsbedingung und Klassenkombination gibt es nur beim Sportabzeichen für Menschen mit
        Behinderung. Dafür bei „Kinder“ die Art MmB wählen.
      </p>
    );
  }

  const stop = () => {
    setEditing(null);
    setErrors([]);
  };
  const begin = (group: GroupId, entry: ManualAssessment | null) => {
    setEditing({ group, id: entry?.id ?? null });
    setDraft(entry ? inputOfManual(entry) : emptyManualInput());
    setErrors([]);
  };
  const save = () => {
    if (!editing) return;
    const checked = checkManual(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    const old = editing.id
      ? workbook.manualAssessments.find((entry) => entry.id === editing.id)
      : undefined;
    if (old) {
      dispatch({
        type: 'updateManualAssessment',
        assessment: changedManualAssessment(old, checked.value),
      });
    } else {
      dispatch({
        type: 'addManualAssessment',
        assessment: newManualAssessment(
          checked.value,
          child.id,
          editing.group,
          newId('aus'),
          new Date().toISOString().slice(0, 10),
        ),
      });
    }
    stop();
  };
  const remove = (entry: ManualAssessment) => {
    if (
      !window.confirm(
        `Eintrag „${groupName(entry.group)}“ (${entry.condition}) löschen? Die Gruppe wird dann wieder nach den Messwerten gewertet.`,
      )
    ) {
      return;
    }
    dispatch({ type: 'removeManualAssessment', assessmentId: entry.id });
    if (editing?.id === entry.id) stop();
  };
  const change = (patch: Partial<ManualInput>) => {
    setDraft({ ...draft, ...patch });
    setErrors([]);
  };

  return (
    <div className="manual-assessments">
      <p className="message info" role="note">
        {MANUAL_PAPER_NOTICE}
      </p>
      {offers.map(({ group, offer }) => {
        if (offer === 'none') return null;
        const entries = assessmentsOf(workbook, child.id, group);
        const counting = evaluation.groups.find((entry) => entry.group === group);
        const shown = editing?.group === group;
        return (
          <div key={group} className="manual-group">
            <h4>{groupName(group)}</h4>
            {entries.map((entry) => (
              <div key={entry.id}>
                <ul className="plain">
                  {manualLines(entry).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {entries.length > 1 && counting?.sourceId !== entry.id && (
                  <p className="muted">
                    Zählt nicht – bei mehreren Einträgen gilt der letzte.
                    {entry.level === null && ' Dass dieser Eintrag offen ist, blockiert nichts.'}
                  </p>
                )}
                {!(shown && editing?.id === entry.id) && (
                  <div className="chips">
                    <button type="button" className="chip" onClick={() => begin(group, entry)}>
                      Ändern
                    </button>
                    <button type="button" className="chip" onClick={() => remove(entry)}>
                      Löschen
                    </button>
                  </div>
                )}
              </div>
            ))}
            {child.track !== 'mmb' && entries.length > 0 && (
              <p className="muted">
                Das Kind hat nicht die Art MmB; der Eintrag zählt trotzdem. Neue Einträge gibt es
                nur bei MmB.
              </p>
            )}
            {offer === 'new' && !shown && (
              <div className="chips">
                <button type="button" className="chip" onClick={() => begin(group, null)}>
                  Entscheidung eintragen
                </button>
              </div>
            )}
            {shown && (
              <form
                className="manual-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  save();
                }}
              >
                <div className="chips" role="group" aria-label="Art">
                  {MANUAL_BASES.map((basis) => (
                    <button
                      key={basis.id}
                      type="button"
                      className="chip"
                      aria-pressed={draft.basis === basis.id}
                      title={basis.hint}
                      onClick={() => change({ basis: basis.id })}
                    >
                      {basis.label}
                    </button>
                  ))}
                </div>
                <label>
                  Bedingung
                  <textarea
                    className="transfer-text"
                    rows={3}
                    maxLength={MAX_CONDITION}
                    value={draft.condition}
                    placeholder="z. B. eine andere Strecke oder Hilfe, die festgelegt wurde"
                    onChange={(event) => change({ condition: event.target.value })}
                  />
                </label>
                <label>
                  Leistung
                  <input
                    value={draft.performance}
                    maxLength={MAX_PERFORMANCE}
                    autoComplete="off"
                    placeholder="was erbracht wurde"
                    onChange={(event) => change({ performance: event.target.value })}
                  />
                </label>
                <label>
                  Festgelegt von
                  <input
                    value={draft.setBy}
                    maxLength={MAX_SET_BY}
                    autoComplete="off"
                    placeholder="Prüfer*in oder Arzt/Ärztin"
                    onChange={(event) => change({ setBy: event.target.value })}
                  />
                </label>
                <div className="chips" role="group" aria-label="Stufe (setzt der Prüfer)">
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={draft.level === null}
                    onClick={() => change({ level: null })}
                  >
                    Entscheidung offen
                  </button>
                  {LEVELS.map((level) => (
                    <button
                      key={level.id}
                      type="button"
                      className="chip"
                      aria-pressed={draft.level === level.id}
                      onClick={() => change({ level: level.id })}
                    >
                      {level.label}
                    </button>
                  ))}
                </div>
                {errors.length > 0 && (
                  <div className="message error" role="alert">
                    <ul className="plain">
                      {errors.map((error) => (
                        <li key={error}>{error}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="chips">
                  <button type="submit" className="chip">
                    Speichern
                  </button>
                  <button type="button" className="chip" onClick={stop}>
                    Abbrechen
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}
