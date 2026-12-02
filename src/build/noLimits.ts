// Proof that a built page carries no plain limit tables: every catalog of the build has an empty
// requirements list (the minified bundle writes it `requirements:[],spaz:`) and none of the local
// package's pictures is inlined. An encrypted block (live build with the password) is allowed — it
// is opaque; what must never appear is plain text next to it.
export function checkNoLimits(
  html: string,
): { ok: true; catalogs: number } | { ok: false; problem: string } {
  const empty = (html.match(/requirements:\[\],spaz:/g) ?? []).length;
  const all = (html.match(/,spaz:\{/g) ?? []).length;
  if (all === 0 || empty !== all) {
    return {
      ok: false,
      problem: `enthält Grenzwerte oder keinen Katalog (${empty} von ${all} leer).`,
    };
  }
  // plain JSON or object notation of a limit row / a picture of the local details
  if (/requirements"?:\[\{/.test(html) || /data:image\/webp;base64,/.test(html)) {
    return {
      ok: false,
      problem: 'enthält Klartext der lokalen Tabellen (Grenzwerte oder Bilder).',
    };
  }
  return { ok: true, catalogs: all };
}
