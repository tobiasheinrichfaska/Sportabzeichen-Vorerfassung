import { claimCamera } from '../../src/io/cameraClaim';
import { receiveCamera } from '../../src/io/cameraStart';

function camera() {
  const stopped: boolean[] = [];
  const stream = {
    getTracks: () => [{ stop: () => stopped.push(true) }],
  } as unknown as MediaStream;
  return { stream, stopped };
}

describe('receiveCamera', () => {
  it('stops a stream that arrives after the page was left and frees the claim', async () => {
    const { stream, stopped } = camera();
    const claim = claimCamera('Zielvideo');
    if (!claim.ok) throw new Error('claim');
    let stale = false;
    const result = receiveCamera(Promise.resolve(stream), claim, () => stale);
    stale = true; // unmounted while the dialog was open
    expect(await result).toBeNull();
    expect(stopped).toEqual([true]);
    const again = claimCamera('QR-Scanner');
    expect(again.ok).toBe(true);
    if (again.ok) again.release();
  });

  it('hands over a wanted stream untouched and frees the claim on refusal', async () => {
    const { stream, stopped } = camera();
    const claim = claimCamera('Zielvideo');
    if (!claim.ok) throw new Error('claim');
    expect(await receiveCamera(Promise.resolve(stream), claim, () => false)).toBe(stream);
    expect(stopped).toEqual([]);
    claim.release();
    const second = claimCamera('Zielvideo');
    if (!second.ok) throw new Error('claim');
    await expect(
      receiveCamera(Promise.reject(new Error('NotAllowedError')), second, () => false),
    ).rejects.toThrow();
    const free = claimCamera('x');
    expect(free.ok).toBe(true);
    if (free.ok) free.release();
  });
});
