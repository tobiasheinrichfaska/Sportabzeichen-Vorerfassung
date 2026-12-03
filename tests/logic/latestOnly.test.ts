import { latestOnly } from '../../src/logic/latestOnly';
import { mergeInto } from '../../src/logic/merge';
import { sampleWorkbook } from '../fixtures/testCatalog';

describe('latestOnly', () => {
  it('drops the answer of a job started before the choice changed', () => {
    const jobs = latestOnly();
    const slow = jobs.begin();
    jobs.invalidate(); // the selection or size changed meanwhile
    expect(jobs.isCurrent(slow)).toBe(false);
    const fresh = jobs.begin();
    expect(jobs.isCurrent(fresh)).toBe(true);
    expect(jobs.isCurrent(slow)).toBe(false);
    jobs.begin(); // a second press supersedes the first
    expect(jobs.isCurrent(fresh)).toBe(false);
  });
});

describe('mergeInto', () => {
  it('merges into the workbook it is given (the newest) and returns it as „before“', () => {
    const base = sampleWorkbook();
    const newest = { ...base, athletes: base.athletes.slice(1) }; // a removal since the last render
    const merged = mergeInto(newest, base, {});
    expect(merged.ok).toBe(true);
    if (merged.ok) {
      expect(merged.before).toBe(newest);
      expect(merged.workbook.athletes.length).toBeGreaterThanOrEqual(newest.athletes.length);
    }
  });
  it('reports a refusal instead of staying silent', () => {
    const base = sampleWorkbook();
    const other = { ...base, year: base.year + 1 };
    const refused = mergeInto(base, other, {});
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.errors.join(' ')).toMatch(/Prüfungsjahr/);
  });
});
