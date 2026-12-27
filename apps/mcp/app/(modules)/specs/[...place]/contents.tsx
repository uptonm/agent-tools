"use client";

import { Icon } from "@agent-tools/design-kit";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { TitledCard } from "../../../../design/titled-card";
import styles from "./page.module.css";

export interface Heading {
  /** What its link ends with. */
  readonly id: string;
  readonly title: ReactNode;
}

/** How far below the top a heading counts as the one that's being read. */
const READ_FROM = 140;

const linkTo = (id: string) => `#${encodeURIComponent(id)}`;

/** What scrolls the page. */
function scrollerOf(element: Element): Element {
  for (let box = element.parentElement; box; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if (/auto|scroll/.test(overflowY)) return box;
  }
  return document.documentElement;
}

/**
 * The last heading that's above what's being read. -1 before the first one.
 * The end of a page is on the screen all at once. There it's the one that
 * somebody went to, or else the last one.
 */
function findWhere(headings: readonly Heading[]): number {
  const tops = headings.map(
    ({ id }) =>
      document.getElementById(id)?.getBoundingClientRect().top ?? Infinity,
  );
  const above = tops.findLastIndex((top) => top < READ_FROM);
  const [first] = headings;
  const start = first && document.getElementById(first.id);
  if (!start) return above;
  const { scrollTop, scrollHeight, clientHeight } = scrollerOf(start);
  if (scrollHeight - clientHeight - scrollTop > 2) return above;
  const chosen = headings.findIndex(({ id }) => linkTo(id) === location.hash);
  if (chosen > above) return chosen;
  return scrollTop > 0 && chosen !== above ? headings.length - 1 : above;
}

function useWhere(headings: readonly Heading[]): number {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      setAt(findWhere(headings));
    };
    const soon = () => {
      frame ||= requestAnimationFrame(look);
    };
    soon();
    // The page scrolls inside the frame, and that only shows on the way down.
    document.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    window.addEventListener("hashchange", soon);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", soon);
      window.removeEventListener("hashchange", soon);
    };
  }, [headings]);
  return at;
}

const Links = ({
  headings,
  at,
  onOpen,
}: {
  headings: readonly Heading[];
  at: number;
  onOpen?: () => void;
}) => (
  <ul className={styles.links}>
    {headings.map(({ id, title }, index) => (
      <li key={id}>
        <a
          href={linkTo(id)}
          aria-current={index === at ? "location" : undefined}
          onClick={onOpen}
          dir="auto"
        >
          {title}
        </a>
      </li>
    ))}
  </ul>
);

/** Next to the text, where there's room for it. */
export const Contents = ({
  headings,
  reader,
}: {
  headings: readonly Heading[];
  reader?: boolean;
}) => {
  const at = useWhere(headings);
  if (reader) {
    return (
      <nav aria-label="On this page" className={styles.readerContents}>
        <h2>On this page</h2>
        <Links headings={headings} at={Math.max(at, 0)} />
      </nav>
    );
  }
  return (
    <nav aria-label="Contents" className={styles.contents}>
      <TitledCard title="Contents" flush>
        <Links headings={headings} at={at} />
      </TitledCard>
    </nav>
  );
};

/** One line under the header everywhere else. It says where the reader is, and opens the same. */
export function Where({
  headings,
  reader,
}: {
  headings: readonly Heading[];
  reader?: boolean;
}) {
  const at = useWhere(headings);
  const [isOpen, setIsOpen] = useState(false);
  const box = useRef<HTMLDetailsElement>(null);
  const close = () => setIsOpen(false);
  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = ({ target }: Event) => {
      if (!box.current?.contains(target as Node)) setIsOpen(false);
    };
    const closeByKey = ({ key }: KeyboardEvent) => {
      if (key === "Escape") setIsOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeByKey);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeByKey);
    };
  }, [isOpen]);
  return (
    <nav
      aria-label={reader ? "On this page" : "Contents"}
      className={
        reader ? `${styles.where} ${styles.readerWhere}` : styles.where
      }
    >
      <details
        ref={box}
        open={isOpen}
        onToggle={(event) => setIsOpen(event.currentTarget.open)}
      >
        <summary>
          <Icon name="menu" size={16} />
          <strong dir="auto">
            {headings[at]?.title ?? (reader ? "On this page" : "Contents")}
          </strong>
          <span className={styles.many}>
            {at < 0
              ? `${headings.length} sections`
              : `${at + 1} of ${headings.length}`}
          </span>
          <Icon name="chevron-down" size={14} />
        </summary>
        <Links headings={headings} at={at} onOpen={close} />
      </details>
    </nav>
  );
}
