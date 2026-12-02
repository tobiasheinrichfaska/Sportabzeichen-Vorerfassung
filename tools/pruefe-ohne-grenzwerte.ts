// Proof that a built file carries no limit tables: every catalog of the build has an empty
// requirements list (the minified bundle writes it `requirements:[],spaz:`). Used by the check
// „Tests“ (runner without the companion) and for the live build everywhere.
// Usage: node tools/pruefe-ohne-grenzwerte.ts dist/index.html dist-live/index.html
import { readFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Keine Datei angegeben.');
  process.exit(2);
}
let failed = false;
for (const file of files) {
  const html = readFileSync(file, 'utf8');
  const empty = (html.match(/requirements:\[\],spaz:/g) ?? []).length;
  const all = (html.match(/,spaz:\{/g) ?? []).length;
  if (all === 0 || empty !== all) {
    console.error(`${file}: enthält Grenzwerte oder keinen Katalog (${empty} von ${all} leer).`);
    failed = true;
  } else {
    console.log(`${file}: ohne Grenzwerte (${all} Katalog/Kataloge).`);
  }
}
process.exit(failed ? 1 : 0);
