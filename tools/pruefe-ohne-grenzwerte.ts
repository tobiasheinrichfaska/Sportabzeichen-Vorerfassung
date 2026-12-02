// Proof that a built file carries no plain limit tables (see src/build/noLimits.ts). Used by the
// check „Tests“ (runner without the companion) and for the live build everywhere — also where an
// encrypted block is embedded: that one is opaque, plain text next to it fails.
// Usage: node tools/pruefe-ohne-grenzwerte.ts dist/index.html dist-live/index.html
import { readFileSync } from 'node:fs';
import { checkNoLimits } from '../src/build/noLimits.ts';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Keine Datei angegeben.');
  process.exit(2);
}
let failed = false;
for (const file of files) {
  const result = checkNoLimits(readFileSync(file, 'utf8'));
  if (result.ok) {
    console.log(`${file}: ohne Grenzwerte im Klartext (${result.catalogs} Katalog/Kataloge).`);
  } else {
    console.error(`${file}: ${result.problem}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
