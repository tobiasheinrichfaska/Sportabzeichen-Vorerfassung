import {
  addPending,
  assignPending,
  checkDeviceName,
  dismissPending,
  EMPTY_SESSION,
  mergeRecord,
  newDay,
  newSince,
  parseSession,
  partnerLines,
  removePartner,
  serializeSession,
  setDeviceName,
  PENDING_MAX,
  type SessionState,
} from '../../src/logic/session';

const wb = (children: number, measurements: number) => ({
  athletes: new Array(children).fill(0),
  measurements: new Array(measurements).fill(0),
});

const rec = (at: string, here = wb(5, 10), incoming = wb(4, 8)) =>
  mergeRecord(at, 'qr', wb(3, 6), here, incoming);

describe('checkDeviceName', () => {
  it('trims and collapses blanks', () => {
    expect(checkDeviceName('  Station   Lauf ')).toEqual({ ok: true, name: 'Station Lauf' });
  });
  it('refuses empty, too long and control characters', () => {
    expect(checkDeviceName('   ').ok).toBe(false);
    expect(checkDeviceName('x'.repeat(31)).ok).toBe(false);
    expect(checkDeviceName('a\u0007b').ok).toBe(false);
  });
});

describe('mergeRecord', () => {
  it('keeps numbers only and counts what was added', () => {
    const r = rec('2026-12-03T10:00:00.000Z');
    expect(r.incoming).toEqual({ children: 4, measurements: 8 });
    expect(r.here).toEqual({ children: 5, measurements: 10 });
    expect(r.added).toEqual({ children: 2, measurements: 4 });
    expect(Object.keys(r).sort()).toEqual(['added', 'at', 'here', 'incoming', 'source']);
  });
  it('never reports a negative addition (a merge that removed things)', () => {
    const r = mergeRecord('t', 'text', wb(5, 10), wb(4, 9), wb(1, 1));
    expect(r.added).toEqual({ children: 0, measurements: 0 });
  });
});

describe('pending and assigning', () => {
  it('assigns a pending merge to a new device and removes it from the open ones', () => {
    let s = addPending(EMPTY_SESSION, rec('2026-12-03T10:00:00.000Z'), 'p1');
    expect(s.pending).toHaveLength(1);
    const r = assignPending(s, 'p1', ' Ziel ');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    s = r.state;
    expect(s.pending).toHaveLength(0);
    expect(s.partners).toHaveLength(1);
    expect(s.partners[0]).toMatchObject({ name: 'Ziel', merges: 1 });
  });
  it('a second merge with the same name (any case) counts up and the newest shows', () => {
    let s = addPending(EMPTY_SESSION, rec('2026-12-03T10:00:00.000Z', wb(5, 10)), 'a');
    s = addPending(s, rec('2026-12-03T11:00:00.000Z', wb(6, 20)), 'b');
    const first = assignPending(s, 'b', 'Ziel');
    if (!first.ok) throw new Error('x');
    const second = assignPending(first.state, 'a', 'ziel');
    if (!second.ok) throw new Error('y');
    expect(second.state.partners).toHaveLength(1);
    expect(second.state.partners[0]).toMatchObject({
      name: 'Ziel',
      merges: 2,
      at: '2026-12-03T11:00:00.000Z',
    });
  });
  it('refuses an unknown id and a bad name without changing anything', () => {
    const s = addPending(EMPTY_SESSION, rec('t'), 'p1');
    expect(assignPending(s, 'zz', 'A').ok).toBe(false);
    expect(assignPending(s, 'p1', '').ok).toBe(false);
  });
  it('keeps at most PENDING_MAX and can dismiss one', () => {
    let s: SessionState = EMPTY_SESSION;
    for (let i = 0; i < PENDING_MAX + 3; i++) s = addPending(s, rec('t'), `p${i}`);
    expect(s.pending).toHaveLength(PENDING_MAX);
    expect(s.pending[0]?.id).toBe('p3');
    expect(dismissPending(s, 'p3').pending).toHaveLength(PENDING_MAX - 1);
  });
});

describe('what is new here', () => {
  const partner = { here: { children: 5, measurements: 10 } };
  it('counts only what is above the state of the last merge', () => {
    expect(newSince(partner, { children: 5, measurements: 14 })).toEqual({
      children: 0,
      measurements: 4,
    });
    expect(newSince(partner, { children: 2, measurements: 3 })).toEqual({
      children: 0,
      measurements: 0,
    });
  });
  it('the lines name the minimum and the unknown time honestly', () => {
    const s = assignPending(addPending(EMPTY_SESSION, rec('kaputt'), 'p'), 'p', 'Ziel');
    if (!s.ok) throw new Error('x');
    const partner = s.state.partners[0];
    if (!partner) throw new Error('x');
    const lines = partnerLines(partner, { children: 5, measurements: 12 });
    expect(lines.join('\n')).toContain('Zeit unbekannt');
    expect(lines.join('\n')).toContain('mindestens 2 Messwerte');
    const quiet = partnerLines(partner, { children: 5, measurements: 10 });
    expect(quiet[2]).toContain('nichts Neues');
  });
});

describe('storage text', () => {
  it('round-trips', () => {
    let s = setDeviceName(EMPTY_SESSION, 'Start');
    s = addPending(s, rec('2026-12-03T10:00:00.000Z'), 'p1');
    const r = assignPending(s, 'p1', 'Ziel');
    if (!r.ok) throw new Error('x');
    expect(parseSession(serializeSession(r.state))).toEqual(r.state);
  });
  it('garbage, other versions and broken entries give an empty or cleaned state', () => {
    expect(parseSession(null)).toEqual(EMPTY_SESSION);
    expect(parseSession('{{')).toEqual(EMPTY_SESSION);
    expect(parseSession('{"version":2}')).toEqual(EMPTY_SESSION);
    const cleaned = parseSession(
      JSON.stringify({
        version: 1,
        deviceName: 'x'.repeat(99),
        partners: [{ name: 1 }],
        pending: 5,
      }),
    );
    expect(cleaned).toEqual(EMPTY_SESSION);
  });
  it('newDay keeps the device name only; removePartner removes one', () => {
    let s = setDeviceName(EMPTY_SESSION, 'Start');
    s = addPending(s, rec('t'), 'p');
    expect(newDay(s)).toEqual({ ...EMPTY_SESSION, deviceName: 'Start' });
    const r = assignPending(s, 'p', 'Ziel');
    if (!r.ok) throw new Error('x');
    expect(removePartner(r.state, 'Ziel').partners).toHaveLength(0);
  });
});
