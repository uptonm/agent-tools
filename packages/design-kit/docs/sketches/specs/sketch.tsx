import {
  AppShell,
  Badge,
  BottomSheet,
  BottomTabBar,
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  Icon,
  PageHeader,
  SearchField,
  Sidebar,
  TextArea,
  TextLink,
} from "@agent-tools/design-kit";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { MORE, SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import { Changes } from "../../../../../apps/mcp/texts/changes";
import { compare } from "../../../../../apps/mcp/texts/compare";
import { Markdown } from "../../../../../apps/mcp/texts/markdown";
import {
  areas,
  type Doc,
  docs,
  type Proposal,
  proposals,
  sectionsOf,
  snapshotOf,
  sourceOf,
  statsOf,
} from "./specimens";

type Place = { doc?: string; review?: string };
type Outcome = "accepted" | "sent back" | "pending";
type Navigate = (place: Place) => void;
const product = "uptonm/agent-tools";
const github = `https://github.com/${product}`;

function url(place: Place = {}) {
  const query = new URLSearchParams();
  if (place.doc) query.set("doc", place.doc);
  if (place.review) query.set("review", place.review);
  return query.size ? `?${query}` : "/";
}

function locationOf(): Place {
  const query = new URLSearchParams(location.search);
  return {
    doc: query.get("doc") ?? undefined,
    review: query.get("review") ?? undefined,
  };
}

function Link({
  to,
  go,
  children,
  label,
  className,
}: {
  to: Place;
  go: Navigate;
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <a
      href={url(to)}
      aria-label={label}
      className={className}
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

function Ticket({ id }: { id: number }) {
  return (
    <TextLink external href={`https://linear.app/uptonm/issue/UPT-${id}`}>
      UPT-{id}
    </TextLink>
  );
}

function DiffStats({ proposal }: { proposal: Proposal }) {
  const { added, removed } = statsOf(proposal);
  return (
    <span className="diff-stats">
      <span aria-hidden="true">+{added}</span>
      <span className="ls-sr">
        {added} lines added, {removed} removed
      </span>
      <span aria-hidden="true">−{removed}</span>
    </span>
  );
}

function Decisions({ waiting, go }: { waiting: Proposal[]; go: Navigate }) {
  return (
    <section className="decision-queue" aria-labelledby="needs-decision">
      <header className="section-bar">
        <div>
          <Icon name="inbox" size={15} />
          <h2 id="needs-decision">Needs a decision</h2>
          <span className="total">{waiting.length}</span>
        </div>
        <span className="muted queue-note">Proposed changes</span>
      </header>
      {waiting.length ? (
        <ul className="proposal-list">
          {waiting.map((proposal) => {
            const doc = docs.find(({ id }) => id === proposal.doc);
            return (
              <li key={proposal.doc} className="proposal-row">
                <div className="proposal-title">
                  <Link to={{ review: proposal.doc }} go={go}>
                    {proposal.title}
                  </Link>
                  <span className="muted">
                    {doc?.title} <span aria-hidden="true">·</span>{" "}
                    {proposal.time}
                  </span>
                </div>
                <div className="proposal-details">
                  <div className="proposer">
                    <Icon name="bot" size={14} />
                    {proposal.author}
                  </div>
                  <div className="proposal-meta">
                    <Ticket id={proposal.task} />
                    <DiffStats proposal={proposal} />
                  </div>
                </div>
                <Link
                  className="review-entry"
                  to={{ review: proposal.doc }}
                  label={`Review ${doc?.title}`}
                  go={go}
                >
                  Review <Icon name="chevron-right" size={13} />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="queue-clear">
          <Icon name="check" size={15} /> No proposals waiting for a decision.
        </p>
      )}
    </section>
  );
}

function Freshness({ doc }: { doc: Doc }) {
  const { stale } = snapshotOf(doc);
  return (
    <span className={stale ? "freshness stale" : "freshness"}>
      <Icon name={stale ? "clock" : "check"} size={13} />
      {stale ? "Sync overdue" : "On main"}
    </span>
  );
}

function Index({
  visible,
  waiting,
  go,
}: {
  visible: Doc[];
  waiting: Proposal[];
  go: Navigate;
}) {
  return (
    <section className="repository-index" aria-label="Spec index">
      <header className="section-bar index-head">
        <div>
          <Icon name="branch" size={16} />
          <h2>Main branch</h2>
          <span className="total">{visible.length} specs</span>
        </div>
        <span className="muted">GitHub sync status</span>
      </header>
      <div className="index-columns index-labels" aria-hidden="true">
        <span>Spec</span>
        <span>Sections</span>
        <span>Last changed</span>
        <span>Changed by</span>
        <span>Source</span>
      </div>
      {areas.map(([title, icon], index) => {
        const items = visible.filter((doc) => doc.area === index);
        if (!items.length) return null;
        return (
          <section key={title} className="index-group">
            <h3>
              <Icon name={icon} size={14} />
              {title}
              <span>{items.length}</span>
            </h3>
            <ul>
              {items.map((doc) => {
                const { latest, stale, checkedAt } = snapshotOf(doc);
                const hasProposal = waiting.some(
                  ({ doc: id }) => id === doc.id,
                );
                return (
                  <li key={doc.id} className="index-columns spec-row">
                    <div className="spec-name">
                      <Link className="spec-title" to={{ doc: doc.id }} go={go}>
                        {doc.title}
                      </Link>
                      {hasProposal && (
                        <Link
                          className="proposal-marker"
                          to={{ review: doc.id }}
                          label={`Review proposal for ${doc.title}`}
                          go={go}
                        >
                          Proposal
                        </Link>
                      )}
                    </div>
                    <span className="spec-sections">
                      {sectionsOf(doc).length}
                      <span className="mobile-sections"> sections</span>
                    </span>
                    <span className="changed-meta">
                      <span className="spec-date">{latest?.date}</span>
                      <span className="spec-author">{latest?.author}</span>
                    </span>
                    <span
                      className="source-state"
                      title={`Last checked ${checkedAt}`}
                    >
                      <Freshness doc={doc} />
                      {stale && (
                        <span className="source-check">{checkedAt}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

function Home({ waiting, go }: { waiting: Proposal[]; go: Navigate }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = docs.filter((doc) =>
    `${doc.title} ${doc.description} ${sourceOf(doc.id)}`
      .toLowerCase()
      .includes(term),
  );
  const overdue = docs.filter((doc) => snapshotOf(doc).stale).length;
  return (
    <div className="spec-home">
      <header className="home-intro">
        <div>
          <p className="eyeline">
            <Icon name="branch" size={14} />
            {product}
          </p>
          <h1>Specs on main</h1>
          <p className="muted">
            Public specs in GitHub <span aria-hidden="true">·</span> Private
            artifacts in R2
          </p>
        </div>
        <div className="home-search">
          <SearchField
            aria-label="Search specs"
            placeholder="Find a spec"
            value={search}
            onChange={setSearch}
          />
        </div>
      </header>
      <div className="freshness-strip">
        <span>
          <Icon name="check" size={14} />
          {docs.length - overdue} checked
        </span>
        <span className="stale">
          <Icon name="clock" size={14} />
          {overdue} overdue
        </span>
        <span className="muted">Latest check 12:24 AM</span>
      </div>
      {!term && <Decisions waiting={waiting} go={go} />}
      {visible.length ? (
        <Index visible={visible} waiting={waiting} go={go} />
      ) : (
        <EmptyState title="No matching specs" icon="search">
          Try a title, path, or topic.
        </EmptyState>
      )}
    </div>
  );
}

function Contents({
  sections,
  active,
  close,
}: {
  sections: [string, string][];
  active: number;
  close?: () => void;
}) {
  const anchors = [
    ...sections.map(([title], index) => ({ title, id: `section-${index}` })),
    { title: "History on main", id: "spec-history" },
  ];
  return (
    <ol className="contents-links">
      {anchors.map(({ title, id }, index) => (
        <li key={id}>
          <a
            onClick={close}
            aria-current={index === active ? "location" : undefined}
            href={`#${id}`}
          >
            {title}
          </a>
        </li>
      ))}
    </ol>
  );
}

function Reading({
  doc,
  proposal,
  go,
}: {
  doc: Doc;
  proposal?: Proposal;
  go: Navigate;
}) {
  const [wrap, setWrap] = useState(true);
  const [active, setActive] = useState(0);
  const [contentsOpen, setContentsOpen] = useState(false);
  const article = useRef<HTMLElement>(null);
  const sections = sectionsOf(doc);
  const { latest, history, stale, checkedAt } = snapshotOf(doc);
  const related = docs.filter(
    (other) => other.area === doc.area && other.id !== doc.id,
  );
  useEffect(() => {
    const scroll = article.current?.closest(".scroll");
    const headings = [
      ...(article.current?.querySelectorAll(".doc-section, .history") ?? []),
    ];
    function sync() {
      const edge = (scroll?.getBoundingClientRect().top ?? 0) + 130;
      if (
        scroll &&
        scroll.scrollTop > 0 &&
        scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 3
      ) {
        setActive(headings.length - 1);
        return;
      }
      setActive(
        Math.max(
          0,
          headings.findLastIndex(
            (heading) => heading.getBoundingClientRect().top <= edge,
          ),
        ),
      );
    }
    scroll?.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
    return () => {
      scroll?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);
  return (
    <div className="detail reader">
      <header className="detail-head">
        <p className="eyeline">
          <Icon name={areas[doc.area]?.[1] ?? "file"} size={14} />
          {areas[doc.area]?.[0]}
        </p>
        <h1>{doc.title}</h1>
        <p className="lede">{doc.description}</p>
        <div className="file-strip">
          <TextLink external href={`${github}/blob/main/${sourceOf(doc.id)}`}>
            {sourceOf(doc.id)}
          </TextLink>
          <Freshness doc={doc} />
          <span>
            Changed {latest?.date} · {latest?.author}
          </span>
          <span>{sections.length} sections</span>
          <span className={stale ? "stale" : undefined}>
            Checked {checkedAt}
          </span>
        </div>
      </header>
      {proposal && (
        <div className="proposal-banner">
          <Icon name="file" size={16} />
          <div>
            <strong>Pending proposal</strong>
            <p>
              {proposal.title} <span aria-hidden="true">·</span>{" "}
              {proposal.author}
            </p>
          </div>
          <DiffStats proposal={proposal} />
          <Link to={{ review: doc.id }} go={go} className="review-entry">
            Review diff <Icon name="chevron-right" size={13} />
          </Link>
        </div>
      )}
      <div className="reader-layout">
        <aside className="contents">
          <header>
            <h2>On this page</h2>
            <span>
              {Math.min(active + 1, sections.length)} of {sections.length}
            </span>
          </header>
          <Contents sections={sections} active={active} />
          {related.length > 0 && (
            <section className="related">
              <h2>Related specs</h2>
              {related.map((other) => (
                <Link key={other.id} to={{ doc: other.id }} go={go}>
                  {other.title}
                </Link>
              ))}
            </section>
          )}
          {proposal && (
            <section className="related">
              <h2>Related work</h2>
              <Ticket id={proposal.task} />
            </section>
          )}
        </aside>
        <article
          ref={article}
          className={wrap ? "document" : "document nowrap"}
        >
          <details
            className="mobile-contents"
            open={contentsOpen}
            onToggle={(event) => setContentsOpen(event.currentTarget.open)}
          >
            <summary>
              <span>On this page</span>
              <span className="muted">
                {Math.min(active + 1, sections.length)} of {sections.length}
              </span>
            </summary>
            <Contents
              sections={sections}
              active={active}
              close={() => setContentsOpen(false)}
            />
          </details>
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
          <section
            className="history"
            id="spec-history"
            aria-label="Spec history"
          >
            <h2>History on main</h2>
            <ul>
              {history.map((revision) => (
                <li key={revision.title}>
                  <time>{revision.date}</time>
                  <span>
                    <strong>{revision.title}</strong>
                    <small>{revision.author}</small>
                  </span>
                  {revision.pr && (
                    <TextLink external href={`${github}/pull/${revision.pr}`}>
                      #{revision.pr}
                    </TextLink>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {related.length > 0 && (
            <section className="mobile-related">
              <h2>Related specs</h2>
              {related.map((other) => (
                <Link key={other.id} to={{ doc: other.id }} go={go}>
                  {other.title}
                </Link>
              ))}
              {proposal && <Ticket id={proposal.task} />}
            </section>
          )}
        </article>
      </div>
    </div>
  );
}

function Review({
  proposal,
  doc,
  index,
  total,
  next,
  settle,
  go,
}: {
  proposal: Proposal;
  doc: Doc;
  index: number;
  total: number;
  next?: Proposal;
  settle: (outcome: Outcome) => void;
  go: Navigate;
}) {
  const [read, setRead] = useState(false);
  const [respond, setRespond] = useState(false);
  const [note, setNote] = useState("");
  const hunks = proposal.hunks.map(([title, before, after]) => ({
    title,
    diff: compare(before, after),
  }));
  const canAccept = read && hunks.every(({ diff }) => !diff.missing);
  return (
    <div className="detail review">
      <header className="detail-head">
        <div className="review-kicker">
          <Badge tone="warning">Proposed change</Badge>
          <span className="step">
            <progress
              value={index - 1}
              max={total}
              aria-label="Review progress"
            />
            {index} of {total}
          </span>
        </div>
        <h1>{proposal.title}</h1>
        <div className="file-strip">
          <Link to={{ doc: doc.id }} go={go}>
            {sourceOf(doc.id)}
          </Link>
          <span className="identity">
            <Icon name="bot" size={14} />
            {proposal.author}
          </span>
          <Ticket id={proposal.task} />
          <span>{proposal.time}</span>
          <DiffStats proposal={proposal} />
          <a className="mobile-decision-link" href="#your-decision">
            Your decision ↓
          </a>
        </div>
      </header>
      <div className="review-layout">
        <article className="review-document">
          <dl className="impact">
            <div>
              <dt>Why this was proposed</dt>
              <dd>{proposal.why}</dd>
            </div>
            <div>
              <dt>Risk</dt>
              <dd>{proposal.risk}</dd>
            </div>
          </dl>
          <section className="diff-sheet" aria-label="Proposed diff">
            <header className="section-bar">
              <div>
                <Icon name="file" size={15} />
                <h2>Diff</h2>
                <span className="total">
                  {hunks.length} {hunks.length === 1 ? "section" : "sections"}
                </span>
              </div>
              <div className="diff-key">
                <span>− Current</span>
                <span>+ Proposed</span>
              </div>
            </header>
            {hunks.map(({ title, diff }) => (
              <section className="diff-section" key={title}>
                <h3>{title}</h3>
                <Changes difference={diff} />
              </section>
            ))}
            <div className="read-confirm" id="read-diff">
              <Checkbox
                label="I read the diff"
                checked={read}
                onChange={setRead}
              />
            </div>
          </section>
        </article>
        <aside className="review-rail">
          <section
            className="choice"
            id="your-decision"
            aria-labelledby="decision-heading"
          >
            <div className="choice-heading">
              <Icon name="checklist" size={17} />
              <h2 id="decision-heading">Your decision</h2>
            </div>
            <p className="recommendation">
              <strong>Recommendation</strong> {proposal.recommendation}
            </p>
            <p className="decision-state" role="status">
              {canAccept ? (
                "Ready to accept. The current spec stays on main until the change lands."
              ) : (
                <>
                  <a href="#read-diff">Confirm you read the diff</a> to enable
                  Accept.
                </>
              )}
            </p>
            <Button
              size="md"
              variant={canAccept ? "primary" : "secondary"}
              disabled={!canAccept}
              onClick={() => settle("accepted")}
            >
              Accept change
            </Button>
            <div className="choice-secondary">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => settle("pending")}
              >
                Leave pending
              </Button>
              <Button size="sm" onClick={() => setRespond(true)}>
                Send back
              </Button>
            </div>
          </section>
          <section className="review-context">
            <h2>Current on main</h2>
            <Link to={{ doc: doc.id }} go={go}>
              {doc.title}
            </Link>
            <p>
              Last changed {snapshotOf(doc).latest?.date} by{" "}
              {snapshotOf(doc).latest?.author}.
            </p>
            {next && (
              <div className="next-change">
                <strong>Next in review</strong>
                <p>{next.title}</p>
              </div>
            )}
          </section>
        </aside>
      </div>
      <Dialog
        open={respond}
        onClose={() => setRespond(false)}
        title="Send the proposal back"
        description={`Tell the ${proposal.author.toLowerCase()} what should change.`}
        footer={
          <>
            <Button size="sm" onClick={() => setRespond(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!note.trim()}
              onClick={() => settle("sent back")}
            >
              Send back
            </Button>
          </>
        }
      >
        <label className="reply-label" htmlFor="review-note">
          What should change?
        </label>
        <TextArea
          id="review-note"
          rows={4}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
      </Dialog>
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
      place.doc || place.review ? ".detail h1" : ".spec-home h1",
    );
    heading?.closest(".scroll")?.scrollTo(0, 0);
  }, [place]);

  const waiting = proposals.filter(({ doc }) => !done.includes(doc));
  const doc = docs.find(({ id }) => id === (place.review ?? place.doc));
  const proposal = waiting.find(({ doc: id }) => id === place.review);
  function sequence(start?: string) {
    const ids = waiting.map(({ doc }) => doc);
    const from = ids.indexOf(start ?? "");
    return from > 0 ? [...ids.slice(from), ...ids.slice(0, from)] : ids;
  }
  const order = batch.length ? batch : sequence(place.review);
  const index = Math.max(0, order.indexOf(place.review ?? ""));
  const next = waiting.find(
    ({ doc }) =>
      doc === order.slice(index + 1).find((id) => !done.includes(id)),
  );
  function go(target: Place) {
    setBatch(sequence(target.review));
    setStatus("");
    window.history.pushState(null, "", url(target));
    setPlace(target);
  }
  function settle(outcome: Outcome) {
    const reviewed = place.review;
    if (!reviewed) return;
    if (outcome !== "pending") setDone((before) => [...before, reviewed]);
    setStatus(
      outcome === "accepted"
        ? "Change accepted."
        : outcome === "sent back"
          ? "Proposal sent back."
          : "Proposal left pending.",
    );
    const target = next ? { review: next.doc } : {};
    window.history.replaceState(null, "", url(target));
    setPlace(target);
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
        {doc && proposal ? (
          <Review
            key={doc.id}
            doc={doc}
            proposal={proposal}
            index={index + 1}
            total={order.length}
            next={next}
            settle={settle}
            go={go}
          />
        ) : doc ? (
          <Reading
            key={doc.id}
            doc={doc}
            proposal={waiting.find(({ doc: id }) => id === doc.id)}
            go={go}
          />
        ) : (
          <Home waiting={waiting} go={go} />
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
