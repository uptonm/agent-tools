import {
  AppShell,
  BottomSheet,
  BottomTabBar,
  Button,
  Card,
  Checkbox,
  DropdownMenu,
  EmptyState,
  Icon,
  InlineAlert,
  PageHeader,
  SearchField,
  Sidebar,
  SkeletonRows,
  TextLink,
} from "@agent-tools/design-kit";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { MORE, SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import { Changes } from "../../../../../apps/mcp/texts/changes";
import { compare } from "../../../../../apps/mcp/texts/compare";
import { Markdown } from "../../../../../apps/mcp/texts/markdown";
import { ageOf, keyOf, type Spec, specs } from "./specimens";

const query = new URLSearchParams(location.search);
const scene = query.get("scene");
const detailUrl = (spec: Spec) =>
  `?${new URLSearchParams({ spec: keyOf(spec) })}`;
const repos = [...new Set(specs.map((spec) => spec.repo))].sort();
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const joins = (spec: Spec) => spec.mark && !spec.gone;
const labelOf = (spec: Spec) =>
  spec.gone
    ? "Repo is gone"
    : spec.mark
      ? {
          changed: "Changed in the repo",
          new: "New in the repo",
          deleted: "Deleted in the repo",
        }[spec.mark]
      : ageOf(spec);

const marks = { new: "New", changed: "Changed", deleted: "Deleted" };

function Ring({ done, total }: { done: number; total: number }) {
  return (
    <span
      className="ring"
      aria-hidden="true"
      style={{ "--reviewed": `${done / total}turn` } as CSSProperties}
    />
  );
}

function Rows({
  title,
  list,
  words,
  open,
  review,
  progress,
  grouped = false,
}: {
  title: string;
  list: Spec[];
  words: string;
  open: (spec: Spec) => void;
  review: (spec: Spec) => void;
  progress?: { done: number; total: number };
  grouped?: boolean;
}) {
  const rows = (files: Spec[]) => (
    <ul className="rows">
      {files.map((spec) => {
        const match =
          words &&
          spec.text
            .split("\n")
            .find((line) => line.toLowerCase().includes(words));
        return (
          <li
            className={joins(spec) ? "spec-row pending" : "spec-row"}
            key={keyOf(spec)}
          >
            <div className="spec-name">
              <a
                href={detailUrl(spec)}
                onClick={(event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  open(spec);
                }}
              >
                {spec.title}
              </a>
            </div>
            {!grouped && <span className="row-repo">{spec.repo}</span>}
            {spec.mark && !spec.gone ? (
              <span className={`chip mark-${spec.mark}`}>
                {marks[spec.mark]}
              </span>
            ) : (
              <span className="state">{labelOf(spec)}</span>
            )}
            {joins(spec) && (
              <Button size="sm" onClick={() => review(spec)}>
                Review
              </Button>
            )}
            {match && <p className="excerpt">{match.replace(/^#+\s*/, "")}</p>}
          </li>
        );
      })}
    </ul>
  );
  const byRepo = grouped
    ? [...Map.groupBy(list, (spec) => spec.repo)].sort(([a], [b]) =>
        a.localeCompare(b),
      )
    : [];
  return (
    <Card
      flush
      title={
        <div className="group-head">
          <h2 className="group-title">
            {title} <span>{list.length}</span>
          </h2>
          {progress && (
            <span className="group-progress">
              <Ring {...progress} />
              {progress.done} of {progress.total} reviewed
            </span>
          )}
        </div>
      }
    >
      {grouped
        ? byRepo.map(([repo, files]) => (
            <section key={repo} className="repo-group">
              <h3 className="repo-heading">
                <Icon name="folder" size={13} />
                {repo}
                <span>{files.length}</span>
              </h3>
              {rows(files)}
            </section>
          ))
        : rows(list)}
    </Card>
  );
}

const summaries: Record<string, string> = {
  "backups.md":
    "Nightly copies go from 7 to 30 days. The first copy each month stays for a year.",
  "watering.md":
    "Adds an evening watering schedule and a dry-week exception for tomatoes.",
  "beds.md": "Records where tomatoes grow and why they stay there.",
  "pond.md":
    "Records that anything added to the pond must be safe for the fish.",
};

function Reader({
  spec,
  progress,
  reviewing,
  settle,
  skip,
}: {
  spec: Spec;
  progress: { done: number; total: number };
  reviewing: boolean;
  settle: (restore: boolean) => void;
  skip: () => void;
}) {
  const [wrap, setWrap] = useState(true);
  const [read, setRead] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.closest(".scroll")?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  const pending = reviewing && joins(spec);
  const deleted = spec.mark === "deleted";
  const changed = reviewing && spec.mark === "changed";
  const text = !reviewing && spec.previous ? spec.previous : spec.text;
  const difference = changed
    ? compare(spec.previous ?? "", spec.text)
    : undefined;
  const canAccept = read && !difference?.missing;
  const basename = spec.path.split("/").at(-1) ?? "";
  const headings = [...text.matchAll(/^## (.+)$/gm)].map(
    (match) => match[1] ?? "",
  );
  const fullText = (
    <>
      {text.includes("\n```") && (
        <div className="wrap-control">
          <Button size="sm" onClick={() => setWrap(!wrap)}>
            {wrap ? "Turn off code wrapping" : "Wrap code"}
          </Button>
        </div>
      )}
      <div className="reader-copy">
        <Markdown text={text.replace(/^# .+\n+/, "")} />
      </div>
    </>
  );
  return (
    <div className="reader">
      <article className={wrap ? "reader-card" : "reader-card unwrapped"}>
        <div className="reader-meta">
          <Icon name="file" size={14} />
          <span>{spec.repo}</span>
          <TextLink
            href={`https://github.com/${spec.repo}/blob/main/${spec.path}`}
            external
          >
            {spec.path}
          </TextLink>
        </div>
        <div className="reader-heading">
          <h1 ref={heading} tabIndex={-1}>
            {spec.title}
          </h1>
          {pending && (
            <p className="group-progress">
              <Ring {...progress} />
              Change {progress.done + 1} of {progress.total}
            </p>
          )}
        </div>
        {!reviewing && joins(spec) && (
          <p className="review-note">
            {spec.mark === "new"
              ? "New spec awaiting review."
              : "Showing the last accepted copy."}
          </p>
        )}
        {pending && (
          <div className="review-summary">
            <InlineAlert
              tone={deleted || changed ? "warning" : "info"}
              title={labelOf(spec)}
            >
              <p>
                {deleted
                  ? "GitHub removed this file. Accepting the deletion removes the copy agents can read."
                  : summaries[basename]}
              </p>
              <p>
                {deleted
                  ? "Restore the file from the last accepted copy, or recover it later from Git history."
                  : changed
                    ? "Check backup capacity first."
                    : "Accepting makes this new guidance available to agents."}
              </p>
            </InlineAlert>
          </div>
        )}
        {spec.gone && (
          <InlineAlert tone="warning" title="Repo is gone">
            This is the last accepted copy.
          </InlineAlert>
        )}
        {!changed && headings.length >= 3 && (
          <details className="contents">
            <summary>Contents</summary>
            <ul>
              {headings.map((heading, index) => (
                <li key={heading}>
                  <a
                    href={`#section-${index}`}
                    onClick={(event) => {
                      const target = [
                        ...document.querySelectorAll(".reader-copy h2"),
                      ].find((element) => element.textContent === heading);
                      if (!target) return;
                      event.preventDefault();
                      target.scrollIntoView();
                    }}
                  >
                    {heading}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}
        {difference && (
          <section className="change-preview" aria-label="Diff">
            <h2>What changed</h2>
            <div className="reader-copy">
              <Changes difference={difference} />
            </div>
          </section>
        )}
        {difference ? (
          <details className="contents">
            <summary>Read the full spec</summary>
            {fullText}
          </details>
        ) : (
          fullText
        )}
        {pending && (
          <div className="decision">
            <Checkbox
              checked={read}
              onChange={setRead}
              label={
                deleted
                  ? "I read the last accepted copy"
                  : changed
                    ? "I read the diff"
                    : "I read the new spec"
              }
            />
            <div className="decision-actions">
              {spec.mark === "new" ? (
                <Button size="sm" variant="ghost" onClick={skip}>
                  Leave pending
                </Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => settle(true)}>
                  {deleted ? "Restore file" : "Restore previous version"}
                </Button>
              )}
              <Button
                size="sm"
                variant={canAccept ? "primary" : "secondary"}
                disabled={!canAccept}
                onClick={() => settle(false)}
              >
                {deleted
                  ? "Accept deletion"
                  : spec.mark === "new"
                    ? "Accept spec"
                    : "Accept changes"}
              </Button>
            </div>
          </div>
        )}
      </article>
    </div>
  );
}

export function Sketch() {
  const [decisions, setDecisions] = useState<
    Record<string, "accepted" | "restored">
  >({});
  const [reading, setReading] = useState<string | null>(query.get("spec"));
  const [queue, setQueue] = useState<string[]>(() => {
    const direct = query.get("review");
    return direct ? [direct] : [];
  });
  useEffect(() => {
    function onBack() {
      const address = new URLSearchParams(location.search);
      const review = address.get("review");
      setReading(address.get("spec"));
      setQueue(review ? [review] : []);
    }
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [undo, setUndo] = useState<Spec>();
  const [repo, setRepo] = useState("");
  const [search, setSearch] = useState("");
  const [more, setMore] = useState(false);
  const [checked, setChecked] = useState(false);
  const words = search.trim().toLowerCase();
  const list = specs.flatMap((spec): Spec[] => {
    const decision = decisions[keyOf(spec)];
    if (!decision) return [spec];
    if (spec.mark === "deleted" && decision === "accepted") return [];
    return [
      {
        ...spec,
        mark: undefined,
        text:
          decision === "restored" ? (spec.previous ?? spec.text) : spec.text,
      },
    ];
  });
  const nextKey = queue.find(
    (key) => !decisions[key] && !skipped.includes(key),
  );
  const selected = list.find((spec) => keyOf(spec) === (reading ?? nextKey));
  const inRepo = list.filter((spec) => !repo || repo === spec.repo);
  const shown = inRepo.filter((spec) =>
    spec.text.toLowerCase().includes(words),
  );
  const waiting = shown.filter(joins);
  const current = shown.filter((spec) => !joins(spec));
  const total = specs.filter(
    (spec) => joins(spec) && (!repo || repo === spec.repo),
  ).length;
  const remaining = inRepo.filter(joins).length;
  useEffect(() => {
    const review = new URLSearchParams(location.search).has("review");
    if (!reading && (nextKey || review))
      history.replaceState(
        null,
        "",
        nextKey ? `?${new URLSearchParams({ review: nextKey })}` : "/",
      );
  }, [nextKey, reading]);
  function open(spec: Spec) {
    history.pushState(null, "", detailUrl(spec));
    setQueue([]);
    setReading(keyOf(spec));
  }
  function review(spec: Spec) {
    const next = waiting.indexOf(spec);
    setSkipped([]);
    history.pushState(
      null,
      "",
      `?${new URLSearchParams({ review: keyOf(spec) })}`,
    );
    setReading(null);
    setQueue([...waiting.slice(next), ...waiting.slice(0, next)].map(keyOf));
  }
  function closeDetail() {
    history.replaceState(null, "", "/");
    setReading(null);
    setQueue([]);
  }
  function settle(spec: Spec, restore: boolean) {
    setDecisions((before) => ({
      ...before,
      [keyOf(spec)]: restore ? "restored" : "accepted",
    }));
    if (spec.mark === "deleted" && !restore) setUndo(spec);
  }
  function undoDeletion(spec: Spec) {
    setDecisions((before) => {
      const next = { ...before };
      delete next[keyOf(spec)];
      return next;
    });
    setUndo(undefined);
  }
  const actions = scene !== "loading" && (
    <Button icon="refresh" size="sm" onClick={() => setChecked(true)}>
      Check GitHub
    </Button>
  );

  return (
    <div className="sketch">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            active="/specs"
            account={
              <div className="ls-ws account">
                <svg
                  viewBox="0 0 16 16"
                  width="20"
                  height="20"
                  aria-hidden="true"
                >
                  <rect
                    width="16"
                    height="16"
                    rx="4"
                    fill="var(--text-strong)"
                  />
                  <path
                    fill="var(--bg-sidebar)"
                    d="M4 3h2v5H4zM10 3h2v4h-2zM6 10h4v1a2 2 0 0 1-4 0z"
                  />
                </svg>
                Agent Tools
              </div>
            }
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: modules.map(({ path, icon, label }) => ({
                id: path,
                icon,
                label,
              })),
            }))}
          />
        }
        header={
          <PageHeader
            title="Specs"
            breadcrumb={
              selected && (
                <Button variant="ghost" onClick={closeDetail}>
                  ← Specs
                </Button>
              )
            }
            actions={actions}
          />
        }
      >
        <div className="workspace">
          {checked && (
            <div className="checked" role="status">
              Checked GitHub just now
            </div>
          )}
          {undo && (
            <div className="undo-bar">
              <InlineAlert
                tone="info"
                title={`Deletion accepted for ${undo.title}`}
                actions={
                  <Button size="sm" onClick={() => undoDeletion(undo)}>
                    Undo acceptance
                  </Button>
                }
              >
                Undo returns the last copy to review. Git history keeps the file
                for recovery.
              </InlineAlert>
            </div>
          )}
          {!selected && queue.length > 0 && !nextKey && (
            <div className="checked" role="status">
              {count(queue.filter((key) => decisions[key]).length, "change")}{" "}
              resolved
              {skipped.length > 0 && ` · ${skipped.length} left pending`}
            </div>
          )}
          {scene === "loading" ? (
            <div
              className="alone"
              role="status"
              aria-label="Loading specs"
              aria-busy="true"
            >
              <SkeletonRows rows={7} />
            </div>
          ) : scene === "empty" || scene === "no-files" ? (
            <div className="alone">
              <EmptyState
                icon="file"
                title="No specs yet"
                actions={
                  <Button size="touch">
                    {scene === "empty"
                      ? "Connect GitHub"
                      : "Choose repos on GitHub"}
                  </Button>
                }
              >
                {scene === "empty"
                  ? "Connect GitHub to find the Markdown files in docs/specs of your repos."
                  : "Add a Markdown file to docs/specs in a connected repo and it will show up here."}
              </EmptyState>
            </div>
          ) : selected ? (
            <Reader
              key={`${reading ? "spec" : "review"}:${keyOf(selected)}`}
              spec={selected}
              reviewing={!reading}
              progress={{
                done: queue.indexOf(keyOf(selected)),
                total: queue.length,
              }}
              settle={(restore) => settle(selected, restore)}
              skip={() => setSkipped((before) => [...before, keyOf(selected)])}
            />
          ) : (
            <>
              <header className="intro">
                <p>Public specs in GitHub · Private artifacts in R2</p>
                <search className="filters" aria-label="Find a spec">
                  <SearchField
                    aria-label="Search specs"
                    placeholder="Search specs"
                    value={search}
                    onChange={setSearch}
                  />
                  <DropdownMenu
                    align="end"
                    trigger={
                      <Button size="sm" iconEnd="chevron-down">
                        {repo || "All repos"}
                      </Button>
                    }
                    items={["", ...repos].map((value) => ({
                      label: value || "All repos",
                      checked: value === repo,
                      onSelect: () => setRepo(value),
                    }))}
                  />
                </search>
              </header>
              <div className="spec-list">
                {scene === "repo-error" && (
                  <p className="stale-note" role="status">
                    <Icon name="info" size={14} />
                    example/garden couldn’t be read. Showing the last copy.
                  </p>
                )}
                {words && shown.length > 0 && (
                  <p className="results">
                    {shown.length} of {count(inRepo.length, "spec")}
                  </p>
                )}
                {waiting.length > 0 && (
                  <Rows
                    title={words ? "Changes found" : "Needs review"}
                    progress={
                      words ? undefined : { done: total - remaining, total }
                    }
                    list={waiting}
                    words={words}
                    open={open}
                    review={review}
                  />
                )}
                {current.length > 0 && (
                  <Rows
                    title={words ? "Specs found" : "Library"}
                    grouped={!words}
                    list={current}
                    words={words}
                    open={open}
                    review={review}
                  />
                )}
                {shown.length === 0 && (
                  <EmptyState
                    icon="search"
                    title={
                      words ? "No matching specs" : "No specs in this repo"
                    }
                    actions={
                      words && (
                        <Button onClick={() => setSearch("")}>
                          Clear search
                        </Button>
                      )
                    }
                  >
                    {words
                      ? "Search for another word or choose a different repo."
                      : "Choose another repo to keep browsing."}
                  </EmptyState>
                )}
              </div>
            </>
          )}
        </div>
      </AppShell>
      <div className="phone-nav">
        <BottomTabBar
          active="more"
          onChange={(id) => id === "more" && setMore(true)}
          items={[
            ...TABS.map(({ path, label, icon }) => ({ id: path, label, icon })),
            { id: "more", label: "More", icon: "menu" },
          ]}
        />
      </div>
      <BottomSheet
        open={more}
        onClose={() => setMore(false)}
        title="More"
        items={MORE.map(({ path, label, icon }) => ({
          label,
          icon,
          checked: path === "/specs",
          onSelect: () => setMore(false),
        }))}
      />
    </div>
  );
}
