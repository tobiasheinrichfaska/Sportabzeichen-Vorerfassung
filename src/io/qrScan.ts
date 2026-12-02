// Rear camera → frames → QR text. BarcodeDetector (where the browser has it) is the fast way; jsQR
// (Apache-2.0) reads the same frames everywhere else. Frames are scaled down before decoding: fast
// enough, and a code filling much of the picture still has several pixels per module. One camera at
// a time: while the Zielvideo runs, the scanner says so instead of failing vaguely.
import jsQR from 'jsqr';
import { cameraBusyMessage, claimCamera } from './cameraClaim.ts';
import { cameraError } from './cameraErrors.ts';

// 800 px: a code filling a third of the picture still has ≥ 3 px per module; a weak phone needs far
// less time per frame than at 1000 px (jsQR runs on the UI thread).
const MAX_SEITE = 800;
const TAKT_MS = 80;
/** After a jsQR frame the scanner rests this many times as long as the decoding took (UI stays free). */
const RUHE_FAKTOR = 2;

export interface Scanner {
  stop(): void;
}

/** Reads one picture with jsQR; the text, or null where no code is found. */
export function decodeImage(data: Uint8ClampedArray, width: number, height: number): string | null {
  const code = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
  return code?.data ? code.data : null;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
  /** Where the browser says which formats it reads (absent in stand-ins). */
  getSupportedFormats?(): Promise<readonly string[]>;
}

/** What the scanner needs from the browser — the real one by default, stand-ins in tests. */
export interface ScanEnv {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  createCanvas(): HTMLCanvasElement;
  detector(): BarcodeDetectorLike | null;
  setTimer(run: () => void, ms: number): number;
  clearTimer(handle: number): void;
  /** Milliseconds clock for pacing jsQR (default: `performance.now`). */
  now?(): number;
}

export function browserEnv(): ScanEnv {
  return {
    getUserMedia: (constraints) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        return Promise.reject(new DOMException('no mediaDevices', 'NotFoundError'));
      }
      return navigator.mediaDevices.getUserMedia(constraints);
    },
    createCanvas: () => document.createElement('canvas'),
    detector: () => {
      const Detector = (
        globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => BarcodeDetectorLike }
      ).BarcodeDetector;
      try {
        return Detector ? new Detector({ formats: ['qr_code'] }) : null;
      } catch {
        return null;
      }
    },
    setTimer: (run, ms) => window.setTimeout(run, ms),
    clearTimer: (handle) => window.clearTimeout(handle),
  };
}

/** Why the scanner could not start, in words for the page. */
export function scanError(error: unknown): string {
  if (error instanceof ScanBusyError) return error.message;
  return `${cameraError(error)} Die Übertragung kann auch als Text eingefügt werden.`;
}

export class ScanBusyError extends Error {
  constructor(busyWith: string) {
    super(cameraBusyMessage(busyWith));
    this.name = 'ScanBusyError';
  }
}

/**
 * Starts the camera on `video` and calls `onCode` for every QR text it sees (the same code is
 * reported again while it stays in view — the receiver ignores duplicates). Throws `ScanBusyError`
 * when the camera is in use for another purpose and the browser's own errors where it refuses.
 */
export async function scannerStarten(
  video: HTMLVideoElement,
  onCode: (text: string) => void,
  env: ScanEnv = browserEnv(),
  signal?: AbortSignal,
): Promise<Scanner> {
  const claim = claimCamera('QR-Scanner');
  if (!claim.ok) throw new ScanBusyError(claim.busyWith);
  // Aborted while the browser is still asking for the camera: the claim goes at once (not when the
  // permission dialog is finally answered), so a quick off/on or React's doubled effect can claim again.
  let abort: () => void = () => undefined;
  const aborted = new Promise<never>((_, reject) => {
    abort = () => {
      claim.release();
      reject(new DOMException('aborted', 'AbortError'));
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
  aborted.catch(() => undefined);
  let stream: MediaStream;
  try {
    const asked = env.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    try {
      stream = await Promise.race([asked, aborted]);
      signal?.removeEventListener('abort', abort); // the scanner's own stop() releases from here on
    } catch (error) {
      signal?.removeEventListener('abort', abort);
      // a stream that arrives after the abort must not keep the camera lit
      void asked.then(
        (late) => late.getTracks().forEach((spur) => spur.stop()),
        () => undefined,
      );
      throw error;
    }
    if (signal?.aborted) {
      stream.getTracks().forEach((spur) => spur.stop());
      throw new DOMException('aborted', 'AbortError');
    }
  } catch (error) {
    claim.release();
    throw error;
  }
  const alsStopp = () => {
    for (const spur of stream.getTracks()) spur.stop();
    video.srcObject = null;
    claim.release();
  };
  video.srcObject = stream;
  video.muted = true;
  video.setAttribute('playsinline', 'true');
  try {
    await video.play();
  } catch (fehler) {
    alsStopp(); // else the camera stays lit and held
    throw fehler;
  }
  const canvas = env.createCanvas();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let detector = env.detector();
  if (detector?.getSupportedFormats) {
    // a detector that does not read QR codes (some Android builds) would never see one
    try {
      if (!(await detector.getSupportedFormats()).includes('qr_code')) detector = null;
    } catch {
      detector = null;
    }
  }
  const jetzt = () => env.now?.() ?? performance.now();
  let gestoppt = false;
  let takt = 0;
  const weiter = (pause = TAKT_MS) => {
    if (!gestoppt) takt = env.setTimer(schauen, pause);
  };
  const schauen = () => {
    if (gestoppt) return;
    if (!ctx || video.videoWidth === 0) return weiter();
    if (detector) {
      detector
        .detect(video)
        .then(
          (funde) => funde[0]?.rawValue,
          () => {
            // detect() itself failing (not „nothing found“, which is an empty list) will not heal
            // by itself: from now on jsQR reads the frames
            detector = null;
            return undefined;
          },
        )
        .then((text) => {
          if (text && !gestoppt) onCode(text);
        })
        .finally(() => weiter());
      return;
    }
    const beginn = jetzt();
    const faktor = Math.min(1, MAX_SEITE / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * faktor);
    canvas.height = Math.round(video.videoHeight * faktor);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const bild = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const text = decodeImage(bild.data, bild.width, bild.height);
    if (text) onCode(text);
    // jsQR holds the UI thread: rest in proportion to what this frame cost (weak phones)
    weiter(Math.max(TAKT_MS, Math.round((jetzt() - beginn) * RUHE_FAKTOR)));
  };
  schauen();
  return {
    stop() {
      if (gestoppt) return;
      gestoppt = true;
      env.clearTimer(takt);
      alsStopp();
    },
  };
}
