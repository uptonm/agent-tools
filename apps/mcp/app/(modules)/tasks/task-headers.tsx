"use client";

import { type ReactNode, useEffect, useRef } from "react";

const stickyHeaders = "summary[data-project-header], summary[data-epic-header]";

function moveFocus(list: HTMLElement, event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    (event.key !== "ArrowDown" && event.key !== "ArrowUp")
  )
    return;

  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  // An epic's disclosure and title link represent the same row. Leave the
  // Linear link, approval actions and any other controls to the browser.
  const title = "[data-task-title] > a";
  if (!target.matches(`summary, ${title}`)) return;
  const current = target.matches("summary")
    ? (target.querySelector<HTMLElement>(title) ?? target)
    : target;
  const rows = [
    ...list.querySelectorAll<HTMLElement>(
      `summary[data-project-header], ${title}`,
    ),
  ].filter(
    (row) =>
      !row.closest("details:not([open]) > :not(summary)") &&
      row.getClientRects().length > 0,
  );
  const index = rows.indexOf(current);
  if (index === -1) return;
  event.preventDefault();
  const next = rows[index + (event.key === "ArrowDown" ? 1 : -1)];
  next?.focus({ preventScroll: true });
  next?.scrollIntoView({ block: "nearest" });
}

function setHeaderHeight(header: Element, height: number) {
  const property = header.hasAttribute("data-project-header")
    ? "--tasks-project-header"
    : "--tasks-epic-header";
  if (height > 0)
    header.parentElement?.style.setProperty(property, `${height}px`);
}

function revealLinkedTask(list: HTMLElement) {
  const { hash } = window.location;
  if (!hash.startsWith("#task-")) return;

  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return;
  }
  const task = document.getElementById(id);
  if (!task || !list.contains(task)) return;

  const headers: Element[] = [];
  for (
    let section = task.closest<HTMLDetailsElement>("details");
    section && list.contains(section);
    section = section.parentElement?.closest("details") ?? null
  ) {
    section.open = true;
    const header = section.firstElementChild;
    if (header?.matches(stickyHeaders)) headers.push(header);
  }
  // The fragment can scroll before ResizeObserver has measured the opened headings.
  for (const header of headers)
    setHeaderHeight(header, header.getBoundingClientRect().height);
  task.scrollIntoView({ block: "start" });
}

/** Reveal linked rows and keep the sticky headers spaced when either title wraps. */
export function TaskHeaders({ children }: { children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = list.current;
    if (!container) return;
    const headers = container.querySelectorAll(stickyHeaders);
    const observer = new ResizeObserver((entries) => {
      for (const { target, borderBoxSize } of entries) {
        const height =
          borderBoxSize[0]?.blockSize ?? target.getBoundingClientRect().height;
        setHeaderHeight(target, height);
      }
    });
    for (const header of headers)
      observer.observe(header, { box: "border-box" });
    const syncExpanded = (header: Element) => {
      const details = header.parentElement;
      if (details instanceof HTMLDetailsElement)
        header.setAttribute("aria-expanded", String(details.open));
    };
    const onToggle = (event: Event) => {
      if (!(event.target instanceof HTMLDetailsElement)) return;
      const header = event.target.firstElementChild;
      if (header?.matches(stickyHeaders)) syncExpanded(header);
    };
    for (const header of headers) syncExpanded(header);
    container.addEventListener("toggle", onToggle, true);
    const reveal = () => revealLinkedTask(container);
    const move = (event: KeyboardEvent) => moveFocus(container, event);
    container.addEventListener("keydown", move);
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => {
      window.removeEventListener("hashchange", reveal);
      container.removeEventListener("keydown", move);
      container.removeEventListener("toggle", onToggle, true);
      observer.disconnect();
    };
  });
  return <div ref={list}>{children}</div>;
}
