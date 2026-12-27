"use client";

import { SearchField, Select, Tabs } from "@agent-tools/design-kit";
import Form from "next/form";
import { useRouter } from "next/navigation";
import styles from "./page.module.css";

export type Freshness = "checked" | "overdue";

export interface Filters {
  readonly words: string;
  readonly repoId: number | undefined;
  readonly freshness: Freshness | undefined;
}

export function SearchSpecs({
  filters: { words, repoId, freshness },
}: {
  filters: Filters;
}) {
  return (
    <search className={styles.search}>
      <Form action="/specs">
        {repoId !== undefined && (
          <input type="hidden" name="repo" value={repoId} />
        )}
        {freshness && (
          <input type="hidden" name="freshness" value={freshness} />
        )}
        <SearchField
          key={words}
          name="q"
          aria-label="Search spec contents"
          placeholder="Search spec contents"
          defaultValue={words}
          autoComplete="off"
        />
      </Form>
    </search>
  );
}

export function IndexFilters({
  filters: { words, repoId, freshness },
  tabs,
  repos,
}: {
  filters: Filters;
  tabs: { id: string; label: string; count: number }[];
  repos: readonly { id: string; name: string }[];
}) {
  const router = useRouter();

  function open(repo: string, status: string) {
    const query = new URLSearchParams({
      ...(words && { q: words }),
      ...(repo && { repo }),
      ...(status !== "all" && { freshness: status }),
    });
    router.push(`/specs${query.size ? `?${query}` : ""}`, { scroll: false });
  }

  const chosen = repoId === undefined ? "" : String(repoId);
  const status = freshness ?? "all";
  return (
    <div className={styles.filters}>
      {repos.length > 1 && (
        <div className={styles.repoFilter}>
          <Select
            aria-label="Repository"
            options={[
              { value: "", label: "All repos" },
              ...repos.map(({ id, name }) => ({ value: id, label: name })),
            ]}
            value={chosen}
            onChange={(repo) => open(repo, status)}
          />
        </div>
      )}
      <Tabs
        label="Filter by source check"
        value={status}
        onChange={(id) => open(chosen, id)}
        items={tabs}
      />
    </div>
  );
}
