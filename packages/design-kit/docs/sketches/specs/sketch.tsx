import {
  AppShell,
  BottomSheet,
  BottomTabBar,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Icon,
  InlineAlert,
  PageHeader,
  SearchField,
  SegmentedControl,
  Select,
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

function Chip({ repo = false }: { repo?: boolean }) {
  return (
    <span className={repo ? "chip repo-chip" : "chip"}>
      <Icon name={repo ? "folder" : "file"} size={12} />
      {repo ? "Repo" : "Spec"}
    </span>
  );
}

function Review({
  batches,
  pending,
  start,
}: {
  batches: Map<string, Spec[]>;
  pending: Spec[];
  start: (files: Spec[]) => void;
}) {
  return (
    <aside className="review" aria-label="Review">
      <div className="review-panel">
        <h2>
          {pending.length
            ? `${count(pending.length, "change")} to review`
            : "Review complete"}
        </h2>
        <p className="review-note">
          Read what changed and decide on each spec. Review opens the next
          change after each decision.
        </p>
        {[...batches].map(([repo, original]) => {
          const waiting = pending.filter((spec) => spec.repo === repo);
          const reviewed = original.length - waiting.length;
          return (
            <Card key={repo}>
              <div className="review-meta">
                <span
                  className="ring"
                  aria-hidden="true"
                  style={
                    {
                      "--reviewed": `${reviewed / original.length}turn`,
                    } as CSSProperties
                  }
                />
                <Chip repo />
              </div>
              <h3>{repo}</h3>
              <div className="review-bottom">
                <span>
                  {reviewed} of {original.length} reviewed
                </span>
                {waiting.length > 0 && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => start(waiting)}
                  >
                    Review {count(waiting.length, "change")}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </aside>
  );
}

function Rows({
  title,
  list,
  words,
  open,
}: {
  title: string;
  list: Spec[];
  words: string;
  open: (spec: Spec) => void;
}) {
  return (
    <Card
      flush
      title={
        <h2 className="group-title">
          {title} <span>{list.length}</span>
        </h2>
      }
    >
      <ul className="rows">
        {list.map((spec) => {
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
              <Chip />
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
                <p>{spec.repo}</p>
                {match && (
                  <p className="excerpt">{match.replace(/^#+\s*/, "")}</p>
                )}
              </div>
              <span className="state">{labelOf(spec)}</span>
              {joins(spec) && (
                <Button size="sm" onClick={() => open(spec)}>
                  Review
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const summaries: Record<string, string> = {
  "backups.md":
    "Nightly copies go from 7 to 30 days. The first copy of each month stays for a year.",
  "watering.md":
    "Adds an evening watering schedule and a dry-week exception for tomatoes.",
  "beds.md": "Records where tomatoes grow and why they stay there.",
  "pond.md":
    "Records that anything added to the pond must be safe for the fish.",
};

function Reader({
  spec,
  progress,
  settle,
}: {
  spec: Spec;
  progress: string;
  settle: (restore: boolean) => void;
}) {
  const [wrap, setWrap] = useState(true);
  const [read, setRead] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.closest(".scroll")?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  const pending = joins(spec);
  const deleted = spec.mark === "deleted";
  const changed = spec.mark === "changed";
  const difference = changed
    ? compare(spec.previous ?? "", spec.text)
    : undefined;
  const canAccept = read && !difference?.missing;
  const basename = spec.path.split("/").at(-1) ?? "";
  const headings = [...spec.text.matchAll(/^## (.+)$/gm)].map(
    (match) => match[1] ?? "",
  );
  const fullText = (
    <>
      {spec.text.includes("\n```") && (
        <div className="wrap-control">
          <Button size="sm" onClick={() => setWrap(!wrap)}>
            {wrap ? "Turn off code wrapping" : "Wrap code"}
          </Button>
        </div>
      )}
      <div className="reader-copy">
        <Markdown text={spec.text.replace(/^# .+\n+/, "")} />
      </div>
    </>
  );
  return (
    <div className="reader">
      <article className={wrap ? "reader-card" : "reader-card unwrapped"}>
        <div className="reader-meta">
          <Chip />
          <span>{spec.repo}</span>
          <TextLink
            href={`https://github.com/${spec.repo}/blob/main/${spec.path}`}
            external
          >
            {spec.path}
          </TextLink>
        </div>
        {pending && <p className="review-note">{progress}</p>}
        <h1 ref={heading} tabIndex={-1}>
          {spec.title}
        </h1>
        {pending && (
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
                  ? "Check that backups have enough space for the longer retention before accepting."
                  : "Accepting makes this new guidance available to agents."}
            </p>
          </InlineAlert>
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
              {spec.mark !== "new" && (
                <Button onClick={() => settle(true)}>
                  {deleted ? "Restore file" : "Restore previous version"}
                </Button>
              )}
              <Button
                variant={spec.mark === "new" ? "primary" : "secondary"}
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
  const [queue, setQueue] = useState<string[]>(() => {
    const direct = query.get("spec");
    return direct ? [direct] : [];
  });
  const [undo, setUndo] = useState<Spec>();
  const [repo, setRepo] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("specs");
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
  const nextKey = queue.find((key) => !decisions[key]);
  const selected = list.find((spec) => keyOf(spec) === nextKey);
  const inRepo = list.filter((spec) => !repo || repo === spec.repo);
  const changes = inRepo.filter(joins);
  const batches = Map.groupBy(
    specs.filter((spec) => joins(spec) && (!repo || repo === spec.repo)),
    (spec) => spec.repo,
  );
  const shown = inRepo.filter((spec) =>
    spec.text.toLowerCase().includes(words),
  );
  const waiting = shown.filter(joins);
  const current = shown.filter((spec) => !joins(spec));
  const showReview = !words && batches.size > 0;
  const start = (files: Spec[]) => setQueue(files.map(keyOf));
  function open(spec: Spec) {
    const next = waiting.indexOf(spec);
    start(
      next >= 0 ? [...waiting.slice(next), ...waiting.slice(0, next)] : [spec],
    );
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
                <Button variant="ghost" onClick={() => setQueue([])}>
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
              {count(queue.length, "change")} reviewed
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
              key={keyOf(selected)}
              spec={selected}
              progress={`Change ${queue.indexOf(keyOf(selected)) + 1} of ${queue.length}`}
              settle={(restore) => settle(selected, restore)}
            />
          ) : (
            <>
              <header className="intro">
                <div className="intro-copy">
                  <p>How your systems work, kept alongside their code.</p>
                  <p className="review-note">
                    Public specs live in GitHub. Private artifacts are stored
                    separately in R2.
                  </p>
                </div>
                <search className="filters" aria-label="Find a spec">
                  <SearchField
                    aria-label="Search specs"
                    placeholder={`Search ${count(inRepo.length, "spec")}`}
                    value={search}
                    onChange={setSearch}
                  />
                  <Select
                    aria-label="Repo"
                    options={[
                      { value: "", label: "All repos" },
                      ...repos.map((label) => ({ value: label, label })),
                    ]}
                    value={repo}
                    onChange={setRepo}
                  />
                </search>
              </header>
              {showReview && (
                <div className="view-switch">
                  <SegmentedControl
                    label="Show"
                    value={view}
                    onChange={setView}
                    options={[
                      { value: "specs", label: "Specs" },
                      { value: "review", label: `Review · ${changes.length}` },
                    ]}
                  />
                </div>
              )}
              <div
                className={`library ${showReview ? "has-review" : ""} ${view === "review" && showReview ? "show-review" : ""}`}
              >
                <div className="spec-list">
                  {scene === "repo-error" && (
                    <InlineAlert
                      tone="warning"
                      title="Some repos couldn’t be read"
                    >
                      example/garden couldn’t be reached. Showing the last copy.
                    </InlineAlert>
                  )}
                  {words && shown.length > 0 && (
                    <p className="results">
                      {shown.length} of {count(inRepo.length, "spec")}
                    </p>
                  )}
                  {waiting.length > 0 && (
                    <Rows
                      title={words ? "Changes found" : "Needs review"}
                      list={waiting}
                      words={words}
                      open={open}
                    />
                  )}
                  {current.length > 0 && (
                    <Rows
                      title={words ? "Specs found" : "Library"}
                      list={current}
                      words={words}
                      open={open}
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
                {showReview && (
                  <Review batches={batches} pending={changes} start={start} />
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
