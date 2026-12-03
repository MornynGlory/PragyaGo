// Shared mailbox for the Adjust-pin screen to hand its confirmed coords back
// to the calling screen. The caller registers a listener before
// router.push('/places/adjust'); the adjust screen fires exactly once on
// Confirm, then navigates back. Keeps the two screens decoupled without
// making the state global or living in the URL.

export type AdjustKind = 'pickup' | 'dropoff' | 'stop';

export type AdjustResult = {
  kind: AdjustKind;
  lat: number;
  lng: number;
  address: string;
  stopIndex?: number;
};

type Listener = (r: AdjustResult) => void;

let pending: Listener | null = null;

export function expectAdjustResult(fn: Listener) {
  pending = fn;
}

export function clearAdjustExpect() {
  pending = null;
}

export function deliverAdjustResult(r: AdjustResult) {
  const fn = pending;
  pending = null;
  if (fn) fn(r);
}
