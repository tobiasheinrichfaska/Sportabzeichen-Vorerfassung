import { claimCamera } from '../../src/io/cameraClaim';
import { cameraError } from '../../src/io/cameraErrors';
import { ScanBusyError, scanError, scannerStarten, type ScanEnv } from '../../src/io/qrScan';
import { qrPixel } from '../../src/logic/qr';

/** A video, a canvas and a camera made of plain objects. */
function stand(text: string, options: { detector?: boolean; denyCamera?: string } = {}) {
  const { data, breite } = qrPixel(text, 4);
  const stopped: boolean[] = [];
  const timers: (() => void)[] = [];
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
    getUserMedia: () =>
      options.denyCamera
        ? Promise.reject(Object.assign(new Error('x'), { name: options.denyCamera }))
        : Promise.resolve({ getTracks: () => [track] } as unknown as MediaStream),
    createCanvas: () => canvas as unknown as HTMLCanvasElement,
    detector: () =>
      options.detector ? { detect: () => Promise.resolve([{ rawValue: text }]) } : null,
    setTimer: (run) => timers.push(run),
    clearTimer: () => undefined,
  };
  return { env, video: video as unknown as HTMLVideoElement, stopped, timers };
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
