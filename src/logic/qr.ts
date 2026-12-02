// A QR code as an SVG path (qrcode-generator, MIT) — pure: no canvas, no DOM. The quiet zone around
// it (RAND modules) is what camera apps need to find it.
import qrcode from 'qrcode-generator';

export const RAND = 4;

export type QrKorrektur = 'L' | 'M';

export interface QrBild {
  /** Width and height in modules, quiet zone included. */
  readonly seite: number;
  /** One square per dark module, for <path d>. */
  readonly pfad: string;
  /** Modules per side without the quiet zone. */
  readonly module: number;
}

/** The dark modules, row by row (no quiet zone). Throws when the text is too long for any QR code. */
export function qrModule(text: string, korrektur: QrKorrektur = 'M'): boolean[][] {
  const code = qrcode(0, korrektur);
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => code.isDark(r, c)),
  );
}

export function qrBild(text: string, korrektur: QrKorrektur = 'M'): QrBild {
  const zeilen = qrModule(text, korrektur);
  const n = zeilen.length;
  const teile: string[] = [];
  zeilen.forEach((zeile, r) =>
    zeile.forEach((dunkel, c) => {
      if (dunkel) teile.push(`M${c + RAND},${r + RAND}h1v1h-1z`);
    }),
  );
  return { seite: n + 2 * RAND, pfad: teile.join(''), module: n };
}

/** Grey-scale RGBA pixels of a code, for tests and canvases: `skala` pixels per module, quiet zone. */
export function qrPixel(
  text: string,
  skala = 4,
  korrektur: QrKorrektur = 'M',
): { data: Uint8ClampedArray; breite: number } {
  const zeilen = qrModule(text, korrektur);
  const breite = (zeilen.length + 2 * RAND) * skala;
  const data = new Uint8ClampedArray(breite * breite * 4).fill(255);
  zeilen.forEach((zeile, r) =>
    zeile.forEach((dunkel, c) => {
      if (!dunkel) return;
      for (let y = 0; y < skala; y += 1) {
        for (let x = 0; x < skala; x += 1) {
          const i = (((r + RAND) * skala + y) * breite + (c + RAND) * skala + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }
    }),
  );
  return { data, breite };
}
