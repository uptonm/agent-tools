"use client";

import { SetupStepper } from "@agent-tools/design-kit";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import styles from "./steps.module.css";

export interface Step {
  title: string;
  /** What there is to do. Without it, the step can't be done yet. */
  todo?: ReactNode;
  /** What stays of it once it's done. */
  done?: ReactNode;
}

const Next = createContext(() => {});

/** Goes on to the next step, for one that ends without asking the server. */
export const useNextStep = () => useContext(Next);

/**
 * The kit's stepper: one step at a time. Without a script, nothing could go on
 * from one to the next, so then the later ones show what there is to do as well.
 */
export function Steps({
  steps,
  start,
  hasFailed = false,
  hasMoved,
}: {
  steps: readonly Step[];
  /** The step to begin with, counted from 0. */
  start: number;
  hasFailed?: boolean;
  /** Whether a press on this page led here. The keyboard then goes on at the step's main button. */
  hasMoved: boolean;
}) {
  const [current, setCurrent] = useState(start);
  const list = useRef<HTMLDivElement>(null);
  const isFirst = current === start && !hasMoved;
  useEffect(() => {
    if (isFirst) return;
    list.current
      ?.querySelector<HTMLElement>(`[aria-current="step"] .main-action`)
      ?.focus();
  }, [isFirst]);
  const shown = steps.map(({ title, todo, done }, at) => {
    if (at === current) return { title };
    if (at < current) return { title, description: done };
    return {
      title,
      description: todo && <div className={styles.later}>{todo}</div>,
    };
  });
  return (
    <Next value={() => setCurrent(current + 1)}>
      <div ref={list} className={styles.steps}>
        <SetupStepper
          // Its types only know text here, but it shows anything.
          steps={shown as { title: string; description?: string }[]}
          current={current}
          error={hasFailed && current === start}
        >
          {steps[current]?.todo}
        </SetupStepper>
      </div>
    </Next>
  );
}
