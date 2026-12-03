// Page „Prüfungstag“ (area „Geräte“): the devices of one exam day and the state per device. It
// merges nothing itself — every transfer and every question stays on „Übertragen“ (always asked,
// never automatic; Tobias 2026-12). Kept here: this device's name, and per other device the last
// merge as numbers. Stored in an own small entry, not in the workbook.
import { useState } from 'react';
import { readSession, writeSession } from '../../io/pruefungstag';
import {
  assignPending,
  checkDeviceName,
  counted,
  countsOf,
  dismissPending,
  formatAt,
  newDay,
  partnerLines,
  removePartner,
  setDeviceName,
  SOURCE_NAMES,
  type SessionState,
} from '../../logic/session';
import type { Workbook } from '../../logic/types';

export function PruefungstagPage({ workbook }: { workbook: Workbook }) {
  const [state, setState] = useState<SessionState>(readSession);
  const [nameDraft, setNameDraft] = useState(state.deviceName);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const now = countsOf(workbook);

  function change(next: SessionState) {
    setState(next);
    const stored = writeSession(next);
    setError(stored ?? '');
  }

  function saveName() {
    const checked = checkDeviceName(nameDraft);
    if (!checked.ok) return setError(checked.error);
    setNameDraft(checked.name);
    change(setDeviceName(state, checked.name));
  }

  function assign(id: string) {
    const result = assignPending(state, id, names[id] ?? '');
    if (!result.ok) return setError(result.error);
    change(result.state);
  }

  function startNewDay() {
    if (
      window.confirm(
        'Neuen Prüfungstag beginnen? Die Liste der Geräte wird geleert (nur diese Übersicht, keine Kinder und Werte).',
      )
    )
      change(newDay(state));
  }

  return (
    <section>
      <h2>Prüfungstag</h2>
      <p className="muted">
        Mehrere Geräte, eine Prüfung: Jede Station erfasst für sich. Zusammengeführt wird immer auf
        der Seite „Übertragen“ – in beliebiger Reihenfolge, so oft wie nötig, und bei Doppelten und
        Löschungen wird immer gefragt. Hier steht, wie weit der Abgleich je Gerät ist.
      </p>

      <h3>Dieses Gerät</h3>
      <form
        className="entry-row"
        onSubmit={(event) => {
          event.preventDefault();
          saveName();
        }}
      >
        <label>
          Gerätename
          <input
            value={nameDraft}
            placeholder="z. B. Station Weitsprung"
            onChange={(event) => setNameDraft(event.target.value)}
          />
        </label>
        <button type="submit" disabled={nameDraft.trim() === state.deviceName}>
          Merken
        </button>
      </form>
      <p className="muted">
        Nur zur Unterscheidung der Geräte – bitte keine Personennamen. Hier:{' '}
        {counted(now.children, 'Kind', 'Kinder')},{' '}
        {counted(now.measurements, 'Messwert', 'Messwerte')}.
      </p>
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}

      <h3>Stand je Gerät</h3>
      {state.pending.length > 0 && (
        <div className="message info" role="status">
          <p>
            {state.pending.length === 1
              ? 'Eine Übernahme ist noch keinem Gerät zugeordnet:'
              : `${state.pending.length} Übernahmen sind noch keinem Gerät zugeordnet:`}
          </p>
          <ul className="rows">
            {state.pending.map((entry) => (
              <li key={entry.id} className="row">
                <p>
                  {formatAt(entry.at)}, per {SOURCE_NAMES[entry.source]}: dort{' '}
                  {counted(entry.incoming.children, 'Kind', 'Kinder')} und{' '}
                  {counted(entry.incoming.measurements, 'Messwert', 'Messwerte')}, hier neu{' '}
                  {counted(entry.added.children, 'Kind', 'Kinder')} und{' '}
                  {counted(entry.added.measurements, 'Messwert', 'Messwerte')}.
                </p>
                <div className="chips" role="group" aria-label="Von welchem Gerät?">
                  {state.partners.map((partner) => (
                    <button
                      key={partner.name}
                      type="button"
                      className="chip"
                      aria-pressed={(names[entry.id] ?? '') === partner.name}
                      onClick={() => setNames({ ...names, [entry.id]: partner.name })}
                    >
                      {partner.name}
                    </button>
                  ))}
                </div>
                <div className="entry-row">
                  <label>
                    Von welchem Gerät?
                    <input
                      value={names[entry.id] ?? ''}
                      placeholder="Name des anderen Geräts"
                      onChange={(event) => setNames({ ...names, [entry.id]: event.target.value })}
                    />
                  </label>
                  <button type="button" onClick={() => assign(entry.id)}>
                    Zuordnen
                  </button>
                  <button type="button" onClick={() => change(dismissPending(state, entry.id))}>
                    Verwerfen
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {state.partners.length === 0 ? (
        <p className="muted">
          Noch kein Abgleich notiert. Nach jedem „Übernehmen“ auf „Übertragen“ erscheint die
          Übernahme hier und wird dem anderen Gerät zugeordnet.
        </p>
      ) : (
        <ul className="rows">
          {state.partners.map((partner) => (
            <li key={partner.name} className="row">
              <strong>{partner.name}</strong>
              {partnerLines(partner, now).map((line) => (
                <p key={line}>{line}</p>
              ))}
              <div className="actions">
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`„${partner.name}“ aus der Übersicht entfernen?`))
                      change(removePartner(state, partner.name));
                  }}
                >
                  Aus der Übersicht entfernen
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">
        Die Zahlen stammen aus den letzten Übernahmen; gespeichert werden nur Zahlen und Namen,
        keine Kinder und Werte. „Neu hier“ ist mindestens so viel – Löschungen seitdem können es
        verdecken. Wer an einem Abgleich nicht beteiligt war, bleibt auf altem Stand: einfach erneut
        abgleichen.
      </p>

      <h3>So geht der Abgleich</h3>
      <ol>
        <li>Auf beiden Geräten: Rad „Geräte“ › „Übertragen“.</li>
        <li>
          Das sendende Gerät wählt „Senden“ und zeigt die QR-Codes (oder kopiert den Text, oder gibt
          eine Datei).
        </li>
        <li>
          Das empfangende Gerät wählt „QR scannen“ (oder „Text einfügen“, „Datei öffnen“), prüft die
          Vorschau, beantwortet die Fragen und drückt „Übernehmen“.
        </li>
        <li>
          Zurück auf dieser Seite: die Übernahme dem Gerät zuordnen. Dann in die Gegenrichtung,
          damit beide Seiten gleich sind. Die Reihenfolge der Geräte ist egal; am Ende die Mappe als
          Datei sichern.
        </li>
      </ol>
      {(state.partners.length > 0 || state.pending.length > 0) && (
        <div className="actions">
          <button type="button" onClick={startNewDay}>
            Neuer Prüfungstag
          </button>
        </div>
      )}
    </section>
  );
}
