import { claimCamera } from '../../src/io/cameraClaim';
import { cameraError } from '../../src/io/cameraErrors';
import { ScanBusyError, scanError, scannerStarten, type ScanEnv } from '../../src/io/qrScan';
import { qrPixel } from '../../src/logic/qr';

/** A video, a canvas and a camera made of plain objects. */
function stand(
  text: string,
  options: {
    detector?: boolean | 'failing' | 'no-qr';
    denyCamera?: string;
    cost?: number;
    pending?: boolean;
  } = {},
) {
  const { data, breite } = qrPixel(text, 4);
  const stopped: boolean[] = [];
  const timers: (() => void)[] = [];
  const delays: number[] = [];
  let clock = 0;
  let answer: (stream: MediaStream) => void = () => undefined;
  const track = { stop: () => stopped.push(true) };
  const video = {
    videoWidth: breite,
    videoHeight: breite,
    srcObject: null as unknown,
    muted: false,
    setAttribute: () => undefined,
    play: () => Promise.resolve(),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage: () => undefined,
      getImageData: () => ({ data, width: breite, height: breite }),
    }),
  };
  const env: ScanEnv = {
    getUserMedia: () => {
      if (options.denyCamera)
        return Promise.reject(Object.assign(new Error('x'), { name: options.denyCamera }));
      const camera = { getTracks: () => [track] } as unknown as MediaStream;
      return options.pending
        ? new Promise<MediaStream>((resolve) => (answer = resolve))
        : Promise.resolve(camera);
    },
    createCanvas: () => canvas as unknown as HTMLCanvasElement,
    detector: () => {
      if (options.detector === 'failing')
        return { detect: () => Promise.reject(new Error('InvalidStateError')) };
      if (options.detector === 'no-qr')
        return {
          detect: () => Promise.resolve([{ rawValue: 'falsch' }]),
          getSupportedFormats: () => Promise.resolve(['ean_13']),
        };
      return options.detector ? { detect: () => Promise.resolve([{ rawValue: text }]) } : null;
    },
    setTimer: (run, ms) => {
      delays.push(ms);
      return timers.push(run);
    },
    clearTimer: () => undefined,
    now: () => {
      clock += options.cost ?? 0;
      return clock;
    },
  };
  const camera = { getTracks: () => [track] } as unknown as MediaStream;
  return {
    env,
    video: video as unknown as HTMLVideoElement,
    stopped,
    timers,
    delays,
    answer: () => answer(camera),
  };
}

describe('QR scanner with stand-ins', () => {
  it('reads a code with jsQR from the frames and stops the camera', async () => {
    const { env, video, stopped, timers } = stand('SV-teil-1');
    const seen: string[] = [];
    const scanner = await scannerStarten(video, (t) => seen.push(t), env);
    expect(seen).toEqual(['SV-teil-1']);
    (timers.shift() as () => void)(); // the next tick
    expect(seen).toHaveLength(2);
    scanner.stop();
    expect(stopped).toEqual([true]);
    scanner.stop();
    expect(stopped).toEqual([true]);
  });

  it('takes BarcodeDetector where there is one', async () => {
    const { env, video } = stand('über-detector', { detector: true });
    const seen: string[] = [];
    const scanner = await scannerStarten(video, (t) => seen.push(t), env);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen).toEqual(['über-detector']);
    scanner.stop();
  });

  it('falls back to jsQR when BarcodeDetector.detect keeps failing', async () => {
    const { env, video, timers } = stand('SV-teil-2', { detector: 'failing' });
    const seen: string[] = [];
    const scanner = await scannerStarten(video, (t) => seen.push(t), env);
    await new Promise((resolve) => setTimeout(resolve, 0));
    (timers.shift() as () => void)();
    expect(seen).toEqual(['SV-teil-2']);
    scanner.stop();
  });

  it('does not take a detector that cannot read qr_code', async () => {
    const { env, video } = stand('SV-teil-3', { detector: 'no-qr' });
    const seen: string[] = [];
    const scanner = await scannerStarten(video, (t) => seen.push(t), env);
    expect(seen).toEqual(['SV-teil-3']);
    scanner.stop();
  });

  it('rests in proportion to what a jsQR frame cost', async () => {
    const { env, video, delays } = stand('SV-teil-4', { cost: 100 });
    const scanner = await scannerStarten(video, () => undefined, env);
    expect(delays.at(-1)).toBeGreaterThanOrEqual(200);
    scanner.stop();
  });

  it('lets go of the camera claim at once when aborted while the camera is being asked for', async () => {
    const { env, video, stopped, answer } = stand('x', { pending: true });
    const first = new AbortController();
    const asking = scannerStarten(video, () => undefined, env, first.signal);
    first.abort();
    await expect(asking).rejects.toMatchObject({ name: 'AbortError' });
    const second = claimCamera('QR-Scanner'); // the second start of a doubled effect
    expect(second.ok).toBe(true);
    if (second.ok) second.release();
    answer(); // the late permission answer: the stream must not stay on
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(stopped).toEqual([true]);
  });

  it('names a refused camera and lets go of the claim', async () => {
    const { env, video } = stand('x', { denyCamera: 'NotAllowedError' });
    await expect(scannerStarten(video, () => undefined, env)).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    expect(scanError(Object.assign(new Error('x'), { name: 'NotAllowedError' }))).toMatch(
      /nicht erlaubt/,
    );
    const again = claimCamera('Test');
    expect(again.ok).toBe(true);
    if (again.ok) again.release();
  });

  it('never runs together with the Zielvideo camera', async () => {
    const zielvideo = claimCamera('Zielvideo');
    expect(zielvideo.ok).toBe(true);
    const { env, video } = stand('x');
    const refused = scannerStarten(video, () => undefined, env);
    await expect(refused).rejects.toBeInstanceOf(ScanBusyError);
    await refused.catch((e: unknown) => expect(scanError(e)).toMatch(/Zielvideo/));
    if (zielvideo.ok) zielvideo.release();
    const scanner = await scannerStarten(video, () => undefined, env);
    expect(claimCamera('Zielvideo')).toMatchObject({ ok: false, busyWith: 'QR-Scanner' });
    scanner.stop();
    const free = claimCamera('Zielvideo');
    expect(free.ok).toBe(true);
    if (free.ok) free.release();
  });

  it('has texts for the usual camera errors', () => {
    expect(cameraError(Object.assign(new Error('x'), { name: 'NotReadableError' }))).toMatch(
      /anderen App/,
    );
    expect(cameraError(new Error('seltsam'))).toMatch(/ließ sich nicht starten/);
  });
});
