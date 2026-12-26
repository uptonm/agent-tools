"use client";

import { type ReactNode, useEffect, useRef } from "react";

const stickyHeaders = "summary[data-project-header], summary[data-epic-header]";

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
    const reveal = () => revealLinkedTask(container);
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => {
      window.removeEventListener("hashchange", reveal);
      observer.disconnect();
    };
  });
  return <div ref={list}>{children}</div>;
}
