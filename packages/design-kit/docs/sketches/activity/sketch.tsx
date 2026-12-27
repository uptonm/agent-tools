import { useState } from "react";
import type * as DesignKit from "../../../attributes";
import * as builtKit from "../../../built/kit";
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

const {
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
  IconButton,
  PageHeader,
  SearchField,
  Select,
  Sidebar,
  SkeletonRows,
  Tabs,
} = builtKit as typeof DesignKit;

const approvals = { path: "/approvals", icon: "inbox", label: "Approvals" };
const activity = { path: "/activity", icon: "activity", label: "Activity" };
const tasks = { path: "/tasks", icon: "checklist", label: "Tasks" };
const agentNav = { path: "/agents", icon: "bot", label: "Agents" };
const bottomTabs = [approvals, tasks, agentNav, activity];
const sections = [
  {
    modules: [
      approvals,
      activity,
      { path: "/usage", icon: "clock", label: "Usage" },
    ],
  },
  {
    title: "Workspace",
    modules: [
      tasks,
      { path: "/specs", icon: "file", label: "Specs" },
      { path: "/connectors", icon: "grid", label: "Connectors" },
      agentNav,
    ],
  },
  {
    title: "Infrastructure",
    modules: [
      { path: "/home-connection", icon: "home", label: "Home Connection" },
      { path: "/machines", icon: "laptop", label: "Machines" },
    ],
  },
];

const params = new URLSearchParams(location.search);
const longestCall = Math.max(...calls.map((call) => call.ms ?? 0));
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
      <span
        className="duration-track"
        aria-hidden="true"
        title={`Scale: 0 to ${duration(longestCall)}`}
      >
        <span style={{ width: `${(ms / longestCall) * 100}%` }} />
      </span>
      {duration(ms)}
    </span>
  );
}

function Summary({ list }: { list: Call[] }) {
  const writes = list.filter((call) => call.write).length;
  const approvals = list.filter((call) => call.mode === "Ask");
  const failed = list.filter((call) => call.state === "failed").length;
  const waiting = list.filter((call) => call.state === "asked").length;
  const open = list.filter((call) => matches(call, "running")).length;
  return (
    <section className="summary" aria-label="Activity totals">
      <div className="summary-attention">
        <div>
          <strong className="danger-text">{failed}</strong>
          <span>Failed</span>
        </div>
        <div>
          <strong className="approval-text">{waiting}</strong>
          <span>Awaiting approval</span>
        </div>
        <div>
          <strong className="open-text">{open}</strong>
          <span>Open calls</span>
        </div>
      </div>
      <div className="summary-context">
        <strong>
          {list.length} calls {list.length > 0 && <span>· Dec 25–26 ET</span>}
        </strong>
        <span>
          {list.length - writes} reads / {writes} writes
        </span>
        <span>
          {approvals.length} approval requests ·{" "}
          {approvals.filter((call) => call.answeredBy).length} answered ·{" "}
          {approvals.filter((call) => call.state === "denied").length} denied
        </span>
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
          {(grouped || call.state !== "ok" || call.answeredBy) && (
            <span className="row-outcome">
              {grouped ? (
                <Badge>{span} min burst</Badge>
              ) : (
                <Outcome call={call} />
              )}
              {call.answeredBy && (
                <span className="answerer">Answered by {call.answeredBy}</span>
              )}
            </span>
          )}
        </div>
        <div className="row-meta">
          <a className="task-reference" href={taskHref(call.task)}>
            {call.task}
          </a>
          <span className="tool-cell">
            <code>
              {call.tool.split("_").map((part, index, words) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Segments of a tool identifier stay in order.
                <span key={`${part}-${index}`}>
                  {part}
                  {index < words.length - 1 && (
                    <>
                      _<wbr />
                    </>
                  )}
                </span>
              ))}
            </code>
          </span>
          <span className="target">{call.target}</span>
          <span className="permission">
            <span>{call.source}</span>{" "}
            <span className={call.mode === "Allow" ? "allow-mode" : undefined}>
              {call.mode}
            </span>
          </span>
          <span className="duration-cell">
            {!grouped && <Duration ms={call.ms} />}
          </span>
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

function Share({ count, total }: { count: number; total: number }) {
  const portion = total ? count / total : 0;
  return (
    <span
      className="share"
      title={`${Math.round(portion * 100)}% of matching calls`}
    >
      <span className="share-track" aria-hidden="true">
        <span style={{ width: `${portion * 100}%` }} />
      </span>
      <strong>{count}</strong>
    </span>
  );
}

const attentionAction = {
  asked: "Review production promotion",
  failed: "Open the failed merge",
  running: "Check reviewer startup",
  unknown: "Verify the review alias",
};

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
                  <span className="rail-action">
                    {
                      attentionAction[
                        call.state as keyof typeof attentionAction
                      ]
                    }{" "}
                    <Icon name="arrow-right" size={12} />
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
        <h2>
          By agent <span>{list.length} matching</span>
        </h2>
        <ul className="breakdown">
          {byAgent.map(([id, items]) => (
            <li key={id}>
              <Button variant="ghost" onClick={() => onAgent(id)}>
                <Provider id={id as Agent} label />
                <Share count={items?.length ?? 0} total={list.length} />
              </Button>
            </li>
          ))}
        </ul>
      </section>
      <section className="rail-panel">
        <h2>
          By connector <span>{list.length} matching</span>
        </h2>
        <ul className="breakdown">
          {byConnector.map(([id, items]) => (
            <li key={id}>
              <Button variant="ghost" onClick={() => onConnector(id)}>
                <ConnectorTile id={id as Connector} />
                <span>{connectors[id as Connector].name}</span>
                <Share count={items?.length ?? 0} total={list.length} />
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

function Activity({ records }: { records: Call[] }) {
  const [filter, setFilter] = useState(params.get("filter") ?? "all");
  const [agent, setAgent] = useState(params.get("agent") ?? "all");
  const [connector, setConnector] = useState(params.get("connector") ?? "all");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [source, setSource] = useState(params.get("via") ?? "all");
  const [sheet, setSheet] = useState<"filters" | "breakdown">();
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
  const sourceCalls = records.filter(
    (call) => source === "all" || call.source.toLowerCase() === source,
  );
  const searched = sourceCalls.filter((call) =>
    `${call.title} ${call.task} ${call.target} ${call.tool} ${agents[call.agent].name}`
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  const base = searched.filter(
    (call) =>
      (agent === "all" || call.agent === agent) &&
      (connector === "all" || call.connector === connector),
  );
  const list = base.filter((call) => matches(call, filter));
  const agentOptions = searched.filter(
    (call) =>
      (connector === "all" || call.connector === connector) &&
      matches(call, filter),
  );
  const connectorOptions = searched.filter(
    (call) =>
      (agent === "all" || call.agent === agent) && matches(call, filter),
  );
  const facets = (
    <div className="facets">
      <div>
        <Select
          value={agent}
          onChange={pickAgent}
          options={[
            { value: "all", label: `Agent · ${agentOptions.length}` },
            ...Object.entries(agents).map(([value, { name }]) => ({
              value,
              label: `${name} · ${agentOptions.filter((call) => call.agent === value).length}`,
            })),
          ]}
        />
      </div>
      <div>
        <Select
          value={connector}
          onChange={pickConnector}
          options={[
            { value: "all", label: `Connector · ${connectorOptions.length}` },
            ...Object.entries(connectors).map(([value, { name }]) => ({
              value,
              label: `${name} · ${connectorOptions.filter((call) => call.connector === value).length}`,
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
  const filtered =
    filter !== "all" ||
    agent !== "all" ||
    connector !== "all" ||
    source !== "all";
  const noRecords = records.length === 0 && !query.trim() && !filtered;
  const rail = (
    <Rail
      list={list}
      onAgent={(value) => {
        pickAgent(value);
        setSheet(undefined);
      }}
      onConnector={(value) => {
        pickConnector(value);
        setSheet(undefined);
      }}
    />
  );
  return (
    <main className="activity">
      <Summary list={records} />
      <div className="operations">
        <section className="ledger-zone" aria-labelledby="ledger-title">
          <h1 id="ledger-title" className="ls-sr">
            Call ledger
          </h1>
          <div className="search-bar">
            <div className="desktop-tabs">
              <Tabs
                label="Call type"
                value={filter}
                onChange={pickFilter}
                items={tabItems}
              />
            </div>
            <SearchField
              placeholder="Search calls"
              value={query}
              onChange={(value) => {
                setQuery(value);
                change("q", value);
              }}
            />
            <div className="desktop-facets">{facets}</div>
            <div className="mobile-tools">
              <Button
                size="touch"
                icon="sliders"
                onClick={() => setSheet("filters")}
              >
                Filters
                {filtered ? " · On" : ""}
              </Button>
              {list.length > 0 && (
                <IconButton
                  icon="panel"
                  label="Activity breakdown"
                  size="touch"
                  variant="secondary"
                  onClick={() => setSheet("breakdown")}
                />
              )}
            </div>
          </div>
          {list.length !== records.length && (
            <p className="ledger-count">
              {list.length} matching of {records.length} calls
            </p>
          )}
          {list.length ? (
            <Ledger list={list} />
          ) : (
            <EmptyState
              icon="activity"
              title={noRecords ? "No calls yet" : "No matching calls"}
            >
              {noRecords
                ? "What agents and machines do with your tools is listed here."
                : "Try a different search or filter."}
            </EmptyState>
          )}
        </section>
        {list.length > 0 && rail}
      </div>
      {sheet === "filters" && (
        <BottomSheet
          open
          title="Filter activity"
          onClose={() => setSheet(undefined)}
          footer={
            <Button size="touch" onClick={() => setSheet(undefined)}>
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
          <div className="facets">
            <Select
              value={source}
              onChange={(value) => {
                setSource(value);
                change("via", value);
              }}
              options={[
                { value: "all", label: "All sources" },
                { value: "mcp", label: "MCP" },
                { value: "cli", label: "CLI" },
              ]}
            />
          </div>
        </BottomSheet>
      )}
      {sheet === "breakdown" && (
        <BottomSheet
          open
          title="Activity breakdown"
          onClose={() => setSheet(undefined)}
        >
          {rail}
        </BottomSheet>
      )}
    </main>
  );
}

function Detail({ call, approval }: { call: Call; approval: boolean }) {
  const event = stamp(call.ago);
  const recent = calls
    .filter((other) => other.agent === call.agent && other.id !== call.id)
    .slice(0, 6);
  const actor = agents[call.agent];
  const sent = call.state !== "denied" && call.state !== "asked";
  const approvalAt = call.answeredBy && sent ? -60_000 : 0;
  const lifecycle = [
    ...(call.mode === "Ask"
      ? [
          {
            title: "Approval requested",
            text: `${actor.name} requested permission for this change.`,
            offset: call.answeredBy ? -120_000 : 0,
          },
        ]
      : []),
    ...(call.answeredBy
      ? [
          {
            title: call.state === "denied" ? "Denied" : "Approved",
            text: call.answeredBy,
            offset: approvalAt,
          },
        ]
      : []),
    ...(sent
      ? [
          {
            title: "Call sent",
            text: `${connectors[call.connector].name} · ${call.source} · ${call.mode}`,
            offset: 0,
          },
        ]
      : []),
    ...(sent && call.state !== "running"
      ? [
          {
            title: stateLabels[call.state],
            text:
              call.result ?? "The connector returned a successful response.",
            offset: call.ms ?? 0,
          },
        ]
      : []),
  ];
  const inputs = call.inputs ?? [
    ["Target", call.target],
    ["Task", call.task],
  ];
  return (
    <main className="activity detail">
      <section className="detail-header">
        <div className="detail-lead">
          <div className="verdict-meta">
            <ConnectorTile id={call.connector} />
            <strong>{connectors[call.connector].name}</strong>
            <Outcome call={call} />
            <span>{time.format(event)} ET</span>
          </div>
          <h1>{approval ? `Approval for: ${call.title}` : call.title}</h1>
        </div>
        {call.next && (
          <Button
            className="next-action"
            size="sm"
            href={call.next.href}
            iconEnd="arrow-right"
          >
            {call.next.title}
          </Button>
        )}
        {(call.error || call.state === "asked" || call.state === "denied") && (
          <p className="verdict-note">
            {call.error ??
              call.result ??
              "Waiting for a decision. The call has not run."}
          </p>
        )}
        <div className="detail-facts">
          <a href={`/?agent=${call.agent}`}>
            <Provider id={call.agent} label />
          </a>
          {"model" in actor && (
            <span className="model">
              <Provider id={call.agent} />
              {actor.model}
            </span>
          )}
          <a href={taskHref(call.task)}>{call.task}</a>
          <code>{call.tool}</code>
          <span>
            {call.source} · {call.mode}
          </span>
          {call.ms && <Duration ms={call.ms} />}
          {call.mode === "Ask" && !approval && (
            <a href={href(`/approvals/${call.id}`)}>Approval record</a>
          )}
        </div>
      </section>
      <div className="detail-grid">
        <section className="record">
          <h2>Call lifecycle</h2>
          <ol className="lifecycle">
            {lifecycle.map((item, index) => {
              const previous = lifecycle[index - 1];
              const at = new Date(event.getTime() + item.offset);
              const delta = previous ? item.offset - previous.offset : 0;
              return (
                <li
                  key={item.title}
                  className={index === lifecycle.length - 1 ? call.state : ""}
                >
                  <div className="event-time">
                    <time dateTime={at.toISOString()}>{time.format(at)}</time>
                    {delta > 0 && (
                      <span>
                        +
                        {delta >= 60_000
                          ? `${delta / 60_000} min`
                          : duration(delta)}
                      </span>
                    )}
                  </div>
                  <div className="event-body">
                    <strong>{item.title}</strong>
                    <p>{item.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <section className="record input-record">
          <h2>Recorded inputs</h2>
          <dl>
            {inputs.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <code>{value}</code>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="rail-panel recent">
          <h2>Recent calls from {actor.name}</h2>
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
            sections={sections.map(({ title, modules }) => ({
              title,
              items: modules.map(({ path, icon, label }) => ({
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
        ) : params.get("state") === "loading" ? (
          <main className="activity">
            <div className="ledger loading" role="status" aria-busy="true">
              <span className="ls-sr">Loading activity…</span>
              <SkeletonRows rows={5} />
            </div>
          </main>
        ) : (
          <Activity records={params.get("state") === "empty" ? [] : calls} />
        )}
      </AppShell>
      <div className="phone-tabs">
        <BottomTabBar
          active="/activity"
          items={[
            ...bottomTabs.map(({ path, icon, label }) => ({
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
