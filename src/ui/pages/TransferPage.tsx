// Page „Übertragen“ (area „Geräte“): a workbook or some groups to another device and back — as a
// loop of QR codes, as text to copy and paste, or as a file. Receiving always ends in a preview;
// nothing is merged without it, and nothing is stored but the workbook (Tobias 2026-12).
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { browserCodec } from '../../io/compress';
import { readTextFile, saveText } from '../../io/fileTransfer';
import { newSessionId } from '../../io/ids';
import { exerciseById, exerciseName } from '../../logic/catalog';
import { catalogForYear } from '../../logic/catalogPackage';
import { parseWorkbook } from '../../logic/fileFormat';
import { suggestedFileName } from '../../logic/fileName';
import type { MergeDecisions, MergeIntoResult } from '../../logic/merge';
import { latestOnly } from '../../logic/latestOnly';
import { packText, packWorkbook, readTransferText, type Packed } from '../../logic/transfer';
import {
  CODE_SIZES,
  TRANSFER_SUFFIX,
  looksLikeWorkbookFile,
  mergeResultLines,
  packedSummary,
  sendAll,
  sendPlan,
  toggleSendGroup,
  type CodeSize,
  type SendChoice,
} from '../../logic/transferView';
import type { MergeSource } from '../../logic/session';
import type { Catalog, Workbook } from '../../logic/types';
import { QrLoop } from '../QrLoop';
import { QrScan } from '../QrScan';
import { TransferPreview } from './TransferPreview';

interface Incoming {
  workbook: Workbook;
  kind: 'all' | 'group';
  source: MergeSource;
}

/** What one „Übernehmen“ did — for the page „Prüfungstag“ (numbers are taken from the workbooks). */
export interface MergedInfo {
  source: MergeSource;
  before: Workbook;
  after: Workbook;
  incoming: Workbook;
}

type Receive = 'none' | 'scan' | 'paste';

export function TransferPage({
  workbook,
  catalogs,
  onMerge,
  onSaveFile,
  onMerged,
}: {
  workbook: Workbook;
  catalogs: readonly Catalog[];
  /** Merges into the NEWEST workbook of the app (not the rendered one) and stores the result. */
  onMerge: (incoming: Workbook, decisions: MergeDecisions) => MergeIntoResult;
  /** The whole workbook as a file — the way of the page „Datei“. */
  onSaveFile: () => void;
  /** Called after a successful „Übernehmen“ (optional; the merge itself is unchanged). */
  onMerged?: (info: MergedInfo) => void;
}) {
  const [choice, setChoice] = useState<SendChoice>(sendAll);
  const [size, setSize] = useState<CodeSize>('normal');
  const [loop, setLoop] = useState<Packed | null>(null);
  const [sendNote, setSendNote] = useState('');
  const [sendError, setSendError] = useState('');
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const [mode, setMode] = useState<Receive>('none');
  const [pasted, setPasted] = useState('');
  const [receiveErrors, setReceiveErrors] = useState<string[]>([]);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [decisions, setDecisions] = useState<MergeDecisions>({});
  const [applyErrors, setApplyErrors] = useState<string[]>([]);
  const [result, setResult] = useState<string[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  /** Counts changes of the send choice/size: an answer packed for an older one is dropped. */
  const sendRun = useRef(latestOnly());
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false; // timers and the camera end with the child components
    };
  }, []);

  const plan = sendPlan(workbook, choice);
  const today = () => new Date().toISOString().slice(0, 10);

  function choose(next: SendChoice) {
    sendRun.current.invalidate();
    setChoice(next);
    setLoop(null);
    setFallbackText(null);
    setSendNote('');
    setSendError('');
  }

  async function showCodes() {
    setSendError('');
    setFallbackText(null);
    if (!plan.ok) return setSendError(plan.message);
    const run = sendRun.current.begin();
    try {
      const packed = await packWorkbook(workbook, {
        session: newSessionId(),
        codec: browserCodec(),
        chunkChars: CODE_SIZES[size].chars,
        ...(plan.groupIds ? { groupIds: plan.groupIds } : {}),
      });
      if (alive.current && sendRun.current.isCurrent(run)) setLoop(packed);
    } catch (error) {
      if (alive.current && sendRun.current.isCurrent(run))
        setSendError(`Die QR-Codes ließen sich nicht erzeugen: ${String(error)}`);
    }
  }

  async function textOfChoice(): Promise<string | null> {
    if (!plan.ok) {
      setSendError(plan.message);
      return null;
    }
    try {
      return await packText(workbook, {
        session: newSessionId(),
        codec: browserCodec(),
        ...(plan.groupIds ? { groupIds: plan.groupIds } : {}),
      });
    } catch (error) {
      setSendError(`Der Text ließ sich nicht erzeugen: ${String(error)}`);
      return null;
    }
  }

  async function copyText() {
    setSendError('');
    setSendNote('');
    setFallbackText(null);
    const text = await textOfChoice();
    if (text === null || !alive.current) return;
    try {
      await navigator.clipboard.writeText(text);
      setSendNote(
        `Text kopiert (${text.length.toLocaleString('de-DE')} Zeichen). Auf dem anderen Gerät unter „Empfangen“ › „Text einfügen“ einsetzen.`,
      );
    } catch {
      // no clipboard (file://, refused): the text is shown to copy by hand
      setFallbackText(text);
      setSendNote(
        'Das Kopieren ging nicht von selbst – bitte den Text unten markieren und kopieren.',
      );
    }
  }

  async function shareText() {
    setSendError('');
    setSendNote('');
    const text = await textOfChoice();
    if (text === null || !alive.current) return;
    const outcome = await saveText(
      suggestedFileName(workbook, today(), TRANSFER_SUFFIX),
      text,
      'text/plain',
    );
    if (!alive.current) return;
    if (outcome === 'cancelled') setSendNote('Teilen abgebrochen – nichts übergeben.');
    else if (typeof outcome === 'object') setSendError(`Teilen nicht möglich: ${outcome.error}`);
    else
      setSendNote(
        outcome === 'shared'
          ? 'Übergeben. Auf dem anderen Gerät: „Datei öffnen“ oder den Text einfügen.'
          : 'Als Datei zum Speichern angeboten – bitte im Download-Ordner prüfen.',
      );
  }

  function received(next: Incoming) {
    setMode('none');
    setReceiveErrors([]);
    setApplyErrors([]);
    setResult(null);
    setDecisions({});
    setIncoming(next);
  }

  async function pasteCheck() {
    const read = await readTransferText(pasted, catalogs, browserCodec());
    if (!alive.current) return;
    if (read.ok) {
      setPasted('');
      received({ workbook: read.workbook, kind: read.kind, source: 'text' });
    } else setReceiveErrors(read.errors);
  }

  async function openFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await readTextFile(file);
      if (looksLikeWorkbookFile(text)) {
        const parsed = parseWorkbook(text, catalogs);
        if (!parsed.ok)
          return setReceiveErrors([`„${file.name}“ wurde nicht gelesen:`, ...parsed.errors]);
        received({ workbook: parsed.workbook, kind: 'all', source: 'datei' });
      } else {
        const read = await readTransferText(text, catalogs, browserCodec());
        if (!read.ok)
          return setReceiveErrors([`„${file.name}“ wurde nicht gelesen:`, ...read.errors]);
        received({ workbook: read.workbook, kind: read.kind, source: 'datei' });
      }
    } catch (error) {
      setReceiveErrors([`„${file.name}“ ist nicht lesbar: ${String(error)}`]);
    }
  }

  function apply() {
    if (!incoming) return;
    const merged = onMerge(incoming.workbook, decisions);
    if (!merged.ok) return setApplyErrors(merged.errors);
    setResult(mergeResultLines(merged.before, merged.workbook));
    onMerged?.({
      source: incoming.source,
      before: merged.before,
      after: merged.workbook,
      incoming: incoming.workbook,
    });
    setIncoming(null);
    setApplyErrors([]);
  }

  const catalog = catalogForYear(catalogs, workbook.year);
  const nameOf = (exerciseId: string) => {
    const found = catalog ? exerciseById(catalog, exerciseId) : undefined;
    return found ? exerciseName(found, 'regular') : exerciseId;
  };

  if (incoming) {
    return (
      <TransferPreview
        workbook={workbook}
        incoming={incoming.workbook}
        decisions={decisions}
        setDecisions={setDecisions}
        exerciseName={nameOf}
        errors={applyErrors}
        onApply={apply}
        onCancel={() => {
          setIncoming(null);
          setApplyErrors([]);
        }}
      />
    );
  }

  return (
    <>
      {result && (
        <section>
          <h2>Übernommen</h2>
          <div className="message info" role="status">
            {result.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <p className="muted">
            Jetzt die Mappe als Datei sichern – die Übernahme steht bisher nur auf diesem Gerät.
          </p>
          <div className="actions">
            <button type="button" onClick={onSaveFile}>
              Als Datei speichern
            </button>
            <button type="button" onClick={() => setResult(null)}>
              Fertig
            </button>
          </div>
        </section>
      )}

      <section>
        <h2>Senden</h2>
        <div className="chips" role="group" aria-label="Was gesendet wird">
          <button
            type="button"
            className="chip"
            aria-pressed={choice.all}
            onClick={() => choose(sendAll)}
          >
            Ganze Mappe
          </button>
          {workbook.groups.map((group) => (
            <button
              key={group.id}
              type="button"
              className="chip"
              aria-pressed={!choice.all && choice.groupIds.includes(group.id)}
              onClick={() => choose(toggleSendGroup(choice, group.id))}
            >
              {group.name}
            </button>
          ))}
        </div>
        <p className={plan.ok ? 'muted' : 'message info'}>{plan.ok ? plan.text : plan.message}</p>
        <div className="actions">
          <button type="button" disabled={!plan.ok} onClick={() => void showCodes()}>
            QR-Codes zeigen
          </button>
          <button type="button" disabled={!plan.ok} onClick={() => void copyText()}>
            Als Text kopieren
          </button>
          <button type="button" disabled={!plan.ok} onClick={() => void shareText()}>
            Teilen
          </button>
          <button type="button" onClick={onSaveFile}>
            Ganze Mappe als Datei speichern
          </button>
        </div>
        <div className="chips" role="group" aria-label="Größe der QR-Codes">
          <span className="chip-label muted">QR-Codes:</span>
          {(Object.keys(CODE_SIZES) as CodeSize[]).map((key) => (
            <button
              key={key}
              type="button"
              className="chip"
              aria-pressed={size === key}
              onClick={() => {
                sendRun.current.invalidate();
                setSize(key);
                setLoop(null);
              }}
            >
              {CODE_SIZES[key].label}
            </button>
          ))}
        </div>
        {sendError && (
          <p className="message error" role="alert">
            {sendError}
          </p>
        )}
        {sendNote && (
          <p className="message info" role="status">
            {sendNote}
          </p>
        )}
        {fallbackText !== null && (
          <textarea
            className="transfer-text"
            readOnly
            rows={5}
            value={fallbackText}
            aria-label="Text zum Kopieren"
            onFocus={(event) => event.currentTarget.select()}
          />
        )}
        {loop && (
          <QrLoop
            chunks={loop.chunks}
            summary={packedSummary(loop)}
            onClose={() => setLoop(null)}
          />
        )}
        <p className="muted">
          Die Übertragung enthält Namen, Jahrgänge und Werte, bei MmB auch Klassen – nur an eigene
          Geräte senden. Die Codes sind nicht verschlüsselt und stehen nur, solange sie hier gezeigt
          werden.
        </p>
      </section>

      <section>
        <h2>Empfangen</h2>
        <div className="actions">
          <button
            type="button"
            className="chip"
            aria-pressed={mode === 'scan'}
            onClick={() => setMode(mode === 'scan' ? 'none' : 'scan')}
          >
            QR scannen
          </button>
          <button
            type="button"
            className="chip"
            aria-pressed={mode === 'paste'}
            onClick={() => setMode(mode === 'paste' ? 'none' : 'paste')}
          >
            Text einfügen
          </button>
          <button type="button" onClick={() => fileInput.current?.click()}>
            Datei öffnen …
          </button>
        </div>
        <p className="muted">
          Empfangenes ersetzt nichts: es wird erst gezeigt und dann mit der Mappe hier
          zusammengeführt – Doppelte und Löschungen immer nach Rückfrage.
        </p>
        {mode === 'scan' && (
          <QrScan
            catalogs={catalogs}
            onDone={(next) => received({ ...next, source: 'qr' })}
            onClose={() => setMode('none')}
          />
        )}
        {mode === 'paste' && (
          <div>
            <textarea
              className="transfer-text"
              rows={5}
              value={pasted}
              placeholder="Text der Übertragung hier einfügen"
              aria-label="Text der Übertragung"
              onChange={(event) => setPasted(event.target.value)}
            />
            <div className="actions">
              <button
                type="button"
                disabled={pasted.trim() === ''}
                onClick={() => void pasteCheck()}
              >
                Prüfen
              </button>
            </div>
          </div>
        )}
        {receiveErrors.length > 0 && (
          <div className="message error" role="alert">
            {receiveErrors.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".json,.txt,application/json,text/plain"
          hidden
          onChange={(event) => void openFile(event)}
        />
      </section>
    </>
  );
}
