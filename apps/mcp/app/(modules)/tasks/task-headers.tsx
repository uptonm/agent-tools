"use client";

import { type ReactNode, useEffect, useRef } from "react";

/** Keep the sticky headers spaced correctly when either title wraps. */
export function TaskHeaders({ children }: { children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const headers = list.current?.querySelectorAll(
      "summary[data-project-header], summary[data-epic-header]",
    );
    if (!headers?.length) return;
    const observer = new ResizeObserver((entries) => {
      for (const { target, borderBoxSize } of entries) {
        const height =
          borderBoxSize[0]?.blockSize ?? target.getBoundingClientRect().height;
        const property = target.hasAttribute("data-project-header")
          ? "--tasks-project-header"
          : "--tasks-epic-header";
        if (height > 0)
          target.parentElement?.style.setProperty(property, `${height}px`);
      }
    });
    for (const header of headers)
      observer.observe(header, { box: "border-box" });
    return () => observer.disconnect();
  });
  return <div ref={list}>{children}</div>;
}
