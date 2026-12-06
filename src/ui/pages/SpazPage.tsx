import { useEffect, useRef, useState } from 'react';
import { childLabel } from '../../logic/children';
import { LEVELS } from '../../logic/reference';
import {
  spazNameText,
  spazText,
  spazView,
  type SpazChoices,
  type SpazRow,
} from '../../logic/spazView';
import type { Athlete, Catalog, Level, Workbook } from '../../logic/types';

const levelLabel = (level: Level | null) =>
  level ? (LEVELS.find((entry) => entry.id === level)?.label ?? level) : 'ohne Stufe';

/** The SpAz name of a row: a name, or chips to choose from where the catalog cannot tell. */
function NameCell({
  row,
  choose,
}: {
  row: SpazRow;
  choose: (key: string, label: string | null) => void;
}) {
  const { name } = row;
  if (!name) return null;
  if (name.kind === 'choose' && row.choiceKey) {
    const key = row.choiceKey;
    return (
      <>
        <p className="spaz-ask">SpAz-Bezeichnung bitte wählen:</p>
        <div className="chips" role="group" aria-label="SpAz-Bezeichnung wählen">
          {name.candidates.map((label) => (
            <button
              key={label}
              type="button"
              className="chip"
              aria-pressed={false}
              onClick={() => choose(key, label)}
            >
              {label}
            </button>
          ))}
        </div>
      </>
    );
  }
  if (name.kind === 'unknown') return <strong>SpAz-Bezeichnung unbekannt</strong>;
  return (
    <>
      <strong>{spazNameText(row)}</strong>
      {name.kind === 'chosen' && row.choiceKey && (
        <>
          {' '}
          <span className="muted">(gewählt)</span>{' '}
          <button type="button" className="chip" onClick={() => choose(row.choiceKey ?? '', null)}>
            Ändern
          </button>
        </>
      )}
      {name.kind === 'derived' && <span className="muted"> (aus der Übung abgeleitet)</span>}
    </>
  );
}

/**
 * Box „Für SpAz abtippen“ on „Je Kind“ (Stufe 1): the child's results named as SpAz names them, to
 * type into SpAz, and the same as text to copy. Display only; the choice of an unclear SpAz name
 * lives in this box's state, never in the workbook.
 */
export function SpazBox({
  child,
  members,
  workbook,
  catalog,
}: {
  child: Athlete;
  members: readonly Athlete[];
  workbook: Workbook;
  catalog: Catalog;
}) {
  const [choices, setChoices] = useState<SpazChoices>({});
  const [note, setNote] = useState('');
  const [fallback, setFallback] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const view = spazView(child, workbook, catalog, choices);
  const text = spazText(childLabel(child, members), child, workbook.year, view);

  function choose(key: string, label: string | null) {
    setChoices((old) => {
      const rest = Object.fromEntries(Object.entries(old).filter(([entry]) => entry !== key));
      return label === null ? rest : { ...rest, [key]: label };
    });
  }

  async function copy() {
    setNote('');
    setFallback(null);
    try {
      await navigator.clipboard.writeText(text);
      if (alive.current) setNote('Text kopiert.');
    } catch {
      // no clipboard (file://, refused): shown to copy by hand
      if (!alive.current) return;
      setFallback(text);
      setNote('Das Kopieren ging nicht von selbst – bitte den Text unten markieren und kopieren.');
    }
  }

  return (
    <details className="spaz-box">
      <summary>Für SpAz abtippen</summary>
      <p className="muted">Reihenfolge noch nicht nach der SpAz-Maske, Wertformat ungeprüft.</p>
      {view.empty && <p className="muted">Noch keine Werte: alles offen.</p>}
      <table>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.group}>
              <th>{row.groupLabel}</th>
              <td>
                {row.state === 'open' && <span className="muted">offen</span>}
                {row.state !== 'open' && (
                  <>
                    <NameCell row={row} choose={choose} />
                    {row.state === 'value' && (
                      <div>
                        {row.value} <span className="muted">· {levelLabel(row.level)}</span>
                        {row.exercise && <div className="muted">{row.exercise}</div>}
                      </div>
                    )}
                    {row.state === 'manual' && row.manual && (
                      <ul className="plain">
                        <li>Bedingung: {row.manual.condition}</li>
                        <li>
                          Leistung: {row.manual.performance === '' ? '–' : row.manual.performance}
                        </li>
                        <li>Festgelegt von: {row.manual.setBy}</li>
                        <li>
                          {row.manual.level
                            ? `Ergebnis: ${levelLabel(row.manual.level)}`
                            : 'Entscheidung offen'}
                        </li>
                      </ul>
                    )}
                  </>
                )}
                {row.hints.map((hint) => (
                  <div key={hint} className="muted">
                    Hinweis: {hint}
                  </div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {view.undecided > 0 && (
        <p className="message info">
          {view.undecided === 1
            ? 'Eine SpAz-Bezeichnung ist noch zu wählen.'
            : `${view.undecided} SpAz-Bezeichnungen sind noch zu wählen.`}
        </p>
      )}
      <button type="button" onClick={() => void copy()}>
        Als Text kopieren
      </button>
      {note && (
        <p className="message info" role="status">
          {note}
        </p>
      )}
      {fallback !== null && (
        <textarea
          className="transfer-text"
          readOnly
          rows={7}
          value={fallback}
          aria-label="Text zum Kopieren"
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </details>
  );
}
