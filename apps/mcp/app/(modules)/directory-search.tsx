"use client";

import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useState } from "react";
import {
  directoryFilters,
  directoryMatcher,
  directoryQuery,
  type Fields,
} from "./directory-filters";
import { GuidedSearch } from "./guided-search";

function address(query: string) {
  return `${window.location.pathname}?${query}${window.location.hash}`;
}

/** Directory rows are already available to the owner, so even draft queries
 * stay local. Only finished chips become entries in browser history. */
export function useDirectorySearch(
  noun: string,
  fields: Fields,
  initialQuery = "",
) {
  const query = useSearchParams()?.toString() ?? initialQuery;
  const facets = { ...fields, find: { label: "Search", single: true } };
  const preferenceKey = `agent-tools.${noun}.filters.v1`;
  const [preview, setPreview] = useState<string>();
  const current = useDeferredValue(preview ?? query);
  const chips = directoryFilters(facets, current);
  const [initial] = useState(facets);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        (event.target instanceof HTMLElement &&
          event.target.closest(
            "input, textarea, select, [contenteditable], [role=dialog]",
          ))
      )
        return;
      const input = document
        .getElementById(`${noun}-search`)
        ?.querySelector("input");
      if (!input) return;
      event.preventDefault();
      input.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [noun]);

  useEffect(() => {
    if (window.location.search || window.location.hash) return;
    try {
      const saved = localStorage.getItem(preferenceKey);
      if (saved)
        window.history.replaceState(
          null,
          "",
          address(directoryQuery(initial, directoryFilters(initial, saved))),
        );
    } catch {
      // Browser storage is optional.
    }
  }, [preferenceKey, initial]);

  return {
    noun,
    facets,
    query,
    preferenceKey,
    setPreview,
    chips,
    active: chips.length > 0,
    ...directoryMatcher(facets, chips),
  };
}

export function DirectorySearch({
  search,
  placeholder,
  fold = false,
}: {
  search: ReturnType<typeof useDirectorySearch>;
  placeholder: string;
  fold?: boolean;
}) {
  const { noun, facets, query, preferenceKey, setPreview } = search;
  return (
    <GuidedSearch<string>
      noun={noun}
      facets={facets}
      query={query}
      preferenceKey={preferenceKey}
      placeholder={placeholder}
      fold={fold}
      count={0}
      hideCount
      chips={directoryFilters(facets, query)}
      onPreview={setPreview}
      filterQuery={(chips, previous) => directoryQuery(facets, chips, previous)}
      commit={(target) => window.history.pushState(null, "", address(target))}
    />
  );
}
