"use client";

import {
  Banner,
  Button,
  Icon,
  IconButton,
  Spinner,
} from "@agent-tools/design-kit";
import { usePathname } from "next/navigation";
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  dialogOpen,
  IDLE,
  listenForPull,
  PAGE_SCROLLER,
  pullInteraction,
  REFRESH_FAILED,
  type RefreshPage,
} from "./pull-to-refresh";
import styles from "./pull-to-refresh.module.css";

export interface RefreshControl {
  refresh: () => void;
}

const ManualRefresh = createContext<
  (RefreshControl & { busy: boolean; disabled: boolean }) | null
>(null);

export function RefreshButton() {
  const control = useContext(ManualRefresh);
  if (!control) return null;
  return (
    <IconButton
      size="sm"
      variant="ghost"
      icon="refresh"
      label={control.busy ? "Refreshing" : "Refresh"}
      aria-disabled={control.disabled || undefined}
      onClick={control.refresh}
    />
  );
}

/** Wraps either the frame's scrolling contents or a standalone document page. */
export function PullToRefresh({
  children,
  onRefresh,
  standalone = false,
  ref,
}: {
  children: ReactNode;
  onRefresh: RefreshPage;
  standalone?: boolean;
  ref?: Ref<RefreshControl>;
}) {
  const path = usePathname();
  const area = useRef<HTMLDivElement>(null);
  const interaction = useRef<ReturnType<typeof pullInteraction>>(null);
  const [view, show] = useState(IDLE);
  const [connected, setConnected] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Navigation cancels the gesture without remounting page content.
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    const scroller = standalone
      ? document.scrollingElement
      : element.closest(PAGE_SCROLLER);
    if (!scroller) return;
    show(IDLE);
    const pull = pullInteraction({
      atTop: () => scroller.scrollTop <= 0 && !dialogOpen(),
      refresh: onRefresh,
      show,
    });
    interaction.current = pull;
    const stop = listenForPull(element, pull);
    setConnected(true);
    return () => {
      interaction.current = null;
      stop();
    };
  }, [onRefresh, path, standalone]);

  const refresh = useCallback(() => void interaction.current?.request(), []);
  useImperativeHandle(ref, () => ({ refresh }), [refresh]);
  const pulling = view.phase === "pulling" || view.phase === "ready";
  const refreshing = view.phase === "refreshing";
  const control = useMemo(
    () => ({ busy: refreshing, disabled: !connected || refreshing, refresh }),
    [connected, refreshing, refresh],
  );
  const settled = view.phase === "idle" && view.announcement;
  const label = refreshing
    ? "Refreshing…"
    : view.phase === "ready"
      ? "Release to refresh"
      : settled
        ? "Page refreshed"
        : "Pull down to refresh";

  return (
    <div
      ref={area}
      className={styles.root}
      data-standalone-page={standalone || undefined}
      data-pull-refresh={view.phase}
      style={{ "--pull-offset": `${view.offset}px` } as CSSProperties}
    >
      <div aria-hidden className={styles.statusBar} data-status-bar="page" />
      <div aria-hidden className={styles.reveal}>
        <div className={styles.indicator}>
          <span className={styles.badge}>
            {refreshing ? (
              <Spinner size={14} />
            ) : (
              <Icon
                name={
                  settled
                    ? "check"
                    : view.phase === "ready"
                      ? "arrow-up"
                      : "arrow-down"
                }
                size={14}
              />
            )}
            {(!refreshing || view.offset > 0) && label}
          </span>
        </div>
      </div>
      <div className={styles.content} data-pullable-content="">
        <ManualRefresh value={control}>{children}</ManualRefresh>
      </div>
      <p className="ls-sr" role="status">
        {pulling ? label : view.announcement}
      </p>
      {refreshing && view.offset === 0 && (
        <div aria-hidden className={styles.notice}>
          <span className={styles.badge}>
            <Spinner size={14} />
            {label}
          </span>
        </div>
      )}
      {view.phase === "error" && (
        <div className={styles.notice}>
          <Banner
            tone="warning"
            actions={
              <Button size="sm" onClick={refresh}>
                Try again
              </Button>
            }
          >
            {REFRESH_FAILED}
          </Banner>
        </div>
      )}
    </div>
  );
}
