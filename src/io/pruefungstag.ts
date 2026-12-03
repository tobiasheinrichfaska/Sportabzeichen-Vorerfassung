// The small own storage entry of „Prüfungstag“ (device name, state per device). Not part of the
// workbook; a convenience only, every failure is returned, never thrown.
import {
  addPending,
  EMPTY_SESSION,
  mergeRecord,
  parseSession,
  serializeSession,
  type MergeSource,
  type SessionState,
} from '../logic/session';
import type { Workbook } from '../logic/types';
import { newId } from './ids';

const KEY = 'sportabzeichen-vorerfassung:pruefungstag';

export function readSession(): SessionState {
  try {
    return parseSession(window.localStorage.getItem(KEY));
  } catch {
    return EMPTY_SESSION;
  }
}

/** Returns an error text when the browser refused to store. */
export function writeSession(state: SessionState): string | null {
  try {
    window.localStorage.setItem(KEY, serializeSession(state));
    return null;
  } catch (error) {
    return `Browser-Speicher nicht beschreibbar: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Notes a merge made on „Übertragen“ among the open ones of „Prüfungstag“ (never blocks the merge). */
export function recordMerge(info: {
  source: MergeSource;
  before: Workbook;
  after: Workbook;
  incoming: Workbook;
}): string | null {
  const record = mergeRecord(
    new Date().toISOString(),
    info.source,
    info.before,
    info.after,
    info.incoming,
  );
  return writeSession(addPending(readSession(), record, newId('uebernahme')));
}
