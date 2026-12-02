import { useEffect, useRef, useState } from 'react';
import {
  alignToGroup,
  confirmedShift,
  beatsInWindow,
  groupHit,
  isMilestone,
  type Beat,
  type BeatCount,
  type GroupAlignment,
  type HitMark,
} from '../logic/metronome';

/**
 * A group hit and what it did to the beat; `waiting`: off the beat, but the shift waits for a
 * second hit to confirm it.
 */
export type HitAlignment = GroupAlignment & { size: number; waiting: boolean };

// Look-ahead scheduling: every 25 ms the beats of the next 100 ms are handed to the audio clock,
// which plays them exactly on time even when the page is busy.
const TICK_MS = 25;
const AHEAD_S = 0.1;

type Tone = 'beat' | 'accent' | 'milestone';

function tone(context: AudioContext, time: number, kind: Tone): OscillatorNode {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  // the milestone: lower and longer, clearly not a beat of the pattern
  oscillator.frequency.value = kind === 'milestone' ? 520 : kind === 'accent' ? 1320 : 880;
  const length = kind === 'milestone' ? 0.35 : 0.08;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(kind === 'milestone' ? 0.9 : 0.6, time + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(time);
  oscillator.stop(time + length + 0.02);
  return oscillator;
}

interface Run {
  /** Audio time of beat 0. */
  start: number;
  bpm: number;
}

/**
 * A beat on the audio clock, shared by the metronome and the counter with beat: start (needs a tap
 * on touch devices), stop, realign to another start, the last beat played and a flash per beat.
 */
export function useBeat(pattern: readonly string[]) {
  const context = useRef<AudioContext | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [beat, setBeat] = useState<Beat | null>(null);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState('');
  // group counts (counter with beat): the recent counts on the audio clock and the end of the last
  // hit used — read and changed only in tap handlers
  const counts = useRef<BeatCount[]>([]);
  const used = useRef(-Infinity);
  // the hit before (no hit since), to confirm a shift with a second one
  const previous = useRef<HitMark | null>(null);
  // the page is on screen; the newest start (a slower earlier one must not win); the flash timer
  const mounted = useRef(true);
  const startToken = useRef(0);
  const flashTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const audio = context.current;
    if (!run || !audio) return;
    // from the start itself: a realigned start lies a moment in the past, its beat plays at once
    let scheduledUntil = run.start;
    const pending: Beat[] = [];
    // tones handed to the audio clock but not yet played: a realigned or stopped run takes them
    // back, else the old beat sounds next to the new one (a double tone)
    const queued: { oscillator: OscillatorNode; time: number }[] = [];
    const timer = window.setInterval(() => {
      const until = audio.currentTime + AHEAD_S;
      for (const next of beatsInWindow(run.start, run.bpm, scheduledUntil, until)) {
        const first = pattern.length > 0 && next.index % pattern.length === 0;
        const time = Math.max(next.time, audio.currentTime);
        queued.push({
          oscillator: tone(
            audio,
            time,
            isMilestone(pattern, next.index) ? 'milestone' : first ? 'accent' : 'beat',
          ),
          time,
        });
        pending.push(next);
      }
      scheduledUntil = until;
      while (queued.length > 0 && (queued[0]?.time ?? Infinity) < audio.currentTime - 1)
        queued.shift();
    }, TICK_MS);
    let frame = requestAnimationFrame(function show() {
      while (pending.length > 0 && (pending[0]?.time ?? Infinity) <= audio.currentTime) {
        const due = pending.shift();
        if (due) {
          setBeat(due);
          setFlash(true);
          window.clearTimeout(flashTimer.current);
          flashTimer.current = window.setTimeout(() => setFlash(false), 120);
        }
      }
      frame = requestAnimationFrame(show);
    });
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(flashTimer.current);
      cancelAnimationFrame(frame);
      for (const { oscillator, time } of queued) {
        if (time <= audio.currentTime) continue;
        try {
          oscillator.stop();
        } catch {
          // already ended
        }
      }
    };
  }, [run, pattern]);

  // the audio device is given back when the page of the beat is left
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      startToken.current += 1;
      void context.current?.close().catch(() => undefined);
      context.current = null;
    };
  }, []);

  /** Started by a plain tap: touch browsers only allow audio after a completed tap. */
  async function start(bpm: number) {
    if (!mounted.current) return;
    const token = ++startToken.current;
    try {
      const audio = (context.current ??= new AudioContext());
      await audio.resume();
      // left the page, stopped or started again while waiting: this start is void
      if (!mounted.current || token !== startToken.current) return;
      setBeat(null);
      setError('');
      counts.current = [];
      used.current = -Infinity;
      previous.current = null;
      setRun({ start: audio.currentTime + 0.05, bpm });
    } catch (reason) {
      if (mounted.current && token === startToken.current)
        setError(`Ton nicht verfügbar: ${String(reason)}`);
    }
  }

  return {
    running: run !== null,
    run,
    beat,
    flash,
    error,
    start,
    stop: () => {
      startToken.current += 1; // a start still waiting for the audio device must not run on
      setRun(null);
    },
    /** Runs on from a new beat 0 (the beat count starts again there). */
    realign: (start: number) => setRun((current) => (current ? { ...current, start } : current)),
    /**
     * A count of one person (press time, performance clock): when it completes a group hit
     * (`groupHit`), the beat moves to it only when this hit and the one before it are both off
     * the same way a repetition apart (`confirmedShift`). Returns the hit, or null (beat not
     * running, no hit yet).
     */
    groupCount: (who: string, pressedAt: number, people: number): HitAlignment | null => {
      const audio = context.current;
      if (!run || !audio) return null;
      const at = audio.currentTime - (performance.now() - pressedAt) / 1000;
      // a few seconds are enough for a hit and its corridor
      counts.current = [...counts.current.filter((c) => c.at > at - 4), { who, at }];
      const hit = groupHit(counts.current, people, used.current);
      if (!hit) return null;
      used.current = hit.last;
      // where the hit lies against the beat; whether it moves the beat decides the confirmation
      const seen = alignToGroup(run.start, run.bpm, pattern, hit.taps);
      const middle = hit.taps.reduce((sum, tap) => sum + tap, 0) / hit.taps.length;
      const mark = { middle, deviation: seen.deviation };
      const shift = confirmedShift(previous.current, mark, run.bpm, pattern);
      if (shift) setRun({ ...run, start: middle });
      previous.current = shift ? null : mark;
      return {
        ...seen,
        start: shift ? middle : run.start,
        realigned: shift,
        waiting: !shift && seen.realigned,
        size: hit.taps.length,
      };
    },
    /** A press time (performance clock, ms) on the audio clock; undefined before the first start. */
    toAudioTime: (pressedAt: number) => {
      const audio = context.current;
      return audio ? audio.currentTime - (performance.now() - pressedAt) / 1000 : undefined;
    },
  };
}
