// Guard: per-child boxes on „Je Kind“ keep local state (copy text, chosen SpAz names). Without a
// key of the child, the state of one child was shown for the next one (no DOM test setup here).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('„Je Kind“', () => {
  const source = readFileSync(
    join(__dirname, '..', '..', 'src', 'ui', 'pages', 'ResultPages.tsx'),
    'utf8',
  );

  it.each(['SpazBox'])('renders %s keyed by the child', (name) => {
    const tag = new RegExp(`<${name}\\b[^>]*>`, 's').exec(source)?.[0] ?? '';
    expect(tag).toMatch(/\bkey=\{child\.id\}/);
  });
});
