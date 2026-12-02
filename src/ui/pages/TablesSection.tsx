import { useState } from 'react';

/** Where the tables of DOSB/DBS stand in this build. */
export type TablesStatus = 'none' | 'plain' | 'locked' | 'unlocked';

const STATUS_TEXT: Record<TablesStatus, string> = {
  none: 'nicht enthalten – diese Fassung der App kann ohne Grenzwerte nichts bewerten.',
  plain: 'enthalten (ohne Passwort, in dieser Fassung fest eingebaut).',
  locked: 'gesperrt – mit dem Passwort entsperren.',
  unlocked: 'entsperrt – die Tabellen liegen nur im Arbeitsspeicher.',
};

/** Block „Tabellen“ of the page „Datei“: status and, for an encrypted block, the password field. */
export function TablesSection({
  status,
  onUnlock,
  onLock,
}: {
  status: TablesStatus;
  /** null = unlocked, else the reason (and the single problems) */
  onUnlock: (password: string) => Promise<string[] | null>;
  onLock: () => void;
}) {
  const [password, setPassword] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function unlock() {
    if (busy) return;
    setBusy(true);
    setProblems([]);
    try {
      const result = await onUnlock(password);
      if (result === null) setPassword('');
      else setProblems(result);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Tabellen</h2>
      <p>
        Grenzwerte, Klassen und Ausführung (DOSB/DBS): <strong>{STATUS_TEXT[status]}</strong>
      </p>
      {status === 'locked' && (
        <>
          <div className="fields">
            <label>
              Passwort
              <input
                type="password"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void unlock();
                }}
              />
            </label>
          </div>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => void unlock()}>
              {busy ? 'Entsperre …' : 'Entsperren'}
            </button>
          </div>
          {problems.length > 0 && (
            <div className="message error" role="alert">
              {problems.map((problem) => (
                <p key={problem}>{problem}</p>
              ))}
            </div>
          )}
          <p className="muted">
            Das Passwort wird nicht gespeichert; nach einem Neustart der App ist es erneut nötig.
          </p>
        </>
      )}
      {status === 'unlocked' && (
        <div className="actions">
          <button type="button" onClick={onLock}>
            Wieder sperren
          </button>
        </div>
      )}
      <p className="muted">
        Die Tabellen gehören dem DOSB bzw. dem DBS und nicht zur Lizenz dieser App. Das Passwort ist
        nur für berechtigte Prüfer – wer es weitergibt, gibt die Tabellen weiter; vorher Nutzung und
        Weitergabe mit DOSB bzw. DBS klären.
      </p>
    </section>
  );
}
