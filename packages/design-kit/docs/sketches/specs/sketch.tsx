import {
  AppShell,
  BottomSheet,
  BottomTabBar,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Icon,
  PageHeader,
  SearchField,
  Sidebar,
  Tabs,
  TextLink,
} from "@agent-tools/design-kit";
import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import { MORE, SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import { Changes } from "../../../../../apps/mcp/texts/changes";
import { compare } from "../../../../../apps/mcp/texts/compare";
import { Markdown } from "../../../../../apps/mcp/texts/markdown";
import {
  areas,
  changes,
  type Doc,
  docs,
  history,
  notificationAfter,
  notificationBefore,
  queueAfter,
  queueBefore,
  queueSections,
  sourceOf,
  supportingSections,
} from "./specimens";

type View = "handbook" | "changes";
type Place = { view?: View; doc?: string; review?: string };
const product = "uptonm/agent-tools";

function url(place: Place = {}) {
  const query = new URLSearchParams({
    view: place.view ?? locationOf().view ?? "handbook",
  });
  if (place.doc) query.set("doc", place.doc);
  if (place.review) query.set("review", place.review);
  return `?${query}`;
}

function startingAt(ids: string[], start?: string) {
  const index = start ? ids.indexOf(start) : -1;
  return index < 0 ? ids : [...ids.slice(index), ...ids.slice(0, index)];
}

function locationOf(): Place {
  const query = new URLSearchParams(location.search);
  return {
    view: query.get("view") === "changes" ? "changes" : "handbook",
    doc: query.get("doc") ?? undefined,
    review: query.get("review") ?? undefined,
  };
}

function Link({
  to,
  go,
  children,
  label,
}: {
  to: Place;
  go: (place: Place) => void;
  children: ReactNode;
  label?: string;
}) {
  return (
    <a
      href={url(to)}
      aria-label={label}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
          return;
        event.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

function Boundary() {
  return (
    <span className="boundary">
      Public specs in GitHub <span aria-hidden="true">·</span> Private artifacts
      in R2
    </span>
  );
}

function Handbook({
  visible,
  pending,
  go,
}: {
  visible: Doc[];
  pending: string[];
  go: (place: Place) => void;
}) {
  return (
    <section aria-label="Browse by topic">
      <div className="directory-head">
        <h2>Browse by topic</h2>
        <span className="muted">
          {visible.length} {visible.length === 1 ? "spec" : "specs"}
        </span>
      </div>
      <div className="handbook-grid">
        {areas.map(([title, icon, description], index) => {
          const entries = visible.filter((doc) => doc.area === index);
          if (!entries.length) return null;
          return (
            <Card key={title} className="topic">
              <div className="topic-head">
                <span className="topic-icon">
                  <Icon name={icon} size={17} />
                </span>
                <h2>{title}</h2>
              </div>
              <p className="muted topic-description">{description}</p>
              <ul className="topic-links">
                {entries.map((doc) => (
                  <li key={doc.id}>
                    <div className="topic-entry">
                      <Link to={{ doc: doc.id }} go={go}>
                        {doc.title}
                      </Link>
                      <p className="muted">{doc.description}</p>
                    </div>
                    {pending.includes(doc.id) && (
                      <span className="pending-label">
                        <Link
                          to={{ review: doc.id }}
                          go={go}
                          label={`Review change to ${doc.title}`}
                        >
                          Review change <Icon name="chevron-right" size={12} />
                        </Link>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

function Timeline({
  visible,
  pending,
  go,
}: {
  visible: Doc[];
  pending: string[];
  go: (place: Place) => void;
}) {
  const [onlyPending, setOnlyPending] = useState(false);
  const events = history.filter((event) =>
    visible.some(({ id }) => event.doc === id),
  );
  const needsDecision = events.filter((event) => pending.includes(event.doc));
  const shown = onlyPending ? needsDecision : events;
  return (
    <div className="timeline-layout">
      <section className="timeline-feed" aria-label="Spec history">
        <header className="feed-filters">
          <span className="muted">
            {shown.length} {shown.length === 1 ? "change" : "changes"}
          </span>
          <Checkbox
            checked={onlyPending}
            onChange={setOnlyPending}
            label={`Needs a decision · ${needsDecision.length}`}
          />
        </header>
        {shown.length === 0 && (
          <p className="muted timeline-empty">There are no matching changes.</p>
        )}
        {[...Map.groupBy(shown, (event) => event.day)].map(([day, items]) => (
          <section className="day" key={day}>
            <h2>{day}</h2>
            <ul>
              {items.map((event) => {
                const doc = docs.find(({ id }) => id === event.doc);
                const waiting = pending.includes(event.doc);
                return (
                  <li className="event" key={event.doc}>
                    <time>{event.time}</time>
                    <span
                      className={waiting ? "event-mark pending" : "event-mark"}
                    >
                      <Icon name={waiting ? "file" : "branch"} size={13} />
                    </span>
                    <div className="event-copy">
                      <Link
                        to={
                          waiting ? { review: event.doc } : { doc: event.doc }
                        }
                        go={go}
                      >
                        {event.title}
                      </Link>
                      <p className="muted">
                        {doc?.title} <span aria-hidden="true">·</span>{" "}
                        {waiting
                          ? "Proposed"
                          : event.pending
                            ? "Decision recorded"
                            : "On main"}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </section>
      <aside className="timeline-index" id="browse-specs">
        <Card title="Browse specs" icon="file">
          {areas.map(([title], index) => {
            const entries = visible.filter((doc) => doc.area === index);
            if (!entries.length) return null;
            return (
              <section className="index-group" key={title}>
                <h3>{title}</h3>
                <div>
                  {entries.map((doc) => (
                    <Link key={doc.id} to={{ doc: doc.id }} go={go}>
                      {doc.title}
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </Card>
      </aside>
    </div>
  );
}

function Home({
  view,
  pending,
  go,
}: {
  view: View;
  pending: string[];
  go: (place: Place) => void;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = docs.filter((doc) =>
    `${doc.title} ${doc.description}`.toLowerCase().includes(term),
  );
  const handbook = view === "handbook";
  return (
    <div className="home">
      <header className="home-head">
        <div>
          <p className="repo-id">
            <Icon name="branch" size={14} />
            {product} <span aria-hidden="true">/</span> main
          </p>
          <h1>How Agent Tools works</h1>
          <p className="muted">
            Living documentation, kept alongside the code.
          </p>
        </div>
        <div className="home-tools">
          <SearchField
            aria-label="Search specs"
            placeholder="Search specs"
            value={search}
            onChange={setSearch}
          />
          <Boundary />
        </div>
      </header>
      <div className="view-bar">
        <Tabs
          label="Specs view"
          value={view}
          onChange={(id) =>
            go({ view: id === "changes" ? "changes" : "handbook" })
          }
          items={[
            { id: "handbook", label: "Handbook", icon: "file" },
            { id: "changes", label: "Recent changes", icon: "branch" },
          ]}
        />
        {!handbook && visible.length > 0 && (
          <a className="mobile-browse" href="#browse-specs">
            Browse specs
          </a>
        )}
      </div>
      {!visible.length ? (
        <EmptyState title="No matching specs" icon="search">
          Try another title or topic.
        </EmptyState>
      ) : handbook ? (
        <Handbook visible={visible} pending={pending} go={go} />
      ) : (
        <Timeline visible={visible} pending={pending} go={go} />
      )}
    </div>
  );
}

function sectionsOf(doc: Doc): [string, string][] {
  if (doc.id === "queue") return queueSections;
  if (doc.id === "notifications")
    return [["When a notification goes out", notificationBefore]];
  return [
    ["What this covers", doc.description],
    ...(supportingSections[doc.id] ?? []),
  ];
}

function Contents({ sections }: { sections: [string, string][] }) {
  return (
    <ol className="contents-links">
      {sections.map(([title], index) => (
        <li key={title}>
          <a href={`#section-${index}`}>{title}</a>
        </li>
      ))}
    </ol>
  );
}

function Reading({
  doc,
  needsReview,
  go,
}: {
  doc: Doc;
  needsReview: boolean;
  go: (place: Place) => void;
}) {
  const [wrap, setWrap] = useState(true);
  const sections = sectionsOf(doc);
  const event = history.find((event) => event.doc === doc.id);
  return (
    <div className="detail">
      <header className="doc-head">
        <p className="repo-id">
          <Icon name="branch" size={14} />
          {product} <span aria-hidden="true">/</span> main
        </p>
        <h1>{doc.title}</h1>
        <p className="lede">{doc.description}</p>
        <div className="doc-links">
          <TextLink
            external
            href={`https://github.com/${product}/blob/main/${sourceOf(doc.id)}`}
          >
            Open in GitHub
          </TextLink>
          {needsReview && (
            <Link to={{ review: doc.id }} go={go}>
              Review proposed change
            </Link>
          )}
        </div>
      </header>
      <div className="reading-layout">
        <article className={wrap ? "paper" : "paper nowrap"}>
          {sections.length > 1 && (
            <details className="mobile-contents">
              <summary>On this page</summary>
              <Contents sections={sections} />
            </details>
          )}
          {sections.map(([title, body], index) => (
            <section
              className="doc-section"
              key={title}
              id={`section-${index}`}
            >
              <h2>{title}</h2>
              {body.includes("\n```") && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setWrap(!wrap)}
                >
                  {wrap ? "Turn off code wrap" : "Wrap code"}
                </Button>
              )}
              <Markdown text={body} />
            </section>
          ))}
        </article>
        <aside className="reading-rail">
          {sections.length > 1 && (
            <Card title="On this page" className="desktop-contents">
              <Contents sections={sections} />
            </Card>
          )}
          {event && (
            <Card title="Recent activity" icon="branch">
              <div className="revision">
                <Icon name={needsReview ? "file" : "branch"} size={14} />
                <div>
                  <strong>{event.title}</strong>
                  <p className="muted">
                    {event.day} ·{" "}
                    {needsReview
                      ? "Proposed"
                      : event.pending
                        ? "Decision recorded"
                        : "On main"}
                  </p>
                </div>
              </div>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function Review({
  doc,
  index,
  total,
  settle,
  go,
}: {
  doc: Doc;
  index: number;
  total: number;
  settle: (approve: boolean) => void;
  go: (place: Place) => void;
}) {
  const [read, setRead] = useState(false);
  const queue = doc.id === "queue";
  const difference = compare(
    queue ? queueBefore : notificationBefore,
    queue ? queueAfter : notificationAfter,
  );
  const event = changes.find((change) => change.doc === doc.id);
  const summary = (
    <div className="change-summary">
      <h2>What this changes</h2>
      <p>
        {queue
          ? "Ready builds get the next free place ahead of research set to run when idle."
          : "Agent Tools sends one notification per request, then follows up only if it stays unanswered."}
      </p>
      <p className="risk">
        <strong>Watch for</strong>{" "}
        {queue
          ? "Idle research may wait longer when builds keep arriving."
          : "A missed first notification could delay a decision."}
      </p>
    </div>
  );
  return (
    <div className="detail review-detail">
      <header className="doc-head">
        <p className="repo-id">
          <Icon name="branch" size={14} />
          {product} <span aria-hidden="true">/</span> Proposed change
        </p>
        <div className="review-title">
          <h1>{event?.title ?? doc.title}</h1>
          <span className="progress">
            <progress
              value={index - 1}
              max={total}
              aria-label="Review progress"
            />
            {index} of {total}
          </span>
        </div>
        <p className="muted">
          {doc.title} · {event?.day} at {event?.time} · Current text stays on
          main
        </p>
      </header>
      <div className="review-layout">
        <aside className="review-context">
          {summary}
          <Card title="Around this change" className="document-context">
            {(queue
              ? queueSections.filter((_, index) => index === 0 || index === 2)
              : [["Notifications", notificationBefore]]
            ).map(([title, description]) => (
              <div key={title} className="context-section">
                <h3>{title}</h3>
                <p className="muted">{description}</p>
              </div>
            ))}
            <Link to={{ doc: doc.id }} go={go}>
              Read the current spec
            </Link>
          </Card>
        </aside>
        <article className="paper diff-paper">
          <h2>
            {queue ? "Picking the next task" : "When a notification goes out"}
          </h2>
          <div className="diff-key">
            <span>− Current text</span>
            <span>+ Proposed text</span>
          </div>
          <Changes difference={difference} />
          <div className="decision">
            <Checkbox
              label="I read the diff"
              checked={read}
              onChange={setRead}
            />
            <div>
              <Button size="sm" variant="ghost" onClick={() => settle(false)}>
                Leave pending
              </Button>
              <Button
                size="sm"
                variant={read ? "primary" : "secondary"}
                disabled={!read || Boolean(difference.missing)}
                onClick={() => settle(true)}
              >
                Accept change
              </Button>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}

export function Sketch() {
  const [place, setPlace] = useState(locationOf);
  const [more, setMore] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [batch, setBatch] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  useEffect(() => {
    const back = () => {
      if (location.hash) return;
      setPlace(locationOf());
      setBatch([]);
      setStatus("");
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    const heading = document.querySelector(
      place.doc || place.review ? ".doc-head h1" : ".home-head h1",
    );
    heading?.closest(".scroll")?.scrollTo(0, 0);
  }, [place]);
  const pending = changes
    .map((event) => event.doc)
    .filter((id) => !done.includes(id));
  const doc = docs.find(({ id }) => id === (place.review ?? place.doc));
  const order = batch.length ? batch : startingAt(pending, place.review);
  function go(next: Place) {
    setBatch(startingAt(pending, next.review));
    setStatus("");
    const address = { view: place.view, ...next };
    window.history.pushState(null, "", url(address));
    setPlace(address);
  }
  function settle(approve: boolean) {
    if (!place.review) return;
    const reviewed = place.review;
    if (approve) setDone((before) => [...before, reviewed]);
    const index = order.indexOf(place.review);
    const next = order.slice(index + 1).find((id) => !done.includes(id));
    const address = { view: place.view, review: next };
    setStatus(approve ? "Decision recorded." : "Left pending.");
    window.history.replaceState(null, "", url(address));
    setPlace(address);
  }
  return (
    <div className="sketch">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            active="/specs"
            account={
              <div className="ls-ws account">
                <Icon name="file" size={18} />
                Agent Tools
              </div>
            }
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: modules.map(({ path, label, icon }) => ({
                id: path,
                label,
                icon,
              })),
            }))}
          />
        }
        header={
          <PageHeader
            title="Specs"
            breadcrumb={
              doc && (
                <Link to={{}} go={go}>
                  ← Specs
                </Link>
              )
            }
          />
        }
      >
        {status && (
          <div className="feedback" role="status">
            {status}
          </div>
        )}
        {doc && place.review && pending.includes(doc.id) ? (
          <Review
            key={doc.id}
            doc={doc}
            index={Math.max(0, order.indexOf(doc.id)) + 1}
            total={order.length}
            settle={settle}
            go={go}
          />
        ) : doc ? (
          <Reading
            key={doc.id}
            doc={doc}
            needsReview={pending.includes(doc.id)}
            go={go}
          />
        ) : (
          <Home view={place.view ?? "handbook"} pending={pending} go={go} />
        )}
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
