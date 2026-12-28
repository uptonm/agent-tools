"use client";

import { Banner, Button, IconButton, Spinner } from "@agent-tools/design-kit";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { syncAppBadge } from "./app-badge";
import {
  dialogOpen,
  PAGE_SCROLLER,
  type PullProgress,
  usePullToRefresh,
} from "./pull-to-refresh";
import styles from "./shell.module.css";

const POLL_MS = 1000;
const SOURCE_MS = 20_000;
const STALE_MS = 25_000;
const TIMEOUT_MS = 5000;
const EDITABLE =
  'input:not([type="hidden"], [type="submit"], [type="button"], [type="reset"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

interface View {
  page: string;
  version: string;
  startedAt?: number;
  source?: string;
  checkGitHub?: () => Promise<number | undefined>;
  checkLinear?: () => Promise<boolean>;
}

interface Controls {
  show: (view: View | undefined) => void;
  refresh: () => void;
  checked: (source: string, at: number, path: string) => void;
  busy: boolean;
}

export const Live = createContext<Controls | null>(null);

/** Register the version that actually reached the screen, including on Back. */
export function PageVersion({
  page,
  version,
  startedAt,
  source,
  checkLinear,
  checkGitHub,
}: View) {
  const show = useContext(Live)?.show;
  useEffect(() => {
    show?.({ page, version, startedAt, source, checkLinear, checkGitHub });
    return () => show?.(undefined);
  }, [show, page, version, startedAt, source, checkLinear, checkGitHub]);
  return null;
}

export const Refresh = PageVersion;

/** A candidate snapshot only counts once the source has actually answered. */
export function SourceChecked({ source, at }: { source: string; at: number }) {
  const checked = useContext(Live)?.checked;
  const path = usePathname();
  useEffect(() => checked?.(source, at, path), [checked, source, at, path]);
  return null;
}

export function RefreshButton() {
  const live = useContext(Live);
  if (!live) return null;
  return (
    <IconButton
      size="sm"
      variant="ghost"
      icon="refresh"
      label={live.busy ? "Refreshing" : "Refresh"}
      disabled={live.busy}
      onClick={live.refresh}
    />
  );
}

function typing() {
  return document.activeElement?.matches(EDITABLE);
}

function fieldValue(field: Element) {
  if (
    field instanceof HTMLInputElement &&
    ["checkbox", "radio"].includes(field.type)
  )
    return String(field.checked);
  if (field instanceof HTMLSelectElement && field.multiple) {
    return JSON.stringify(
      Array.from(field.selectedOptions, (option) => option.value),
    );
  }
  if (
    field instanceof HTMLInputElement ||
    field instanceof HTMLSelectElement ||
    field instanceof HTMLTextAreaElement
  )
    return field.value;
  return field.textContent;
}

export function useFreshness({ pollPage = true, appBadge = false } = {}) {
  const router = useRouter();
  const path = usePathname();
  const current = useRef<View | undefined>(undefined);
  const show = useCallback((view: View | undefined) => {
    current.current = view;
  }, []);
  const verified = useRef<
    { source: string; at: number; path: string } | undefined
  >(undefined);
  const checked = useCallback((source: string, at: number, path: string) => {
    if (verified.current?.path === path && verified.current.at > at) return;
    verified.current = { source, at, path };
  }, []);
  const [count, setCount] = useState<number>();
  const [paused, setPaused] = useState<boolean>();
  const [problem, setProblem] = useState(false);
  const [stale, setStale] = useState(false);
  const [held, setHeld] = useState<"editing" | "reading">();
  const [expiredSource, setExpiredSource] = useState<string>();
  const [busy, start] = useTransition();
  const [checkingSource, startSource] = useTransition();
  const [showSource, setShowSource] = useState(false);
  const [refreshingSource, setRefreshingSource] = useState(false);
  const [pull, setPull] = useState<PullProgress>();
  const [slow, setSlow] = useState(false);
  const retry = useRef(() => {});
  const rendering = useRef(false);
  const isRendering = busy || checkingSource;

  useEffect(() => {
    rendering.current = isRendering;
    if (!isRendering) {
      setShowSource(false);
      setSlow(false);
      return;
    }
    const timeout = setTimeout(() => setSlow(true), TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [isRendering]);

  useEffect(() => {
    let stopped = false;
    let usedPage = false;
    const pointers = new Set<number>();
    const drafts = new Map<Element, string | null>();
    let last = performance.now();
    let delay = POLL_MS;
    let timer: ReturnType<typeof setTimeout>;
    let flight: AbortController | undefined;
    let suspended: AbortController | undefined;
    let linearChecked = last;
    let linearDue = last + SOURCE_MS;
    let checking = false;
    let githubDue = last + SOURCE_MS;
    let checkingGitHub = false;
    let linearChange: View | undefined;
    let manual = false;
    let checkingManualSource = false;
    let checkedManualSource = false;
    let databaseChange: { view: View; version: string } | undefined;
    let attempted: string | undefined;
    let sourceChange: View | undefined;
    let triedSource: View | undefined;
    let triedAt = 0;
    let sourceView: View | undefined;
    let sourceDeadline = 0;
    let firstSourceAt: number | undefined;
    let verifiedStamp: number | undefined;
    let verifiedAt: number | undefined;
    let serverTime: { at: number; received: number } | undefined;

    const down = (event: PointerEvent) => {
      pointers.add(event.pointerId);
      if (
        event.target instanceof Element &&
        event.target.closest(PAGE_SCROLLER)
      )
        usedPage = true;
      remember(event);
    };
    const up = (event: PointerEvent) => pointers.delete(event.pointerId);
    const reading = () =>
      usedPage && (document.querySelector(PAGE_SCROLLER)?.scrollTop ?? 0) > 0;
    function scrolling() {
      // Browsers can move a newly streamed page to keep its first row anchored.
      usedPage = true;
    }
    function keyScroll(event: KeyboardEvent) {
      if (
        [
          "Home",
          "End",
          "PageUp",
          "PageDown",
          "ArrowUp",
          "ArrowDown",
          " ",
        ].includes(event.key)
      )
        scrolling();
    }

    function remember(event: Event) {
      const field =
        event.target instanceof Element && event.target.closest(EDITABLE);
      if (field && !drafts.has(field)) drafts.set(field, fieldValue(field));
    }
    function submit(event: Event) {
      if (event.target instanceof Element) {
        const form = event.target;
        for (const field of drafts.keys()) {
          if (form.contains(field)) drafts.delete(field);
        }
      }
    }
    function hasDrafts() {
      let dirty = false;
      for (const [field, before] of drafts) {
        if (!field.isConnected) drafts.delete(field);
        else if (fieldValue(field) !== before) dirty = true;
      }
      return dirty;
    }

    function apply() {
      if (
        stopped ||
        document.hidden ||
        rendering.current ||
        checkingManualSource
      )
        return;
      const view = current.current;
      const database =
        databaseChange?.view === view ? databaseChange : undefined;
      const databaseDue = !!database && database.version !== attempted;
      const sourceDue = !!view && sourceChange === view;
      const linearDiffers = !!view && linearChange === view;
      if (!manual && !databaseDue && !sourceDue && !linearDiffers) {
        setHeld(undefined);
        return;
      }
      if (
        pointers.size ||
        dialogOpen() ||
        hasDrafts() ||
        (!manual && typing())
      ) {
        setHeld("editing");
        return;
      }
      if (!manual && reading()) {
        setHeld("reading");
        return;
      }
      setHeld(undefined);
      if (manual && view?.checkGitHub && !checkedManualSource) {
        setRefreshingSource(true);
        // A Specs render reads the shared copy. Check GitHub before rendering it.
        checkedManualSource = true;
        checkingManualSource = true;
        void github(view, true);
        return;
      }
      if (manual) {
        // The refreshed server frame includes the badges, even if polling fails.
        setCount(undefined);
        setPaused(undefined);
        linearChecked = performance.now();
        linearDue = linearChecked + SOURCE_MS;
      }
      // A render can miss an observed revision. Keep polling for recovery or
      // newer data, but never spend another automatic render on that revision.
      if (database) attempted = database.version;
      if (sourceDue) {
        triedSource = view;
        triedAt = performance.now();
      }
      // Periodic provider reads keep the page current without showing a
      // spinner each time the check has nothing new to display.
      const refresh =
        manual || databaseDue || linearDiffers ? start : startSource;
      manual = false;
      checkedManualSource = false;
      sourceChange = undefined;
      linearChange = undefined;
      rendering.current = true;
      refresh(() => router.refresh());
    }

    async function linear(view: View | undefined) {
      if (!view?.checkLinear || checking || performance.now() < linearDue)
        return;
      checking = true;
      linearDue = performance.now() + SOURCE_MS;
      const timeout = setTimeout(() => {
        if (!stopped && current.current === view && !document.hidden)
          setExpiredSource("Linear");
      }, TIMEOUT_MS);
      try {
        const different = await view.checkLinear();
        if (stopped || current.current !== view || document.hidden) return;
        linearChecked = performance.now();
        setExpiredSource(undefined);
        if (different) linearChange = view;
        apply();
      } catch {
        if (!stopped && current.current === view && !document.hidden)
          setExpiredSource("Linear");
      } finally {
        clearTimeout(timeout);
        checking = false;
      }
    }

    async function github(view: View | undefined, immediate = false) {
      if (
        !view?.checkGitHub ||
        checkingGitHub ||
        (!immediate && performance.now() < githubDue)
      )
        return;
      checkingGitHub = true;
      githubDue = performance.now() + SOURCE_MS;
      const timeout = setTimeout(() => {
        if (!stopped && !document.hidden && current.current?.page === "specs")
          setExpiredSource("GitHub");
        if (!stopped && checkingManualSource) setSlow(true);
      }, TIMEOUT_MS);
      try {
        const at = await view.checkGitHub();
        if (
          !stopped &&
          !document.hidden &&
          current.current?.page === "specs" &&
          at !== undefined
        ) {
          if (verified.current?.path !== path || verified.current.at < at) {
            verified.current = { source: "GitHub", at, path };
          }
          setExpiredSource(undefined);
          void poll();
        }
      } catch {
        if (!stopped && !document.hidden && current.current?.page === "specs")
          setExpiredSource("GitHub");
      } finally {
        clearTimeout(timeout);
        checkingGitHub = false;
        if (!stopped && checkingManualSource) {
          checkingManualSource = false;
          setRefreshingSource(false);
          setSlow(false);
          apply();
        }
      }
    }

    function sourceDue(view: View | undefined, now: number) {
      if (view?.source && view.startedAt !== undefined) {
        if (!serverTime) return false;
        if (sourceView !== view) {
          sourceView = view;
          sourceDeadline = serverTime.received + view.startedAt - serverTime.at;
        }
        const age = now - sourceDeadline;
        let displayedAge = age;
        if (view.source === "GitHub") {
          firstSourceAt ??= sourceDeadline;
          const result = verified.current;
          if (
            result?.path === path &&
            result.source === view.source &&
            result.at !== verifiedStamp
          ) {
            verifiedStamp = result.at;
            verifiedAt = serverTime.received + result.at - serverTime.at;
          }
          displayedAge = now - (verifiedAt ?? firstSourceAt);
        }
        setExpiredSource(displayedAge >= STALE_MS ? view.source : undefined);
        if (view.checkGitHub) return false;
        if (
          age >= SOURCE_MS &&
          (triedSource !== view || now - triedAt >= SOURCE_MS)
        ) {
          return true;
        }
      } else if (view?.checkLinear && now - linearChecked >= STALE_MS) {
        setExpiredSource("Linear");
      }
      return false;
    }

    async function poll() {
      if (!pollPage || stopped || document.hidden || flight) return;
      clearTimeout(timer);
      const began = performance.now();
      const view = current.current;
      const request = new AbortController();
      flight = request;
      const timeout = setTimeout(() => request.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(
          view ? `/freshness?page=${view.page}` : "/freshness",
          { signal: request.signal, cache: "no-store", redirect: "error" },
        );
        if (!response.ok) throw new Error();
        const { waiting, version, paused, checkedAt } = await response.json();
        if (
          !Number.isSafeInteger(waiting) ||
          waiting < 0 ||
          typeof paused !== "boolean" ||
          !Number.isSafeInteger(checkedAt) ||
          (view ? typeof version !== "string" : version !== null)
        )
          throw new Error();
        if (stopped || document.hidden || request.signal.aborted) return;
        setCount(waiting);
        if (appBadge) void syncAppBadge(waiting);
        setPaused(paused);
        last = performance.now();
        delay = POLL_MS;
        serverTime = { at: checkedAt, received: began };
        setProblem(false);
        if (current.current === view) {
          if (view && view.version !== version) {
            databaseChange = { view, version };
            setStale(attempted === version);
          } else if (view) {
            databaseChange = undefined;
            attempted = undefined;
            setStale(false);
          }
          sourceChange = sourceDue(view, last) ? view : undefined;
          apply();
          void github(view);
          if (!rendering.current) void linear(view);
        }
      } catch {
        if (!stopped && !document.hidden && request !== suspended) {
          setProblem(true);
          delay = Math.min(delay * 2, 15000);
        }
      } finally {
        clearTimeout(timeout);
        flight = undefined;
        if (!stopped && !document.hidden) {
          timer = setTimeout(
            poll,
            request === suspended
              ? 0
              : Math.max(100, delay - (performance.now() - began)),
          );
        }
        suspended = undefined;
      }
    }

    function resume() {
      if (document.hidden) {
        clearTimeout(timer);
        suspended = flight;
        flight?.abort();
        pointers.clear();
      } else {
        if (pollPage && performance.now() - last > STALE_MS) setProblem(true);
        if (manual) apply();
        void poll();
      }
    }

    retry.current = () => {
      if (document.hidden) return;
      if (rendering.current) {
        setShowSource(true);
        return;
      }
      manual = true;
      apply();
      void poll();
    };
    setHeld(undefined);
    setExpiredSource(undefined);
    setRefreshingSource(false);
    setShowSource(false);
    setStale(false);
    setSlow(false);
    const watch = setInterval(() => {
      if (document.hidden) return;
      if (manual) apply();
      if (!pollPage) return;
      const now = performance.now();
      if (now - last > STALE_MS) setProblem(true);
      const view = current.current;
      if (view?.source || view?.checkLinear) sourceDue(view, now);
    }, POLL_MS);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    document.addEventListener("wheel", scrolling, {
      capture: true,
      passive: true,
    });
    document.addEventListener("keydown", keyScroll, true);
    document.addEventListener("focusin", remember, true);
    document.addEventListener("beforeinput", remember, true);
    document.addEventListener("submit", submit, true);
    void poll();
    return () => {
      stopped = true;
      retry.current = () => {};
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
      document.removeEventListener("wheel", scrolling, true);
      document.removeEventListener("keydown", keyScroll, true);
      document.removeEventListener("focusin", remember, true);
      document.removeEventListener("beforeinput", remember, true);
      document.removeEventListener("submit", submit, true);
    };
  }, [appBadge, path, pollPage, router]);

  const refresh = useCallback(() => retry.current(), []);
  const refreshing = busy || (checkingSource && showSource) || refreshingSource;
  usePullToRefresh(refresh, setPull, refreshing, path);
  const notice =
    pull === "ready"
      ? "Release to refresh."
      : pull === "pulling"
        ? "Pull down to refresh."
        : slow && refreshing
          ? "Refresh is taking longer than usual."
          : refreshing
            ? "Refreshing…"
            : held === "editing"
              ? "Changes available. Finish editing to update."
              : problem
                ? "Updates paused. Reconnecting…"
                : held === "reading"
                  ? "Changes available."
                  : stale
                    ? "This page may be out of date."
                    : expiredSource
                      ? `${expiredSource} may be out of date.`
                      : null;
  return {
    count,
    paused,
    controls: { show, refresh, checked, busy: refreshing },
    banner: notice && (
      <div role="status" className={styles.live}>
        <Banner
          tone={pull || refreshing ? "info" : "warning"}
          actions={
            !pull &&
            held !== "editing" &&
            !refreshing && (
              <Button size="sm" onClick={refresh}>
                Refresh
              </Button>
            )
          }
        >
          <span className={styles.refreshNotice}>
            {refreshing && <Spinner size={14} />}
            {notice}
          </span>
        </Banner>
      </div>
    ),
  };
}

/** Standalone pages have no badges or background freshness requests. */
export function StandaloneRefresh({ children }: { children: ReactNode }) {
  return useContext(Live) ? (
    children
  ) : (
    <StandalonePage>{children}</StandalonePage>
  );
}

function StandalonePage({ children }: { children: ReactNode }) {
  const { controls, banner } = useFreshness({ pollPage: false });
  return (
    <div data-standalone-page>
      <Live value={controls}>
        <div className={styles.standaloneRefresh}>
          <RefreshButton />
        </div>
        {children}
      </Live>
      {banner}
    </div>
  );
}
