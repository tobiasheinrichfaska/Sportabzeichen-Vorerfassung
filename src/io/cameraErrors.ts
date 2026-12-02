// Why a camera did not start, in words for the examiner — shared by the Zielvideo and the QR scanner.

/** What the browser's refusal means for the examiner (DOMException names). */
export const CAMERA_ERRORS: Readonly<Record<string, string>> = {
  NotAllowedError:
    'Die Kamera ist für diese Seite nicht erlaubt – in den Einstellungen des Browsers freigeben.',
  SecurityError: 'Die Kamera ist für diese Seite nicht erlaubt.',
  NotFoundError: 'Keine Kamera gefunden.',
  OverconstrainedError: 'Keine passende Kamera gefunden.',
  NotReadableError: 'Die Kamera wird gerade von einer anderen App benutzt.',
};

export function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  return CAMERA_ERRORS[name] ?? `Die Kamera ließ sich nicht starten (${name || String(error)}).`;
}
