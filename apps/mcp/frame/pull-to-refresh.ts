export const PAGE_SCROLLER = ".ls-shell > .frame > .scroll";
const DIALOG =
  'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]';
const EXCLUDED = `dialog, ${DIALOG}, [role="menu"], [role="listbox"],
  pre, code, .ls-code, .ls-code-input, input, select, textarea, button, a,
  label, [contenteditable], [data-no-pull-refresh]`;

export function dialogOpen() {
  return Array.from(document.querySelectorAll(DIALOG)).some(
    (dialog) => dialog.getClientRects().length > 0,
  );
}

function hasSelection() {
  return window.getSelection()?.isCollapsed === false;
}

const THRESHOLD = 90;
const MAX_PULL = 84;
const REST = 48;
const SLOP = 8;

export type RefreshPage = (started: () => void) => Promise<void>;

export type PullView = {
  phase: "idle" | "pulling" | "ready" | "refreshing" | "error";
  offset: number;
  announcement?: string;
};

export const IDLE: PullView = { phase: "idle", offset: 0 };
export const REFRESH_FAILED = "Page couldn’t refresh.";

interface Finger {
  id: number;
  x: number;
  y: number;
}

export function pullInteraction({
  atTop,
  refresh,
  show,
}: {
  atTop: () => boolean;
  refresh: RefreshPage;
  show: (view: PullView) => void;
}) {
  let origin: Finger | undefined;
  let phase: "pulling" | "ready" | undefined;
  let pending = false;
  let disposed = false;

  function cancel() {
    origin = undefined;
    if (phase) show(IDLE);
    phase = undefined;
  }

  async function request() {
    if (pending || disposed) return;
    pending = true;
    origin = undefined;
    const pulled = phase !== undefined;
    phase = undefined;
    let started = false;
    try {
      const result = refresh(() => {
        if (disposed) return;
        started = true;
        show({
          phase: "refreshing",
          offset: atTop() ? REST : 0,
          announcement: "Refreshing page.",
        });
      });
      // A draft or dialog can defer the refresh. Close the pull while it waits.
      if (pulled && !started) show(IDLE);
      await result;
      if (!disposed) show({ ...IDLE, announcement: "Page refreshed." });
    } catch {
      if (!disposed)
        show({ phase: "error", offset: 0, announcement: REFRESH_FAILED });
    } finally {
      pending = false;
    }
  }

  return {
    start(finger: Finger) {
      cancel();
      if (!pending && atTop()) origin = finger;
    },
    move(finger: Finger, cancelable: boolean) {
      if (!origin) return false;
      const y = finger.y - origin.y;
      const x = Math.abs(finger.x - origin.x);
      if (
        finger.id !== origin.id ||
        y <= -SLOP ||
        (x >= SLOP && x >= y) ||
        (phase && y <= 0) ||
        !atTop()
      ) {
        cancel();
        return false;
      }
      if (!phase && (y < SLOP || y < 2 * x)) return false;
      if (!cancelable) {
        cancel();
        return false;
      }
      phase = y >= THRESHOLD ? "ready" : "pulling";
      show({ phase, offset: (MAX_PULL * y) / (y + 68) });
      return true;
    },
    end(finger: Finger) {
      if (
        phase === "ready" &&
        origin &&
        finger.id === origin.id &&
        finger.y - origin.y >= THRESHOLD &&
        atTop()
      )
        return request();
      cancel();
    },
    cancel,
    request,
    dispose() {
      disposed = true;
      origin = undefined;
      phase = undefined;
    },
  };
}

function allowsPull(target: EventTarget | null, area: HTMLElement) {
  if (
    !(target instanceof Element) ||
    !area.contains(target) ||
    target.closest(EXCLUDED) ||
    hasSelection()
  )
    return false;
  for (
    let node: Element | null = target;
    node && node !== area;
    node = node.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (
      (/auto|scroll/.test(overflowY) &&
        node.scrollHeight > node.clientHeight) ||
      (/auto|scroll/.test(overflowX) && node.scrollWidth > node.clientWidth)
    )
      return false;
  }
  return true;
}

function finger({ identifier: id, clientX: x, clientY: y }: Touch): Finger {
  return { id, x, y };
}

/** Non-passive touchmove lets Safari keep native scrolling until a pull claims the gesture. */
export function listenForPull(
  area: HTMLElement,
  pull: ReturnType<typeof pullInteraction>,
) {
  const events = new AbortController();
  const capture = { capture: true, signal: events.signal };
  const passive = { ...capture, passive: true };
  document.addEventListener(
    "touchstart",
    (event) => {
      const touch = event.touches[0];
      if (touch && event.touches.length === 1 && allowsPull(event.target, area))
        pull.start(finger(touch));
      else pull.cancel();
    },
    passive,
  );
  document.addEventListener(
    "touchmove",
    (event) => {
      const touch = event.touches[0];
      if (!touch || event.touches.length !== 1) pull.cancel();
      else if (pull.move(finger(touch), event.cancelable))
        event.preventDefault();
    },
    { ...capture, passive: false },
  );
  document.addEventListener(
    "touchend",
    (event) => {
      const touch = event.changedTouches[0];
      if (touch && event.touches.length === 0) void pull.end(finger(touch));
      else pull.cancel();
    },
    passive,
  );
  document.addEventListener("touchcancel", pull.cancel, passive);
  document.addEventListener(
    "pointercancel",
    (event) => {
      if (event.pointerType === "touch") pull.cancel();
    },
    capture,
  );
  document.addEventListener("visibilitychange", pull.cancel, capture);
  document.addEventListener(
    "selectionchange",
    () => {
      if (hasSelection()) pull.cancel();
    },
    capture,
  );
  return () => {
    events.abort();
    pull.dispose();
  };
}
