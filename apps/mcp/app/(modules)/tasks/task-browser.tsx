"use client";

import type { TaskListResult } from "@agent-tools/linear/tasks";
import { useSearchParams } from "next/navigation";
import {
  type ComponentProps,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useState,
} from "react";
import { defaultAddress, MAX_TASK_SEARCH, preferenceKey } from "./task-filters";
import { shortcutsOf, TaskList, tasksAddress } from "./task-list";
import type { Filter } from "./task-tree";

export type Lookup = (find: string) => Promise<TaskListResult | undefined>;

export function FinishedWhen({
  filter,
  children,
}: {
  filter: Filter;
  children: ReactNode;
}) {
  const params = useSearchParams();
  const shown = params ? params.get("show") : filter;
  return (shown === "done" || shown === "all") &&
    !params?.has("find") &&
    !params?.has("tag") &&
    !params?.has("notTag") &&
    !params?.has("title") &&
    !params?.has("notTitle") &&
    !params?.has("notStatus")
    ? children
    : null;
}

/** Local previews use the loaded issues. Only a committed free-text search needs Linear. */
export function TaskBrowser({
  lookup,
  ...initial
}: Omit<
  ComponentProps<typeof TaskList>,
  "onPreview" | "onToggle" | "expanded" | "committed"
> & { lookup?: Lookup }) {
  const params = useSearchParams();
  const committed =
    params?.toString() ??
    tasksAddress(
      initial.filter,
      initial.find,
      false,
      initial.after,
      initial.extra,
    ).split("?")[1] ??
    "";
  const [preview, setPreview] = useState<string>();
  const [expanded, setExpanded] = useState<Map<string, boolean>>(new Map());
  const current = useDeferredValue(preview ?? committed);
  const query = new URLSearchParams(current);
  const show = query.get("show");
  const filter =
    show === "all" || show === "ideas" || show === "done" ? show : "open";
  const find = (query.get("find") ?? "").trim().slice(0, MAX_TASK_SEARCH);
  const term = (new URLSearchParams(committed).get("find") ?? "")
    .trim()
    .slice(0, MAX_TASK_SEARCH);
  const [remote, setRemote] = useState<{
    term: string;
    list?: TaskListResult;
  }>();
  useEffect(() => {
    try {
      const address = defaultAddress(
        window.location,
        localStorage.getItem(preferenceKey),
      );
      if (address) window.history.replaceState(null, "", address);
    } catch {
      // Browser storage is optional.
    }
  }, []);
  useEffect(() => {
    if (!term || term === initial.find || !lookup) return;
    let relevant = true;
    lookup(term).then(
      (list) => {
        if (relevant) setRemote({ term, list });
      },
      () => {
        if (relevant) setRemote({ term });
      },
    );
    return () => {
      relevant = false;
    };
  }, [term, initial.find, lookup]);
  const result =
    find === initial.find
      ? initial.list
      : remote?.term === find
        ? remote.list
        : undefined;
  const list =
    result ??
    (initial.list && {
      ...initial.list,
      searchIds: undefined,
      exactIssueId: undefined,
      numberLookupUnavailable: undefined,
      next: { ...initial.list.next, search: undefined },
    });
  const { after, cursorInvalid } = shortcutsOf(
    Object.fromEntries(
      [...query.keys()].map((key) => [
        key,
        query.getAll(key).length === 1
          ? (query.get(key) ?? "")
          : query.getAll(key),
      ]),
    ),
  );
  for (const key of [
    "show",
    "find",
    "view",
    "openAfter",
    "closedAfter",
    "searchAfter",
  ])
    query.delete(key);
  if (show === "open") query.set("show", "open");
  return (
    <TaskList
      {...initial}
      {...{ list, filter, find, after, committed, expanded }}
      extra={query.toString()}
      onPreview={setPreview}
      onToggle={(id, open) =>
        setExpanded((before) =>
          before.get(id) === open ? before : new Map(before).set(id, open),
        )
      }
      localOnly={!!find && !result}
      searchShortened={initial.searchShortened && find === initial.find}
      cursorInvalid={params ? cursorInvalid : initial.cursorInvalid}
    />
  );
}
