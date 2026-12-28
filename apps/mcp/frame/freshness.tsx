"use client";

import { Banner, Button, IconButton } from "@agent-tools/design-kit";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import styles from "./shell.module.css";

interface View {
  page: "approvals" | "tasks";
  version: string;
  checkLinear?: () => Promise<boolean>;
}

interface Controls {
  show: (view: View | undefined) => void;
  refresh: () => void;
  busy: boolean;
}

export const Live = createContext<Controls | null>(null);

/** Register the version that actually reached the screen, including on Back. */
export function Refresh({ page, version, checkLinear }: View) {
  const live = useContext(Live);
  const show = live?.show;
  useEffect(() => {
    show?.({ page, version, checkLinear });
    return () => show?.(undefined);
  }, [show, page, version, checkLinear]);
  return (
    <IconButton
      size="sm"
      variant="ghost"
      icon="refresh"
      label={live?.busy ? "Refreshing" : "Refresh"}
      disabled={live?.busy}
      onClick={live?.refresh}
    />
  );
}

function editing() {
  const active = document.activeElement;
  return (
    document.querySelector(
      'dialog[open], [role="dialog"], [aria-modal="true"]',
    ) ||
    active?.matches("input,textarea,select,[contenteditable=true]") ||
    Array.from(document.querySelectorAll("textarea,input")).some((field) =>
      field instanceof HTMLTextAreaElement
        ? field.value !== field.defaultValue
        : field instanceof HTMLInputElement &&
          field.type !== "hidden" &&
          (field.type === "checkbox" || field.type === "radio"
            ? field.checked !== field.defaultChecked
            : field.value !== field.defaultValue),
    )
  );
}

export function useFreshness() {
  const router = useRouter();
  const [view, show] = useState<View>();
  const [count, setCount] = useState<number>();
  const [problem, setProblem] = useState(false);
  const [held, setHeld] = useState(false);
  const [linearFailed, setLinearFailed] = useState(false);
  const [busy, start] = useTransition();
  const [slow, setSlow] = useState(false);
  const retry = useRef(() => {});
  const rendering = useRef(false);
  useEffect(() => {
    rendering.current = busy;
    if (!busy) {
      setSlow(false);
      return;
    }
    const timeout = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timeout);
  }, [busy]);

  useEffect(() => {
    let stopped = false;
    let pointer = false;
    let last = performance.now();
    let staleSince: number | undefined;
    // Start-to-start leaves about a second for the changed view to paint.
    let delay = 1000;
    let timer: ReturnType<typeof setTimeout>;
    let flight: AbortController | undefined;
    let linearDue = last + 20000;
    let checking = false;
    let changed = false;
    let manual = false;
    const down = () => {
      pointer = true;
    };
    const up = () => {
      pointer = false;
    };

    function apply() {
      if (stopped || document.hidden || rendering.current || !changed) return;
      if (pointer || editing()) {
        setHeld(true);
        return;
      }
      setHeld(false);
      manual = false;
      changed = false;
      rendering.current = true;
      start(() => router.refresh());
    }

    async function linear() {
      if (!view?.checkLinear || checking || performance.now() < linearDue)
        return;
      checking = true;
      linearDue = performance.now() + 20000;
      const timeout = setTimeout(() => {
        if (!stopped) setLinearFailed(true);
      }, 5000);
      try {
        const different = await view.checkLinear();
        if (stopped) return;
        setLinearFailed(false);
        changed ||= different;
        apply();
      } catch {
        if (!stopped) setLinearFailed(true);
      } finally {
        clearTimeout(timeout);
        checking = false;
      }
    }

    async function poll() {
      if (stopped || document.hidden || flight) return;
      clearTimeout(timer);
      const began = performance.now();
      const request = new AbortController();
      flight = request;
      const timeout = setTimeout(() => request.abort(), 5000);
      try {
        const response = await fetch(
          view ? `/freshness?page=${view.page}` : "/freshness",
          {
            signal: request.signal,
            cache: "no-store",
            redirect: "error",
          },
        );
        if (!response.ok) throw new Error();
        const { waiting, version } = await response.json();
        if (
          !Number.isSafeInteger(waiting) ||
          waiting < 0 ||
          (view ? typeof version !== "string" : version !== null)
        )
          throw new Error();
        if (stopped || document.hidden) return;
        setCount(waiting);
        last = performance.now();
        delay = 1000;
        if (view && view.version !== version) staleSince ??= last;
        else staleSince = undefined;
        setProblem(
          staleSince !== undefined && last - staleSince > 5000 && !editing(),
        );
        changed ||= manual || (!!view && view.version !== version);
        apply();
        if (!rendering.current) void linear();
      } catch {
        if (!stopped && !document.hidden) {
          setProblem(true);
          delay = Math.min(delay * 2, 15000);
        }
      } finally {
        clearTimeout(timeout);
        flight = undefined;
        if (!stopped && !document.hidden)
          timer = setTimeout(
            poll,
            Math.max(100, delay - (performance.now() - began)),
          );
      }
    }

    function resume() {
      if (document.hidden) {
        clearTimeout(timer);
        flight?.abort();
        up();
      } else {
        if (performance.now() - last > 25000) setProblem(true);
        void poll();
      }
    }

    retry.current = () => {
      manual = true;
      void poll();
    };
    setHeld(false);
    setLinearFailed(false);
    const watch = setInterval(() => {
      if (!document.hidden && performance.now() - last > 25000)
        setProblem(true);
    }, 1000);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    void poll();
    return () => {
      stopped = true;
      clearInterval(watch);
      clearTimeout(timer);
      flight?.abort();
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, [view, router]);

  const refresh = () => retry.current();
  const notice =
    problem || slow
      ? "Updates paused. Reconnecting…"
      : linearFailed
        ? "Linear may be out of date."
        : held
          ? "Changes available. Finish editing to update."
          : null;
  return {
    count,
    controls: { show, refresh, busy },
    banner: notice && (
      <div role="status" className={styles.live}>
        <Banner
          tone="warning"
          actions={
            !held && (
              <Button size="sm" disabled={busy} onClick={refresh}>
                Refresh
              </Button>
            )
          }
        >
          {notice}
        </Banner>
      </div>
    ),
  };
}
