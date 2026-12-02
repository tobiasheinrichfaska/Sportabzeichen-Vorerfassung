// Receiving by camera: reads the codes of the loop one after another (any order, repeats ignored
// without a word), says „4 von 6, es fehlt 2“ and switches the camera off as soon as the last part
// is in — or when the page is left.
import { useEffect, useRef, useState } from 'react';
import { browserCodec } from '../io/compress';
import { scanError, scannerStarten, type Scanner } from '../io/qrScan';
import {
  addChunk,
  emptyReceiver,
  finishTransfer,
  progress,
  type Receiver,
  type TransferResult,
} from '../logic/transfer';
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
  const receiver = useRef<Receiver>(emptyReceiver());
  const finished = useRef(false);
  const [state, setState] = useState(() => progress(emptyReceiver()));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);
  // the newest callbacks without restarting the camera
  const callbacks = useRef({ catalogs, onDone });
  useEffect(() => {
    callbacks.current = { catalogs, onDone };
  });

  useEffect(() => {
    const element = video.current;
    if (!element) return undefined;
    let cancelled = false;
    let scanner: Scanner | null = null;
    const complete = async () => {
      finished.current = true;
      scanner?.stop();
      const result = await finishTransfer(
        receiver.current,
        callbacks.current.catalogs,
        browserCodec(),
      );
      if (cancelled) return;
      if (result.ok) callbacks.current.onDone(result);
      else setError(result.errors.join(' '));
    };
    const onCode = (text: string) => {
      if (finished.current) return;
      const added = addChunk(receiver.current, text);
      if (added.status === 'duplicate') return; // the same code stays in view: no word about it
      if (added.status === 'rejected') {
        setNote(added.message);
        return;
      }
      receiver.current = added.receiver;
      setNote('');
      const now = progress(added.receiver);
      setState(now);
      if (now.complete) void complete();
    };
    scannerStarten(element, onCode)
      .then((started) => {
        if (cancelled || finished.current) started.stop();
        else scanner = started;
        if (!cancelled) setStarting(false);
      })
      .catch((failure: unknown) => {
        if (cancelled) return;
        setError(scanError(failure));
        setStarting(false);
      });
    return () => {
      cancelled = true;
      scanner?.stop();
    };
  }, []);

  function again() {
    receiver.current = emptyReceiver();
    setState(progress(receiver.current));
    setNote('');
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
        {state.have > 0 && !state.complete && (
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
