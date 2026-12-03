// The preview after receiving: what is new, what is there already, and every question — a doubtful
// child, a differing value, a removal on the other device, a restored record, another exam year.
// Nothing is merged unasked; an unanswered question is the cautious answer and is said out loud.
import { useMemo } from 'react';
import { applyMerge, planMerge, previewMerge, type MergeDecisions } from '../../logic/merge';
import {
  canApply,
  childAnswer,
  chosenLocal,
  conflictValue,
  fieldName,
  groupAnswer,
  incomingChildText,
  isNothingToDo,
  localChildText,
  lockedReason,
  needsYearConfirmation,
  openQuestions,
  otherWarnings,
  proposalText,
  recognizedLines,
  removalConsequence,
  removalTime,
  removeChosen,
  restoreChosen,
  sideOf,
  summaryLines,
  withCandidate,
  withField,
  withRemoval,
  withRestore,
} from '../../logic/transferView';
import type { Workbook } from '../../logic/types';

export function TransferPreview({
  workbook,
  incoming,
  decisions,
  setDecisions,
  exerciseName,
  errors,
  onApply,
  onCancel,
}: {
  workbook: Workbook;
  incoming: Workbook;
  decisions: MergeDecisions;
  setDecisions: (next: MergeDecisions) => void;
  exerciseName: (exerciseId: string) => string;
  errors: readonly string[];
  onApply: () => void;
  onCancel: () => void;
}) {
  const plan = useMemo(() => planMerge(workbook, incoming), [workbook, incoming]);
  // the plan under the answers so far: „dasselbe Kind“ shows its differing values
  const shown = useMemo(() => previewMerge(workbook, plan, decisions), [workbook, plan, decisions]);
  const refused = useMemo(() => {
    const result = applyMerge(workbook, plan, decisions);
    return result.ok ? [] : result.errors;
  }, [workbook, plan, decisions]);
  const problems = [...new Set([...errors, ...refused])];
  const open = openQuestions(plan, decisions);
  const childCandidates = shown.kandidaten.filter((k) => k.art === 'kind');
  const groupCandidates = shown.kandidaten.filter((k) => k.art === 'gruppe');
  const yes = (on: boolean) => ({ 'aria-pressed': on });

  return (
    <section>
      <h2>Das kommt vom anderen Gerät</h2>
      <div className="card">
        {summaryLines(shown).map((line) => (
          <p key={line}>{line}</p>
        ))}
        {isNothingToDo(shown) && (
          <p className="muted">Alles ist schon hier – es gibt nichts zu übernehmen.</p>
        )}
      </div>

      {needsYearConfirmation(plan) && (
        <div className="message error" role="alert">
          {plan.warnungen
            .filter((w) => w.art === 'jahr')
            .map((w) => (
              <p key={w.text}>{w.text}</p>
            ))}
          <label className="check">
            <input
              type="checkbox"
              checked={decisions.jahrBestaetigt === true}
              onChange={(event) =>
                setDecisions({ ...decisions, jahrBestaetigt: event.target.checked })
              }
            />
            Ja, die Mappen sind von verschiedenen Prüfungsjahren und ich will sie zusammenführen.
          </label>
        </div>
      )}

      {otherWarnings(plan).length > 0 && (
        <div className="message info">
          {otherWarnings(plan).map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      )}

      {recognizedLines(shown).length > 0 && (
        <div className="card">
          <h3>Schon bekannte Kinder</h3>
          {recognizedLines(shown).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

      {childCandidates.map((k) => {
        const answer = childAnswer(decisions, k);
        const chosen = chosenLocal(decisions, k);
        return (
          <div className="card" key={`kind-${k.eingehendId}`}>
            <h3>Ist das dasselbe Kind?</h3>
            <p>
              <strong>Dort:</strong> {incomingChildText(plan, k)}
            </p>
            {k.lokalIds.map((id) => (
              <div key={id}>
                <p>
                  <strong>Hier:</strong> {localChildText(workbook, id)}
                </p>
                <div className="chips">
                  <button
                    type="button"
                    className="chip"
                    {...yes(answer === 'ja' && chosen === id)}
                    onClick={() => setDecisions(withCandidate(decisions, k, id))}
                  >
                    {k.lokalIds.length > 1 ? 'Dasselbe wie dieses Kind' : 'Dasselbe Kind'}
                  </button>
                </div>
              </div>
            ))}
            <div className="chips">
              <button
                type="button"
                className="chip"
                {...yes(answer === 'nein')}
                onClick={() => setDecisions(withCandidate(decisions, k, null))}
              >
                Anderes Kind
              </button>
            </div>
            <p className={answer === 'offen' ? 'message error' : 'muted'}>
              {answer === 'offen'
                ? 'Noch nicht entschieden – gilt als anderes Kind (das Kind erscheint dann doppelt).'
                : answer === 'ja'
                  ? 'Die beiden werden zusammengeführt: Werte und Gruppen vereinigt.'
                  : 'Wird als eigenes Kind übernommen.'}
            </p>
          </div>
        );
      })}

      {groupCandidates.map((k) => {
        const answer = groupAnswer(decisions, k);
        return (
          <div className="card" key={`gruppe-${k.eingehendId}`}>
            <h3>Gruppe „{k.bezeichnung}“ gibt es hier auch</h3>
            <p className="muted">Die Gruppen heißen gleich, haben aber verschiedene Kennungen.</p>
            <div className="chips">
              {k.lokalIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="chip"
                  {...yes(chosenLocal(decisions, k) === id)}
                  onClick={() => setDecisions(withCandidate(decisions, k, id))}
                >
                  Zusammenlegen
                </button>
              ))}
              <button
                type="button"
                className="chip"
                {...yes(answer === 'nein')}
                onClick={() => setDecisions(withCandidate(decisions, k, null))}
              >
                Eigene Gruppe
              </button>
            </div>
            <p className={answer === 'offen' ? 'message error' : 'muted'}>
              {answer === 'offen'
                ? 'Noch nicht entschieden – bleibt eine eigene Gruppe.'
                : answer === 'ja'
                  ? 'Die Kinder kommen in die Gruppe hier.'
                  : 'Wird als eigene Gruppe übernommen.'}
            </p>
          </div>
        );
      })}

      {shown.konflikte.map((c) => {
        const side = sideOf(decisions, c);
        return (
          <div className="card" key={c.schluessel}>
            <h3>
              {c.wo}: {fieldName(c.feld)}
            </h3>
            <p>
              <strong>Hier:</strong> {conflictValue(c.feld, c.lokal)}
            </p>
            <p>
              <strong>Dort:</strong> {conflictValue(c.feld, c.eingehend)}
            </p>
            {c.entscheidbar ? (
              <div className="chips">
                <button
                  type="button"
                  className="chip"
                  {...yes(side === 'lokal')}
                  onClick={() => setDecisions(withField(decisions, c.schluessel, 'lokal'))}
                >
                  Wert von hier behalten
                </button>
                <button
                  type="button"
                  className="chip"
                  {...yes(side === 'eingehend')}
                  onClick={() => setDecisions(withField(decisions, c.schluessel, 'eingehend'))}
                >
                  Wert von dort nehmen
                </button>
              </div>
            ) : (
              <p className="muted">{lockedReason(c)}</p>
            )}
          </div>
        );
      })}

      {plan.loeschvorschlaege.map((v) => (
        <div className="card" key={`del-${v.schluessel}`}>
          <h3>Auf dem anderen Gerät gelöscht – hier auch löschen?</h3>
          <p>
            {proposalText(workbook, v, exerciseName)}
            {removalTime(v.at) ? ` (dort gelöscht ${removalTime(v.at)})` : ''}
            {removalConsequence(workbook, v)}
          </p>
          <div className="chips">
            <button
              type="button"
              className="chip"
              {...yes(!removeChosen(decisions, v))}
              onClick={() => setDecisions(withRemoval(decisions, v, false))}
            >
              Behalten
            </button>
            <button
              type="button"
              className="chip"
              {...yes(removeChosen(decisions, v))}
              onClick={() => setDecisions(withRemoval(decisions, v, true))}
            >
              Auch hier löschen
            </button>
          </div>
        </div>
      ))}

      {plan.wiederherstellungen.map((v) => (
        <div className="card" key={`back-${v.schluessel}`}>
          <h3>Hier gelöscht, dort noch vorhanden – wieder übernehmen?</h3>
          <p>
            {proposalText(workbook, v, exerciseName, incoming)}
            {removalTime(v.at) ? ` (hier gelöscht ${removalTime(v.at)})` : ''}
          </p>
          <div className="chips">
            <button
              type="button"
              className="chip"
              {...yes(!restoreChosen(decisions, v))}
              onClick={() => setDecisions(withRestore(decisions, v, false))}
            >
              Gelöscht lassen
            </button>
            <button
              type="button"
              className="chip"
              {...yes(restoreChosen(decisions, v))}
              onClick={() => setDecisions(withRestore(decisions, v, true))}
            >
              Wieder übernehmen
            </button>
          </div>
        </div>
      ))}

      {open.length > 0 && (
        <div className="message info">
          <p>
            <strong>Offene Fragen:</strong>
          </p>
          {open.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      )}
      {problems.length > 0 && (
        <div className="message error" role="alert">
          {problems.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      )}

      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={!canApply(plan, decisions) || refused.length > 0}
          onClick={onApply}
        >
          Übernehmen
        </button>
        <button type="button" onClick={onCancel}>
          Verwerfen
        </button>
      </div>
      <p className="muted">
        Beim Übernehmen bleibt alles, was hier schon ist. Gelöscht wird nur, was oben ausdrücklich
        gewählt ist.
      </p>
    </section>
  );
}
