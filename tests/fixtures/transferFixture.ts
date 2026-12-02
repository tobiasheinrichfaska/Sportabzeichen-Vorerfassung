import type { Workbook } from '../../src/logic/types';
import { athlete, sampleWorkbook } from './testCatalog';

/** Invented: 20 children in two groups, 6 values each, ids shaped like the app's (`newId`). */
export function classWorkbook(): Workbook {
  const names = [
    'Anna',
    'Ben',
    'Clara',
    'David',
    'Emma',
    'Finn',
    'Greta',
    'Hannes',
    'Ida',
    'Jonas',
  ];
  const hex = (n: number) =>
    (0x9e3779b97f4a7c15n * BigInt(n + 1)).toString(16).padStart(16, '0').slice(-16);
  const athletes = Array.from({ length: 20 }, (_, i) =>
    athlete({
      id: `kind-${hex(i)}`,
      firstName: names[i % 10] as string,
      birthYear: 2012 + (i % 7),
      sex: i % 2 === 0 ? 'w' : 'm',
    }),
  );
  const exercises: [string, (i: number) => number][] = [
    ['run-endurance', (i) => 300 + 7 * i],
    ['sprint', (i) => 90 + i],
    ['throw-ball', (i) => 1200 + 35 * i],
    ['standing-long-jump', (i) => 130 + 3 * i],
    ['rope-skipping', (i) => 20 + i],
    ['high-jump', (i) => 80 + i],
  ];
  const measurements = athletes.flatMap((a, i) =>
    exercises.map(([exerciseId, value], k) => ({
      id: `wert-${hex(i * 10 + k + 100)}`,
      athleteId: a.id,
      exerciseId,
      value: value(i),
      date: '2026-06-1' + (k % 5),
    })),
  );
  return {
    ...sampleWorkbook(),
    athletes,
    groups: [
      { id: 'gruppe-a1', name: 'Klasse 3a', athleteIds: athletes.slice(0, 12).map((a) => a.id) },
      { id: 'gruppe-b2', name: 'Klasse 3b', athleteIds: athletes.slice(12).map((a) => a.id) },
    ],
    measurements,
    plans: athletes.map((a) => ({ athleteId: a.id, exerciseId: 'sprint' })),
    manualAssessments: [],
    profileChoices: [
      {
        athleteId: (athletes[0] as { id: string }).id,
        group: 'speed',
        measurementId: (measurements[1] as { id: string }).id,
      },
    ],
  };
}
