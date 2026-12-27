"use client";
import { GuidedSearch } from "../guided-search";
import {
  conditionsOf,
  type Field,
  fields,
  filterQuery,
  MAX_TASK_SEARCH,
  preferenceKey,
} from "./task-filters";
import { filters } from "./task-tree";
export function TaskSearch({
  query,
  onPreview,
  tags,
  count,
  partial,
}: {
  query: string;
  onPreview: (query?: string) => void;
  tags: string[];
  count: number;
  partial: boolean;
}) {
  return (
    <GuidedSearch<Field>
      noun="task"
      query={query}
      onPreview={onPreview}
      count={count}
      partial={partial}
      fold
      maxLength={MAX_TASK_SEARCH}
      placeholder="Find a task or add a filter"
      chips={conditionsOf(new URLSearchParams(query))}
      facets={{
        title: { label: fields.title },
        tag: { label: fields.tag, suggestions: tags },
        status: { label: fields.status, choices: filters, single: true },
        find: { label: fields.find, single: true },
      }}
      filterQuery={filterQuery}
      preferenceKey={preferenceKey}
      commit={(target) =>
        window.history.pushState(null, "", `/tasks?${target}`)
      }
    />
  );
}
