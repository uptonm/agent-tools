/** Which of the three sizes the window is. The kit swaps to its phone parts at 768. */

import { useSyncExternalStore } from "react";

export type Size = "phone" | "middle" | "wide";

const PHONE = "(max-width: 768px)";
/** Under this there's no room for the list and the Now column side by side. */
const MIDDLE = "(max-width: 1199px)";

const read = (): Size =>
  matchMedia(PHONE).matches
    ? "phone"
    : matchMedia(MIDDLE).matches
      ? "middle"
      : "wide";

function watch(changed: () => void) {
  const lists = [PHONE, MIDDLE].map((query) => matchMedia(query));
  for (const list of lists) list.addEventListener("change", changed);
  return () => {
    for (const list of lists) list.removeEventListener("change", changed);
  };
}

export const useSize = () => useSyncExternalStore(watch, read);
