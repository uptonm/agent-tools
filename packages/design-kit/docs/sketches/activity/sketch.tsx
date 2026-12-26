import {
  AppIconTile,
  AppShell,
  BackLink,
  Badge,
  BottomSheet,
  BottomTabBar,
  Button,
  CountBadge,
  EmptyState,
  Icon,
  PageHeader,
  SearchField,
  Select,
  Sidebar,
  Tabs,
} from "@agent-tools/design-kit";
import { useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import {
  type Agent,
  agents,
  type Call,
  type Connector,
  calls,
  connectors,
  duration,
  matches,
  stamp,
  stateLabels,
  tabs,
  taskHref,
} from "./calls";

const params = new URLSearchParams(location.search);
const today = calls.filter((call) => call.ago <= 27);
const attention = calls.filter((call) =>
  ["asked", "failed", "running", "unknown"].includes(call.state),
);
const waiting = attention.filter((call) => call.state === "asked").length;
const time = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
});

function href(path: string) {
  return `${path}${location.search}`;
}

function Provider({ id, label = false }: { id: Agent; label?: boolean }) {
  const agent = agents[id];
  return (
    <span className="provider" title={agent.provider}>
      {"logo" in agent ? (
        <img src={`/harnesses/${agent.logo}.svg`} alt={agent.provider} />
      ) : (
        <Icon name={agent.icon} size={14} />
      )}
      {label && <span>{agent.name}</span>}
    </span>
  );
}

function ConnectorTile({ id }: { id: Connector }) {
  const connector = connectors[id];
  return "logo" in connector ? (
    <AppIconTile
      name={connector.name}
      src={`/logos/${connector.logo}.svg`}
      size={24}
    />
  ) : (
    <AppIconTile name={connector.name} icon={connector.icon} size={24} />
  );
}

function Outcome({ call }: { call: Call }) {
  if (call.state === "ok") return null;
  const tone =
    call.state === "failed"
      ? "danger"
      : call.state === "asked"
        ? "accent"
        : call.state === "denied"
          ? "neutral"
          : "warning";
  return <Badge tone={tone}>{stateLabels[call.state]}</Badge>;
}

function Relative({ ago }: { ago: number }) {
  return (
    <time dateTime={stamp(ago).toISOString()} title={time.format(stamp(ago))}>
      {ago < 60 ? `${ago}m` : `${Math.floor(ago / 60)}h`}
    </time>
  );
}

function Duration({ ms }: { ms?: number }) {
  if (!ms) return null;
  return (
    <span className="duration">
      <span className="duration-track" aria-hidden="true">
        <span style={{ width: `${Math.min(100, Math.max(10, ms / 24))}%` }} />
      </span>
      {duration(ms)}
    </span>
  );
}

function Summary() {
  const writes = today.filter((call) => call.write).length;
  const approval = today.filter((call) => call.mode === "Ask");
  const counts = today
    .flatMap(({ ms }) => (ms ? [ms] : []))
    .sort((a, b) => a - b);
  const median = Math.round(
    ((counts[Math.floor((counts.length - 1) / 2)] ?? 0) +
      (counts[Math.floor(counts.length / 2)] ?? 0)) /
      2,
  );
  const buckets = Array.from({ length: 8 }, (_, index) => {
    const hoursAgo = 7 - index;
    const start = hoursAgo * 60 - 27;
    return {
      hoursAgo,
      count: calls.filter((call) => call.ago >= start && call.ago < start + 60)
        .length,
    };
  });
  const peak = Math.max(...buckets.map(({ count }) => count));
  return (
    <section className="summary" aria-label="Today’s activity">
      <div className="stat">
        <span>Calls today</span>
        <strong>{today.length}</strong>
        <small>
          {writes} writes · {today.length - writes} reads
        </small>
      </div>
      <div className="stat">
        <span>Approvals</span>
        <strong>{approval.length}</strong>
        <small>
          {approval.filter((call) => call.answeredBy).length} answered ·{" "}
          {approval.filter((call) => call.state === "denied").length} denied
        </small>
      </div>
      <div className="stat">
        <span>Failures</span>
        <strong className="danger-text">
          {today.filter((call) => call.state === "failed").length}
        </strong>
        <small>{waiting} awaiting approval</small>
      </div>
      <div className="stat">
        <span>Open calls</span>
        <strong>
          {today.filter((call) => matches(call, "running")).length}
        </strong>
        <small>
          {today.filter((call) => call.state === "running").length} running ·{" "}
          {today.filter((call) => call.state === "unknown").length} no end
        </small>
      </div>
      <div className="stat">
        <span>Median duration</span>
        <strong>{duration(median)}</strong>
        <small>Timed calls today</small>
      </div>
      <div className="stat activity-chart">
        <span>Calls by hour</span>
        <div
          className="spark"
          role="img"
          aria-label={`Oldest to newest hour: ${buckets.map(({ count }) => count).join(", ")} calls`}
        >
          {buckets.map(({ count, hoursAgo }) => (
            <span
              key={hoursAgo}
              className={hoursAgo === 0 ? "current" : ""}
              style={{
                height: `${count ? Math.max(10, (count / peak) * 100) : 2}%`,
              }}
              title={`${count} calls`}
            />
          ))}
        </div>
        <small>Last 8 hours · ET</small>
      </div>
    </section>
  );
}

function Row({ call, group = [] }: { call: Call; group?: Call[] }) {
  const grouped = group.length > 1;
  const span = grouped
    ? (group[group.length - 1]?.ago ?? call.ago) - call.ago
    : 0;
  const link = grouped
    ? href(`/bursts/${call.burst}`)
    : href(`/calls/${call.id}`);
  return (
    <li className={`ledger-row ${call.state}`}>
      <div className="row-clock">
        <Relative ago={call.ago} />
      </div>
      <span className="node">
        <ConnectorTile id={call.connector} />
      </span>
      <div className="row-body">
        <div className="row-main">
          <Provider id={call.agent} label />
          <a className="row-title" href={link}>
            {grouped ? `${group.length} reads on queue routing CI` : call.title}
          </a>
          {grouped ? <Badge>{span} min burst</Badge> : <Outcome call={call} />}
        </div>
        <div className="row-meta">
          <a className="task-reference" href={taskHref(call.task)}>
            {call.task}
          </a>
          <code>{call.tool}</code>
          <span className="connector-name">
            {connectors[call.connector].name}
          </span>
          <span className="target">{call.target}</span>
          <span>{call.source}</span>
          <span className={call.mode === "Allow" ? "allow-mode" : undefined}>
            {call.mode}
          </span>
          {call.answeredBy && (
            <span className="answerer">Answered by {call.answeredBy}</span>
          )}
          {!grouped && <Duration ms={call.ms} />}
        </div>
      </div>
    </li>
  );
}

function Ledger({ list, group = true }: { list: Call[]; group?: boolean }) {
  const days = [
    { label: "Today", calls: list.filter((call) => call.ago <= 27) },
    { label: "Yesterday", calls: list.filter((call) => call.ago > 27) },
  ];
  return (
    <div className="ledger">
      {days
        .filter((day) => day.calls.length)
        .map((day) => {
          const bursts = Object.groupBy(
            day.calls.filter((call) => call.state === "ok" && call.burst),
            (call) => call.burst ?? "",
          );
          return (
            <section key={day.label} aria-label={day.label}>
              <div className="day-head">
                <h2>{day.label}</h2>
                <span>{day.calls.length} calls</span>
                <span className="zone">ET</span>
              </div>
              <ul className="ledger-rows">
                {day.calls.map((call) => {
                  const members =
                    group && call.state === "ok" && call.burst
                      ? bursts[call.burst]
                      : undefined;
                  if (members && members[0] !== call) return null;
                  return <Row key={call.id} call={call} group={members} />;
                })}
              </ul>
            </section>
          );
        })}
    </div>
  );
}

function Rail({
  list,
  onAgent,
  onConnector,
}: {
  list: Call[];
  onAgent: (value: string) => void;
  onConnector: (value: string) => void;
}) {
  const issues = attention.filter((call) => list.includes(call));
  const byAgent = Object.entries(
    Object.groupBy(list, (call) => call.agent),
  ).sort((a, b) => (b[1]?.length ?? 0) - (a[1]?.length ?? 0));
  const byConnector = Object.entries(
    Object.groupBy(list, (call) => call.connector),
  ).sort((a, b) => (b[1]?.length ?? 0) - (a[1]?.length ?? 0));
  return (
    <aside className="rail" aria-label="Activity breakdown">
      <section className="rail-panel">
        <h2>
          Needs attention <span>{issues.length}</span>
        </h2>
        {issues.length ? (
          <ul>
            {issues.map((call) => (
              <li key={call.id}>
                <a
                  className="attention-link"
                  href={href(
                    call.state === "asked"
                      ? `/approvals/${call.id}`
                      : `/calls/${call.id}`,
                  )}
                >
                  <span className="attention-status">
                    <Outcome call={call} />
                    <Relative ago={call.ago} />
                  </span>
                  <strong>{call.title}</strong>
                  <span className="attention-footer">
                    <span className="rail-meta">
                      {agents[call.agent].name} · {call.task}
                    </span>
                    <span className="rail-action">
                      {call.state === "asked" ? "View approval" : "View call"}{" "}
                      <Icon name="arrow-right" size={12} />
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rail-empty">No calls need attention in this view.</p>
        )}
      </section>
      <section className="rail-panel">
        <h2>Calls by agent</h2>
        <ul className="breakdown">
          {byAgent.map(([id, items]) => (
            <li key={id}>
              <Button variant="ghost" onClick={() => onAgent(id)}>
                <Provider id={id as Agent} label />
                <strong>{items?.length}</strong>
              </Button>
            </li>
          ))}
        </ul>
      </section>
      <section className="rail-panel">
        <h2>Calls by connector</h2>
        <ul className="breakdown">
          {byConnector.map(([id, items]) => (
            <li key={id}>
              <Button variant="ghost" onClick={() => onConnector(id)}>
                <ConnectorTile id={id as Connector} />
                <span>{connectors[id as Connector].name}</span>
                <strong>{items?.length}</strong>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

function Activity() {
  const [filter, setFilter] = useState(params.get("filter") ?? "all");
  const [agent, setAgent] = useState(params.get("agent") ?? "all");
  const [connector, setConnector] = useState(params.get("connector") ?? "all");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState(false);
  function change(key: string, value: string) {
    const url = new URL(location.href);
    if (!value || value === "all") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    history.replaceState(null, "", url);
  }
  const pickFilter = (value: string) => {
    setFilter(value);
    change("filter", value);
  };
  const pickAgent = (value: string) => {
    setAgent(value);
    change("agent", value);
  };
  const pickConnector = (value: string) => {
    setConnector(value);
    change("connector", value);
  };
  const base = calls.filter(
    (call) =>
      (agent === "all" || call.agent === agent) &&
      (connector === "all" || call.connector === connector) &&
      `${call.title} ${call.task} ${call.target} ${call.tool} ${agents[call.agent].name}`
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  const list = base.filter((call) => matches(call, filter));
  const facets = (
    <div className="facets">
      <div>
        <span>Agent</span>
        <Select
          value={agent}
          onChange={pickAgent}
          options={[
            { value: "all", label: "All agents" },
            ...Object.entries(agents).map(([value, { name: label }]) => ({
              value,
              label,
            })),
          ]}
        />
      </div>
      <div>
        <span>Connector</span>
        <Select
          value={connector}
          onChange={pickConnector}
          options={[
            { value: "all", label: "All connectors" },
            ...Object.entries(connectors).map(([value, { name: label }]) => ({
              value,
              label,
            })),
          ]}
        />
      </div>
    </div>
  );
  const tabItems = tabs.map((tab) => ({
    ...tab,
    count: base.filter((call) => matches(call, tab.id)).length,
  }));
  return (
    <main className="activity">
      <Summary />
      <div className="operations">
        <section className="ledger-zone" aria-labelledby="ledger-title">
          <div className="zone-heading">
            <h1 id="ledger-title">Call ledger</h1>
            <span>
              {list.length} of {calls.length} calls
            </span>
          </div>
          <div className="search-bar">
            <SearchField
              placeholder="Search calls or UPT tickets"
              value={query}
              onChange={(value) => {
                setQuery(value);
                change("q", value);
              }}
            />
            <div className="desktop-facets">{facets}</div>
            <Button
              className="mobile-filters"
              size="touch"
              icon="sliders"
              onClick={() => setOpen(true)}
            >
              Filters
              {filter !== "all" || agent !== "all" || connector !== "all"
                ? " · On"
                : ""}
            </Button>
          </div>
          <div className="desktop-tabs">
            <Tabs
              label="Call type"
              value={filter}
              onChange={pickFilter}
              items={tabItems}
            />
          </div>
          <section className="mobile-attention" aria-label="Needs attention">
            {attention
              .filter((call) => base.includes(call))
              .slice(0, 4)
              .map((call) => (
                <a
                  key={call.id}
                  href={href(
                    call.state === "asked"
                      ? `/approvals/${call.id}`
                      : `/calls/${call.id}`,
                  )}
                >
                  <Outcome call={call} />
                </a>
              ))}
          </section>
          {list.length ? (
            <Ledger list={list} />
          ) : (
            <EmptyState icon="activity" title="No matching calls">
              Try a different search or filter.
            </EmptyState>
          )}
        </section>
        <Rail list={list} onAgent={pickAgent} onConnector={pickConnector} />
      </div>
      {open && (
        <BottomSheet
          open
          title="Filter activity"
          onClose={() => setOpen(false)}
          footer={
            <Button size="touch" onClick={() => setOpen(false)}>
              Done
            </Button>
          }
        >
          <div className="sheet-tabs">
            <Tabs
              label="Call type"
              value={filter}
              onChange={pickFilter}
              items={tabItems}
            />
          </div>
          {facets}
        </BottomSheet>
      )}
    </main>
  );
}

function Detail({ call, approval }: { call: Call; approval: boolean }) {
  const event = stamp(call.ago);
  const recent = calls
    .filter((other) => other.agent === call.agent && other.id !== call.id)
    .slice(0, 5);
  const lifecycle = [
    ...(call.mode === "Ask"
      ? [
          {
            title: "Approval requested",
            text: `${agents[call.agent].name} requested permission to make this change.`,
            ago: call.ago + (call.answeredBy ? 2 : 0),
          },
        ]
      : []),
    ...(call.answeredBy
      ? [
          {
            title: call.state === "denied" ? "Denied" : "Approved",
            text: call.answeredBy,
            ago: call.ago + (call.ms ? 1 : 0),
          },
        ]
      : []),
    ...(call.state !== "denied" && call.state !== "asked"
      ? [
          {
            title: "Call sent",
            text: `${connectors[call.connector].name} · ${call.source} · ${call.mode}`,
            ago: call.ago,
          },
        ]
      : []),
    ...(call.state !== "asked"
      ? [
          {
            title: stateLabels[call.state],
            text:
              call.result ?? "The connector returned a successful response.",
            ago: call.ago,
          },
        ]
      : []),
  ];
  return (
    <main className="activity detail">
      <section className={`verdict ${call.state}`}>
        <div className="verdict-meta">
          <ConnectorTile id={call.connector} />
          <strong>{connectors[call.connector].name}</strong>
          <Outcome call={call} />
          <span>{time.format(event)} ET</span>
        </div>
        <h1>{approval ? `Approval for: ${call.title}` : call.title}</h1>
        <div className="verdict-meta">
          <Provider id={call.agent} label />
          <a href={taskHref(call.task)}>{call.task}</a>
          <code>{call.tool}</code>
        </div>
      </section>
      <div className="operations detail-grid">
        <div className="call-story">
          <section className="record">
            <h2>Result</h2>
            {call.error && <p>{call.error}</p>}
            <p className="result-code">
              {call.result ??
                (call.state === "asked"
                  ? "Waiting for an approval decision. The call has not run."
                  : stateLabels[call.state])}
            </p>
            {call.next && (
              <Button size="sm" href={call.next.href} iconEnd="arrow-right">
                {call.next.title}
              </Button>
            )}
          </section>
          <section className="record">
            <h2>Call lifecycle</h2>
            <ol className="lifecycle">
              {lifecycle.map((item, index) => (
                <li
                  key={item.title}
                  className={index === lifecycle.length - 1 ? call.state : ""}
                >
                  <time dateTime={stamp(item.ago).toISOString()}>
                    {time.format(stamp(item.ago))}
                  </time>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section className="record">
            <h2>Recorded inputs</h2>
            <dl>
              {(
                call.inputs ?? [
                  ["Target", call.target],
                  ["Task", call.task],
                ]
              ).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <aside className="rail detail-rail">
          <section className="rail-panel facts">
            <h2>Call context</h2>
            <dl>
              <div>
                <dt>Permission</dt>
                <dd>{call.mode}</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>{call.source}</dd>
              </div>
              {call.ms && (
                <div>
                  <dt>Duration</dt>
                  <dd>
                    <Duration ms={call.ms} />
                  </dd>
                </div>
              )}
              <div>
                <dt>Target</dt>
                <dd>{call.target}</dd>
              </div>
              <div>
                <dt>Task</dt>
                <dd>
                  <a href={taskHref(call.task)}>{call.task}</a>
                </dd>
              </div>
              <div>
                <dt>Agent</dt>
                <dd>
                  <a href={`/?agent=${call.agent}`}>
                    <Provider id={call.agent} label />
                  </a>
                </dd>
              </div>
              {"model" in agents[call.agent] && (
                <div>
                  <dt>Model</dt>
                  <dd>
                    <Provider id={call.agent} />
                    {(agents[call.agent] as { model: string }).model}
                  </dd>
                </div>
              )}
              {call.mode === "Ask" && !approval && (
                <div>
                  <dt>Approval</dt>
                  <dd>
                    <a href={href(`/approvals/${call.id}`)}>View decision</a>
                  </dd>
                </div>
              )}
            </dl>
          </section>
          <section className="rail-panel recent">
            <h2>Recent calls from {agents[call.agent].name}</h2>
            <ul>
              {recent.map((other) => (
                <li key={other.id}>
                  <a href={href(`/calls/${other.id}`)}>
                    <span>{other.title}</span>
                    <Relative ago={other.ago} />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}

function Burst({ list }: { list: Call[] }) {
  const first = list[0];
  const last = list[list.length - 1];
  if (!first || !last) return null;
  return (
    <main className="activity">
      <div className="verdict">
        <div className="verdict-meta">
          <Provider id={first.agent} label />
          <a href={taskHref(first.task)}>{first.task}</a>
        </div>
        <h1>{list.length} reads on queue routing CI</h1>
        <div className="verdict-meta">
          {last.ago - first.ago} minutes <code>{first.tool}</code>
        </div>
      </div>
      <Ledger list={list} group={false} />
    </main>
  );
}

export function Sketch() {
  const [, route, id] = location.pathname.split("/");
  const call =
    route === "calls" || route === "approvals"
      ? calls.find((call) => call.id === id)
      : undefined;
  const burst =
    route === "bursts"
      ? calls.filter((call) => call.burst === id && call.state === "ok")
      : [];
  const back = call || burst.length;
  return (
    <div className="sketch">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            active="/activity"
            account={
              <span className="ls-ws">
                <img src="/mark.svg" width="20" height="20" alt="" />
                Agent Tools <Icon name="chevron-down" size={12} />
              </span>
            }
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: [
                ...modules,
                ...(title
                  ? []
                  : [{ path: "/usage", icon: "clock", label: "Usage" }]),
              ].map(({ path, icon, label }) => ({
                id: path,
                icon,
                label,
                href: path === "/activity" ? "/" : undefined,
                trail: path === "/approvals" && (
                  <CountBadge count={waiting} label="waiting" />
                ),
              })),
            }))}
          />
        }
        header={
          back ? (
            <PageHeader
              breadcrumb={<BackLink href={href("/")}>Activity</BackLink>}
            />
          ) : (
            <PageHeader title="Activity" />
          )
        }
      >
        {call ? (
          <Detail call={call} approval={route === "approvals"} />
        ) : burst.length ? (
          <Burst list={burst} />
        ) : (
          <Activity />
        )}
      </AppShell>
      <div className="phone-tabs">
        <BottomTabBar
          active="/activity"
          items={[
            ...TABS.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? waiting : 0,
            })),
            { id: "more", icon: "menu", label: "More" },
          ]}
        />
      </div>
    </div>
  );
}
