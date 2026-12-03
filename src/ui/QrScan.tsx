// Receiving by camera: reads the codes of the loop one after another (any order, repeats ignored
// without a word), says „4 von 6, es fehlt 2“ and switches the camera off as soon as the last part
// is in — or when the page is left.
import { useEffect, useRef, useState } from 'react';
import { browserCodec } from '../io/compress';
import { scanError, scannerStarten, type Scanner } from '../io/qrScan';
import { createScanReceive } from '../logic/scanReceive';
import { progress, emptyReceiver, type TransferResult } from '../logic/transfer';
import type { Catalog } from '../logic/types';

export function QrScan({
  catalogs,
  onDone,
  onClose,
}: {
  catalogs: readonly Catalog[];
  onDone: (result: Extract<TransferResult, { ok: true }>) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [receive] = useState(() => createScanReceive(() => Date.now()));
  const [state, setState] = useState(() => progress(emptyReceiver()));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);
  /** Counts the starts of the camera: „Von vorn“ and a failed assembly start it anew. */
  const [round, setRound] = useState(0);
  const cameraOn = useRef(false);
  // the newest callbacks without restarting the camera
  const callbacks = useRef({ catalogs, onDone });
  useEffect(() => {
    callbacks.current = { catalogs, onDone };
  });

  useEffect(() => {
    const element = video.current;
    if (!element) return undefined;
    const abort = new AbortController();
    let scanner: Scanner | null = null;
    const complete = async () => {
      scanner?.stop();
      cameraOn.current = false;
      const result = await receive.finish(callbacks.current.catalogs, browserCodec());
      if (abort.signal.aborted) return;
      if (result.ok) callbacks.current.onDone(result);
      else {
        // the parts were dropped: show why, and let the person scan again
        setError(`${result.errors.join(' ')} Bitte noch einmal von vorn scannen.`);
        setState(receive.progress());
        setRound((r) => r + 1);
      }
    };
    const onCode = (text: string) => {
      const fed = receive.feed(text);
      if (fed.kind === 'ignored') return; // the same code stays in view: no word about it
      if (fed.kind === 'note') return setNote(fed.message);
      setNote('');
      setState(fed.progress);
      if (fed.progress.complete) void complete();
    };
    setStarting(true);
    // keep a failure shown until the person acts; a new round starts with a calm screen otherwise
    scannerStarten(element, onCode, undefined, abort.signal)
      .then((started) => {
        if (abort.signal.aborted || receive.progress().complete) started.stop();
        else {
          scanner = started;
          cameraOn.current = true;
        }
        if (!abort.signal.aborted) setStarting(false);
      })
      .catch((failure: unknown) => {
        if (abort.signal.aborted) return;
        setError(scanError(failure));
        setStarting(false);
      });
    return () => {
      abort.abort(); // lets go of the camera claim even while the browser is still asking
      scanner?.stop();
      cameraOn.current = false;
    };
  }, [round, receive]);

  function again() {
    receive.reset();
    setState(receive.progress());
    setNote('');
    setError('');
    if (!cameraOn.current) setRound((r) => r + 1); // the camera ended (assembly failed, no camera)
  }

  return (
    <div className="scan-box">
      <video ref={video} className="scan-video" muted playsInline aria-label="Bild der Kamera" />
      <p role="status">
        {starting
          ? 'Kamera startet …'
          : state.have === 0
            ? 'Kamera auf den Code halten.'
            : state.text}
        {state.complete ? ' – wird zusammengesetzt …' : ''}
      </p>
      {note && <p className="message error">{note}</p>}
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        {(state.have > 0 || error !== '') && (
          <button type="button" onClick={again}>
            Von vorn
          </button>
        )}
        <button type="button" onClick={onClose}>
          Kamera aus
        </button>
      </div>
    </div>
  );
}
