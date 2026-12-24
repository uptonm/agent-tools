import { useSyncExternalStore } from "react";

/** The width below which the styles make a page for a phone. */
const PHONE = "(width <= 768px)";

function watch(onChange: () => void) {
  const query = matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** For what a style alone can't do. Without scripts, it's no phone. */
export const useIsPhone = (): boolean =>
  useSyncExternalStore(
    watch,
    () => matchMedia(PHONE).matches,
    () => false,
  );
