// Asking the browser for the camera can take as long as a person needs to answer the permission
// dialog. If the page is left (or the switch turned off) meanwhile, the stream that finally arrives
// must not stay on with nobody holding it: it is stopped and the claim let go.
import type { CameraClaim } from './cameraClaim.ts';

/**
 * Awaits `asking`. Returns the stream, or null when `isStale()` says nobody wants it any more — then
 * its tracks are stopped and the claim released. A refusal releases the claim and rethrows.
 */
export async function receiveCamera(
  asking: Promise<MediaStream>,
  claim: Extract<CameraClaim, { ok: true }>,
  isStale: () => boolean,
): Promise<MediaStream | null> {
  let stream: MediaStream;
  try {
    stream = await asking;
  } catch (error) {
    claim.release();
    throw error;
  }
  if (isStale()) {
    stream.getTracks().forEach((track) => track.stop());
    claim.release();
    return null;
  }
  return stream;
}
