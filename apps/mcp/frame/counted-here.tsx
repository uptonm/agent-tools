"use client";

import { createContext, type ReactNode, useContext, useEffect } from "react";

type Say = (path: string, count: number | undefined) => void;

const Counted = createContext<Say>(() => {});

/** The frame puts this around the page, and hears what the page counted. */
export const SaysCount = Counted.Provider satisfies (props: {
  value: Say;
  children: ReactNode;
}) => ReactNode;

/**
 * A page that just counted what the navigation shows on its module says so
 * with this. The frame isn't drawn again when somebody goes from one page to
 * the next, so it would keep the number that it came with.
 */
export function CountedHere({
  path,
  count,
}: {
  /** The module's own path, such as `/tasks`. */
  path: string;
  /** Undefined when there's no number. */
  count: number | undefined;
}) {
  const say = useContext(Counted);
  useEffect(() => say(path, count), [say, path, count]);
  return null;
}
