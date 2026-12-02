// One camera at a time: the Zielvideo and the QR scanner must not run together (a phone gives the
// camera to one user; the second would fail with a vague error). Whoever wants the camera claims it
// and says who it is; a second claim is refused and names the holder.

let holder: string | null = null;

export type CameraClaim = { ok: true; release: () => void } | { ok: false; busyWith: string };

export function claimCamera(owner: string): CameraClaim {
  if (holder !== null) return { ok: false, busyWith: holder };
  holder = owner;
  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      if (holder === owner) holder = null;
    },
  };
}

/** The sentence for a refused claim. */
export function cameraBusyMessage(busyWith: string): string {
  return `Die Kamera wird gerade für „${busyWith}“ benutzt – dort zuerst ausschalten.`;
}
