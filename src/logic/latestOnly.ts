// „Only the newest answer counts“: an async job (packing QR codes for a selection) takes a ticket
// when it starts; changing the selection or size invalidates every ticket handed out so far, so a
// slow answer for the old choice can never overwrite what the page shows now.
export interface LatestOnly {
  /** Starts a job; its ticket stays current until the next `begin` or `invalidate`. */
  begin(): number;
  /** The inputs changed: every running job is out of date. */
  invalidate(): void;
  isCurrent(ticket: number): boolean;
}

export function latestOnly(): LatestOnly {
  let counter = 0;
  return {
    begin: () => (counter += 1),
    invalidate: () => {
      counter += 1;
    },
    isCurrent: (ticket) => ticket === counter,
  };
}
