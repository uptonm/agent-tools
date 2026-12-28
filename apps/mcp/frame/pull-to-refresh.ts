import { useEffect } from "react";

export const PAGE_SCROLLER = ".ls-shell > .frame > .scroll";
const STANDALONE = "[data-standalone-page]";
const DIALOG = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';
const EXCLUDED = `dialog, ${DIALOG}, pre, code, .ls-code, .ls-code-input, input, select, textarea, button, a, label, [contenteditable]`;
const DISTANCE = 90;

export function dialogOpen() {
  const dialogs = document.querySelectorAll(`dialog[open], ${DIALOG}`);
  return Array.from(dialogs).some(
    (dialog) => dialog.getClientRects().length > 0,
  );
}

function scrollerForPull(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest(EXCLUDED)) return;
  const outer = target.closest(PAGE_SCROLLER);
  const page = outer ?? target.closest(STANDALONE);
  const scroller = outer ?? document.scrollingElement;
  if (!page || !scroller || !atTop(scroller)) return;
  for (
    let node: Element | null = target;
    node && node !== page;
    node = node.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (/auto|scroll/.test(overflowY) && node.scrollHeight > node.clientHeight)
      return;
    if (/auto|scroll/.test(overflowX) && node.scrollWidth > node.clientWidth)
      return;
  }
  return scroller;
}

function atTop(scroller: Element) {
  return scroller.isConnected && scroller.scrollTop <= 0 && !dialogOpen();
}

export type PullProgress = "pulling" | "ready" | undefined;

/** Pull from the top of the page while the content stays in place. */
export function usePullToRefresh(
  refresh: () => void,
  show: (value: PullProgress) => void,
  busy: boolean,
  path: string,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: Navigation ends a pull in the shared frame.
  useEffect(() => {
    if (busy) return;
    let origin:
      | { id: number; x: number; y: number; scroller: Element }
      | undefined;
    let progress: PullProgress;
    function indicate(next: PullProgress) {
      if (progress !== next) show(next);
      progress = next;
    }
    function cancel() {
      origin = undefined;
      indicate(undefined);
    }
    function start(event: TouchEvent) {
      cancel();
      const t = event.touches[0];
      if (t && event.touches.length === 1) {
        const scroller = scrollerForPull(event.target);
        if (!scroller) return;
        origin = {
          id: t.identifier,
          x: t.clientX,
          y: t.clientY,
          scroller,
        };
      }
    }
    function move(event: TouchEvent) {
      const t = event.touches[0];
      if (!origin || !t) return;
      if (event.touches.length !== 1 || t.identifier !== origin.id)
        return cancel();
      const y = t.clientY - origin.y;
      const x = Math.abs(t.clientX - origin.x);
      if (y < -8 || (x > 20 && x > y / 2)) return cancel();
      if (y <= 0 || y <= 2 * x) {
        indicate(undefined);
        return;
      }
      if (!atTop(origin.scroller)) return cancel();
      if (event.cancelable) event.preventDefault();
      indicate(y >= DISTANCE ? "ready" : y >= 16 ? "pulling" : undefined);
    }
    function end(event: TouchEvent) {
      const t = event.changedTouches[0];
      const pulled =
        origin &&
        progress === "ready" &&
        t?.identifier === origin.id &&
        t.clientY - origin.y >= DISTANCE &&
        atTop(origin.scroller);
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
    document.addEventListener("visibilitychange", cancel);
    return () => {
      cancel();
      document.removeEventListener("touchstart", start, true);
      document.removeEventListener("touchmove", move, true);
      document.removeEventListener("touchend", end, true);
      document.removeEventListener("touchcancel", cancel, true);
      document.removeEventListener("visibilitychange", cancel);
    };
  }, [busy, path, refresh, show]);
}
