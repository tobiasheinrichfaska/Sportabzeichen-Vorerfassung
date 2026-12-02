import jsQR from 'jsqr';
import { RAND, qrBild, qrModule, qrPixel } from '../../src/logic/qr';
import { decodeImage } from '../../src/io/qrScan';
import { packWorkbook } from '../../src/logic/transfer';
import { classWorkbook } from '../fixtures/transferFixture';

describe('QR encoder', () => {
  it('draws one square per dark module inside a quiet zone', () => {
    const bild = qrBild('Hallo');
    const dunkel = qrModule('Hallo').flat().filter(Boolean).length;
    expect(bild.seite).toBe(bild.module + 2 * RAND);
    expect(bild.pfad.split('M').length - 1).toBe(dunkel);
    expect(bild.pfad.startsWith('M')).toBe(true);
  });

  it('is read back by jsQR from the rendered pixels', () => {
    for (const text of ['Hallo', 'Kind-7/Zeile 3: ok', 'x'.repeat(300)]) {
      const { data, breite } = qrPixel(text, 4);
      expect(jsQR(data, breite, breite)?.data).toBe(text);
      expect(decodeImage(data, breite, breite)).toBe(text);
    }
    expect(decodeImage(new Uint8ClampedArray(40 * 40 * 4).fill(255), 40, 40)).toBeNull();
  });

  it('carries every frame of a class transfer through encode → decode', async () => {
    const { chunks } = await packWorkbook(classWorkbook(), { session: 1 });
    for (const chunk of chunks) {
      const { data, breite } = qrPixel(chunk, 3);
      expect(decodeImage(data, breite, breite)).toBe(chunk);
    }
  });
});
