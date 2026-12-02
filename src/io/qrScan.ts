// Rear camera → frames → QR text. BarcodeDetector (where the browser has it) is the fast way; jsQR
// (Apache-2.0) reads the same frames everywhere else. Frames are scaled down before decoding: fast
// enough, and a code filling much of the picture still has several pixels per module. One camera at
// a time: while the Zielvideo runs, the scanner says so instead of failing vaguely.
import jsQR from 'jsqr';
import { cameraBusyMessage, claimCamera } from './cameraClaim.ts';
import { cameraError } from './cameraErrors.ts';

const MAX_SEITE = 1000;
const TAKT_MS = 80;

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
}

/** What the scanner needs from the browser — the real one by default, stand-ins in tests. */
export interface ScanEnv {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  createCanvas(): HTMLCanvasElement;
  detector(): BarcodeDetectorLike | null;
  setTimer(run: () => void, ms: number): number;
  clearTimer(handle: number): void;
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
): Promise<Scanner> {
  const claim = claimCamera('QR-Scanner');
  if (!claim.ok) throw new ScanBusyError(claim.busyWith);
  let stream: MediaStream;
  try {
    stream = await env.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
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
  const detector = env.detector();
  let gestoppt = false;
  let takt = 0;
  const weiter = () => {
    if (!gestoppt) takt = env.setTimer(schauen, TAKT_MS);
  };
  const schauen = () => {
    if (gestoppt) return;
    if (!ctx || video.videoWidth === 0) return weiter();
    if (detector) {
      detector
        .detect(video)
        .then((funde) => {
          const text = funde[0]?.rawValue;
          if (text && !gestoppt) onCode(text);
        })
        .catch(() => undefined) // a frame it cannot read: the next one
        .finally(weiter);
      return;
    }
    const faktor = Math.min(1, MAX_SEITE / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * faktor);
    canvas.height = Math.round(video.videoHeight * faktor);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const bild = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const text = decodeImage(bild.data, bild.width, bild.height);
    if (text) onCode(text);
    weiter();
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
