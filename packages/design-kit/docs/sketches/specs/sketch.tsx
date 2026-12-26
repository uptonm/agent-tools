import {
  AppShell,
  BottomSheet,
  BottomTabBar,
  Button,
  Card,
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
import { type CSSProperties, useState } from "react";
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
  list,
  accept,
}: {
  list: Spec[];
  accept: (specs: Spec[]) => void;
}) {
  const groups = [...Map.groupBy(list, (spec) => spec.repo)];
  return (
    <aside className="review" aria-label="Review">
      <div className="review-panel">
        <h2>{count(list.filter(joins).length, "change")} to review</h2>
        <p className="review-note">
          Read what changed. Agents use the version you accept.
        </p>
        {groups
          .filter(([, files]) => files.some(joins))
          .map(([repo, files]) => {
            const waiting = files.filter(joins);
            const current = files.length - waiting.length;
            return (
              <Card key={repo}>
                <div className="review-meta">
                  <span
                    className="ring"
                    aria-hidden="true"
                    style={
                      {
                        "--reviewed": `${current / files.length}turn`,
                      } as CSSProperties
                    }
                  />
                  <Chip repo />
                </div>
                <h3>{repo}</h3>
                <div className="review-bottom">
                  <span>
                    {current} of {files.length} accepted
                  </span>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => accept(waiting)}
                  >
                    {waiting.length === 1
                      ? "Accept it"
                      : `Accept all ${waiting.length}`}
                  </Button>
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
}: {
  title: string;
  list: Spec[];
  words: string;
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
                <a href={detailUrl(spec)}>{spec.title}</a>
                <p>{spec.repo}</p>
                {match && (
                  <p className="excerpt">{match.replace(/^#+\s*/, "")}</p>
                )}
              </div>
              <span className="state">{labelOf(spec)}</span>
              {joins(spec) && (
                <Button size="sm" href={detailUrl(spec)}>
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

function Reader({
  spec,
  settle,
}: {
  spec: Spec;
  settle: (restore: boolean) => void;
}) {
  const [wrap, setWrap] = useState(true);
  const pending = joins(spec);
  const text = spec.mark === "changed" ? (spec.previous ?? "") : spec.text;
  const headings = [...spec.text.matchAll(/^## (.+)$/gm)].map(
    (match) => match[1] ?? "",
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
        <h1>{spec.title}</h1>
        {pending && (
          <InlineAlert tone="info" title={labelOf(spec)}>
            {spec.author} · {ageOf(spec)}. Agents use the version you accept.
          </InlineAlert>
        )}
        {spec.gone && (
          <InlineAlert tone="warning" title="Repo is gone">
            This is the last accepted copy.
          </InlineAlert>
        )}
        {headings.length >= 3 && (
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
        <div className="reader-copy">
          {spec.mark === "changed" ? (
            <Changes difference={compare(text, spec.text, { isWhole: true })} />
          ) : (
            <Markdown text={text.replace(/^# .+\n+/, "")} />
          )}
        </div>
        {spec.text.includes("\n```") && (
          <div className="wrap-control">
            <Button size="sm" onClick={() => setWrap(!wrap)}>
              {wrap ? "Turn off code wrapping" : "Wrap code"}
            </Button>
          </div>
        )}
      </article>
      {pending && (
        <div className="decision">
          {spec.mark !== "new" && (
            <Button onClick={() => settle(true)}>Put it back</Button>
          )}
          <Button
            variant={spec.mark === "new" ? "primary" : "secondary"}
            onClick={() => settle(false)}
          >
            Accept it
          </Button>
        </div>
      )}
    </div>
  );
}

export function Sketch() {
  const [list, setList] = useState<Spec[]>(specs);
  const [repo, setRepo] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("specs");
  const [more, setMore] = useState(false);
  const [checked, setChecked] = useState(false);
  const words = search.trim().toLowerCase();
  const selected = list.find((spec) => keyOf(spec) === query.get("spec"));
  const inRepo = list.filter((spec) => !repo || repo === spec.repo);
  const shown = inRepo.filter((spec) =>
    spec.text.toLowerCase().includes(words),
  );
  const waiting = shown.filter(joins);
  const current = shown.filter((spec) => !joins(spec));
  const showReview = !words && waiting.length > 0;
  const accept = (accepted: Spec[], restore = false) => {
    setList((before) =>
      before.flatMap((spec) => {
        if (!accepted.includes(spec)) return [spec];
        if (spec.mark === "deleted" && !restore) return [];
        return [
          {
            ...spec,
            mark: undefined,
            text: restore ? (spec.previous ?? spec.text) : spec.text,
          },
        ];
      }),
    );
    setView("specs");
  };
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
            breadcrumb={selected && <TextLink href="/">← Specs</TextLink>}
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
              spec={selected}
              settle={(restore) => accept([selected], restore)}
            />
          ) : (
            <>
              <header className="intro">
                <p>How your systems work, kept alongside their code.</p>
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
                      { value: "review", label: `Review · ${waiting.length}` },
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
                    />
                  )}
                  {current.length > 0 && (
                    <Rows
                      title={words ? "Specs found" : "Library"}
                      list={current}
                      words={words}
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
                {showReview && <Review list={inRepo} accept={accept} />}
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
