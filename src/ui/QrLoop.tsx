// The transfer as a loop of QR codes: one code at a time, changing by itself every LOOP_MS, with
// „3 von 6“, pause, step back/forward and a big view. The code is always dark on white (also in
// dark mode: a camera reads dark modules on a light ground). Memory only.
import { useEffect, useMemo, useRef, useState } from 'react';
import { qrBild } from '../logic/qr';
import { LOOP_MS, frameLabel, nextFrame } from '../logic/transferView';

export function QrLoop({
  chunks,
  summary,
  onClose,
}: {
  chunks: readonly string[];
  summary: string;
  onClose: () => void;
}) {
  const images = useMemo(() => chunks.map((chunk) => qrBild(chunk, 'M')), [chunks]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [big, setBig] = useState(false);
  const count = chunks.length;
  const root = useRef<HTMLDivElement>(null);
  // the code comes below the buttons: bring it into view when it appears
  useEffect(() => {
    root.current?.scrollIntoView({ block: 'start' });
  }, [chunks]);

  useEffect(() => {
    if (paused || count < 2) return undefined;
    const timer = window.setInterval(() => setIndex((i) => nextFrame(i, count, 1)), LOOP_MS);
    return () => window.clearInterval(timer);
  }, [paused, count]);

  const image = images[index];
  const controls = (
    <div className="actions qr-controls">
      <button
        type="button"
        onClick={() => setIndex(nextFrame(index, count, -1))}
        disabled={count < 2}
      >
        ◀ Zurück
      </button>
      <button type="button" onClick={() => setPaused(!paused)} disabled={count < 2}>
        {paused ? 'Weiter' : 'Pause'}
      </button>
      <button
        type="button"
        onClick={() => setIndex(nextFrame(index, count, 1))}
        disabled={count < 2}
      >
        Vor ▶
      </button>
    </div>
  );
  const code = image && (
    <svg
      className="qr-svg"
      viewBox={`0 0 ${image.seite} ${image.seite}`}
      role="img"
      aria-label={`QR-Code ${frameLabel(index, count)}`}
      shapeRendering="crispEdges"
    >
      <rect width={image.seite} height={image.seite} fill="#fff" />
      <path d={image.pfad} fill="#000" />
    </svg>
  );

  return (
    <div ref={root} className={`qr-loop${big ? ' qr-big' : ''}`}>
      <p className="qr-count" aria-live="off">
        <strong>{frameLabel(index, count)}</strong>
        {paused && count > 1 ? ' · angehalten' : ''}
      </p>
      {code}
      {controls}
      <div className="actions">
        <button type="button" onClick={() => setBig(!big)}>
          {big ? 'Verkleinern' : 'Groß zeigen'}
        </button>
        <button type="button" onClick={onClose}>
          QR-Codes ausblenden
        </button>
      </div>
      {!big && (
        <p className="muted">
          {summary}. Der Code wechselt alle {String(LOOP_MS / 1000).replace('.', ',')} s von selbst;
          das andere Gerät liest sie nacheinander. Fehlt ein Teil, läuft die Schleife weiter oder
          mit „Pause“ und „Zurück“ gezielt zum fehlenden Teil.
        </p>
      )}
    </div>
  );
}
