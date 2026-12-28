import { useEffect } from "react";

const EXCLUDED =
  'dialog, [role="dialog"], [aria-modal="true"], pre, code, input, select, textarea, button, a, [contenteditable]';
const DISTANCE = 90;

export function canPullFrom(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest(EXCLUDED)) return false;
  const outer = target.closest(".ls-shell > .frame > .scroll");
  if (!outer || outer.scrollTop > 0) return false;
  for (
    let node: Element | null = target;
    node && node !== outer;
    node = node.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (/auto|scroll/.test(overflowY) && node.scrollHeight > node.clientHeight)
      return false;
    if (/auto|scroll/.test(overflowX) && node.scrollWidth > node.clientWidth)
      return false;
  }
  return true;
}

/** A single downward pull from the top of the outer scroller. The content
 * stays in place, including on pages too short to scroll. */
export function usePullToRefresh(
  refresh: () => void,
  ready: (value: boolean) => void,
) {
  useEffect(() => {
    let origin:
      | { id: number; x: number; y: number; target: EventTarget | null }
      | undefined;
    let armed = false;
    function cancel() {
      origin = undefined;
      if (armed) ready(false);
      armed = false;
    }
    function start(event: TouchEvent) {
      cancel();
      const t = event.touches[0];
      if (t && event.touches.length === 1 && canPullFrom(event.target)) {
        origin = {
          id: t.identifier,
          x: t.clientX,
          y: t.clientY,
          target: event.target,
        };
      }
    }
    function move(event: TouchEvent) {
      const t = event.touches[0];
      if (!origin || !t || t.identifier !== origin.id) return;
      const y = t.clientY - origin.y;
      const x = Math.abs(t.clientX - origin.x);
      if (y < -8 || (x > 20 && x > y / 2)) return cancel();
      if (y > 12 && y > 2 * x) {
        if (!canPullFrom(origin.target)) return cancel();
        if (event.cancelable) event.preventDefault();
      }
      const next = y >= DISTANCE && canPullFrom(origin.target);
      if (next !== armed) ready(next);
      armed = next;
    }
    function end(event: TouchEvent) {
      const pulled =
        armed && origin && event.changedTouches[0]?.identifier === origin.id;
      cancel();
      if (pulled) refresh();
    }
    const options = { passive: true, capture: true };
    document.addEventListener("touchstart", start, options);
    document.addEventListener("touchmove", move, {
      capture: true,
      passive: false,
    });
    document.addEventListener("touchend", end, options);
    document.addEventListener("touchcancel", cancel, options);
    return () => {
      document.removeEventListener("touchstart", start, true);
      document.removeEventListener("touchmove", move, true);
      document.removeEventListener("touchend", end, true);
      document.removeEventListener("touchcancel", cancel, true);
    };
  }, [refresh, ready]);
}
