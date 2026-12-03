// The receiving side of the camera scan, without any UI: feeds the codes the scanner reads into a
// receiver, keeps „the same foreign code, every 80 ms“ from flooding the page with notes, and — when
// putting the parts together fails — starts over instead of staying finished for good.
import {
  addChunk,
  emptyReceiver,
  finishTransfer,
  progress,
  type Codec,
  type Progress,
  type Receiver,
  type TransferResult,
} from './transfer.ts';
import type { Catalog } from './types.ts';

/** The same note is shown again only after this long. */
export const NOTE_GAP_MS = 3000;

export type ScanFeed =
  | { kind: 'ignored' }
  | { kind: 'note'; message: string }
  | { kind: 'progress'; progress: Progress };

export interface ScanReceive {
  /** One code text from the camera. */
  feed(text: string): ScanFeed;
  /** Puts the parts together. On failure the parts are dropped and scanning can begin again. */
  finish(catalogs: readonly Catalog[], codec: Codec | null): Promise<TransferResult>;
  /** Forgets everything received. */
  reset(): void;
  progress(): Progress;
}

export function createScanReceive(now: () => number): ScanReceive {
  let receiver: Receiver = emptyReceiver();
  let finished = false;
  let lastNote: { message: string; at: number } | null = null;
  return {
    feed(text) {
      if (finished) return { kind: 'ignored' };
      const added = addChunk(receiver, text);
      if (added.status === 'duplicate') return { kind: 'ignored' };
      if (added.status === 'rejected') {
        const at = now();
        if (lastNote && lastNote.message === added.message && at - lastNote.at < NOTE_GAP_MS) {
          return { kind: 'ignored' };
        }
        lastNote = { message: added.message, at };
        return { kind: 'note', message: added.message };
      }
      receiver = added.receiver;
      lastNote = null;
      return { kind: 'progress', progress: progress(receiver) };
    },
    async finish(catalogs, codec) {
      finished = true;
      const result = await finishTransfer(receiver, catalogs, codec);
      if (!result.ok) {
        receiver = emptyReceiver();
        finished = false;
      }
      return result;
    },
    reset() {
      receiver = emptyReceiver();
      finished = false;
      lastNote = null;
    },
    progress: () => progress(receiver),
  };
}
