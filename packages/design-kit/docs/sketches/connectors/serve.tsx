import { createRequire } from "node:module";
import type { ReactNode } from "react";
import type * as DesignKit from "../../../attributes";
import * as builtKit from "../../../built/kit";

const {
  AppIconTile,
  AppShell,
  BottomTabBar,
  Button,
  Card,
  CountBadge,
  EmptyState,
  Icon,
  ListRow,
  PageHeader,
  SearchField,
  Sidebar,
  SkeletonRows,
  StatusIndicator,
} = builtKit as typeof DesignKit;

const approvals = { label: "Approvals", path: "/approvals", icon: "inbox" };
const activityPage = { label: "Activity", path: "/activity", icon: "activity" };
const tasks = { label: "Tasks", path: "/tasks", icon: "checklist" };
const agents = { label: "Agents", path: "/agents", icon: "bot" };
const tabs = [approvals, tasks, agents, activityPage];
const sections = [
  {
    modules: [
      approvals,
      activityPage,
      { label: "Usage", path: "/usage", icon: "clock" },
    ],
  },
  {
    title: "Workspace",
    modules: [
      tasks,
      { label: "Specs", path: "/specs", icon: "file" },
      { label: "Connectors", path: "/connectors", icon: "grid" },
      agents,
    ],
  },
  {
    title: "Infrastructure",
    modules: [
      { label: "Home Connection", path: "/home-connection", icon: "home" },
      { label: "Machines", path: "/machines", icon: "laptop" },
    ],
  },
];

type Connection = {
  service: string;
  label: string;
  account: string;
  agents: string[];
  queueOnly?: boolean;
  lastUsed?: string;
} & (
  | { state: "working" | "waiting" }
  | { state: "reauthorize"; missing: string[] }
);

const hosted: Connection[] = [
  {
    service: "github",
    label: "GitHub",
    account: "uptonm",
    agents: ["Claude", "Codex", "Reviewer", "Release", "Docs", "Home"],
    lastUsed: "4 min ago",
    state: "reauthorize",
    missing: ["Actions · read and write", "Deployments · read"],
  },
  {
    service: "linear",
    label: "Linear",
    account: "Uptonm",
    agents: ["Claude", "Codex", "Reviewer", "Release", "Docs", "Home"],
    lastUsed: "2 min ago",
    state: "working",
  },
  {
    service: "google",
    label: "Google",
    account: "mike@example.com",
    agents: ["Claude", "Codex", "Docs"],
    lastUsed: "18 min ago",
    state: "working",
  },
  {
    service: "vercel",
    label: "Vercel",
    account: "uptonm",
    agents: ["Claude", "Codex", "Reviewer", "Release"],
    lastUsed: "1 hour ago",
    state: "working",
  },
  {
    service: "t3-code",
    label: "T3 Code",
    account: "Mike’s workstation",
    agents: [],
    queueOnly: true,
    state: "working",
  },
  {
    service: "spotify",
    label: "Spotify",
    account: "Mike",
    agents: ["Claude"],
    lastUsed: "Yesterday",
    state: "working",
  },
  {
    service: "cloudflare",
    label: "Cloudflare",
    account: "uptonm",
    agents: ["Claude", "Codex", "Release"],
    lastUsed: "42 min ago",
    state: "working",
  },
  {
    service: "discord",
    label: "Discord",
    account: "Workshop",
    agents: ["Claude", "Docs"],
    lastUsed: "3 hours ago",
    state: "working",
  },
];

const local: Connection[] = [
  {
    service: "assistant",
    label: "Home Assistant",
    account: "—",
    agents: ["Claude", "Home"],
    lastUsed: "27 min ago",
    state: "waiting",
  },
  {
    service: "protect",
    label: "UniFi Protect",
    account: "—",
    agents: [],
    lastUsed: "Not lately",
    state: "waiting",
  },
  {
    service: "unifi",
    label: "UniFi",
    account: "—",
    agents: ["Home"],
    lastUsed: "Today",
    state: "waiting",
  },
  {
    service: "sonos",
    label: "Sonos",
    account: "—",
    agents: ["Claude", "Home"],
    lastUsed: "Yesterday",
    state: "waiting",
  },
  {
    service: "beszel",
    label: "Beszel",
    account: "—",
    agents: ["Home", "Release"],
    lastUsed: "35 min ago",
    state: "waiting",
  },
  {
    service: "uptime-kuma",
    label: "Uptime Kuma",
    account: "—",
    agents: ["Home", "Release"],
    lastUsed: "35 min ago",
    state: "waiting",
  },
];

function Logo({ entry, size = 24 }: { entry: Connection; size?: number }) {
  return (
    <span className="logo" aria-hidden="true">
      <AppIconTile
        name={entry.label}
        src={`/logos/${entry.service}.svg`}
        size={size}
      />
    </span>
  );
}

function State({
  entry,
  disconnected = false,
}: {
  entry: Connection;
  disconnected?: boolean;
}) {
  if (!disconnected && entry.state === "working") {
    return <span className="state quiet-state">Working</span>;
  }
  return (
    <span
      className="state chip status-chip"
      data-tone={disconnected ? "neutral" : entry.state}
    >
      {disconnected
        ? "Not connected"
        : entry.state === "reauthorize"
          ? "Needs reauthorization"
          : "Waiting"}
    </span>
  );
}

function Missing({ permissions }: { permissions: string[] }) {
  return (
    <div className="missing">
      <span>Missing permissions</span>
      {permissions.map((permission) => (
        <span className="chip" data-tone="reauthorize" key={permission}>
          {permission}
        </span>
      ))}
    </div>
  );
}

const grants = [
  {
    name: "Actions",
    level: "Read and write",
    tools: ["Run a workflow", "Rerun a workflow"],
    missing: true,
  },
  {
    name: "Deployments",
    level: "Read",
    tools: ["List deployments"],
    missing: true,
  },
  {
    name: "Repository contents",
    level: "Read",
    tools: ["List repositories", "Get repository file"],
    missing: false,
  },
  {
    name: "Pull requests",
    level: "Read and write",
    tools: ["Get pull request", "Comment on pull request"],
    missing: false,
  },
] as const;

const affected = [
  { name: "Release", blocked: "Run and rerun workflows" },
  { name: "Codex", blocked: "List deployments" },
];
const calls = [
  {
    name: "Release",
    tool: "Run a workflow",
    time: "1 min ago",
    error: "Actions grant missing",
  },
  {
    name: "Codex",
    tool: "List deployments",
    time: "3 min ago",
    error: "Deployments grant missing",
  },
  { name: "Reviewer", tool: "Get pull request", time: "4 min ago" },
  { name: "Claude", tool: "Get repository file", time: "11 min ago" },
];
const roleIcons: Record<string, string> = {
  Reviewer: "shield",
  Release: "package",
  Docs: "file",
  Home: "home",
};
const callsToday: Record<string, number> = {
  linear: 48,
  google: 19,
  vercel: 12,
  "t3-code": 36,
  spotify: 0,
  cloudflare: 8,
  discord: 3,
};
const verifiedGrants: Record<string, number> = {
  linear: 2,
  google: 4,
  vercel: 3,
  spotify: 4,
  cloudflare: 4,
  discord: 2,
};
const working = hosted.filter((entry) => entry.state === "working");
const github = hosted.find((entry) => entry.state === "reauthorize");

function AgentMarks({ names }: { names: readonly string[] }) {
  return (
    <span className="marks" role="img" aria-label={names.join(", ")}>
      {names.map((name) => (
        <span key={name} title={name} data-agent={name}>
          {name === "Claude" || name === "Codex" ? (
            <img
              src={`/harnesses/${name.toLowerCase()}.svg`}
              alt=""
              width="13"
              height="13"
            />
          ) : (
            <Icon name={roleIcons[name] ?? "bot"} size={12} />
          )}
        </span>
      ))}
    </span>
  );
}

function Coverage({ total, missing = 0 }: { total: number; missing?: number }) {
  const granted = total - missing;
  return (
    <span
      className="coverage"
      role="img"
      aria-label={`${granted} of ${total} required grants verified`}
    >
      <span
        className="grant-meter"
        aria-hidden="true"
        data-missing={missing > 0}
      >
        <i style={{ width: `${(granted / total) * 100}%` }} />
      </span>
      <span aria-hidden="true">
        {granted}/{total}
      </span>
    </span>
  );
}

function searchable(entry: Connection) {
  return `${entry.label} ${entry.account} ${entry.agents.join(" ")} ${entry.queueOnly ? "queue" : ""}`;
}

function Row({ entry }: { entry: Connection }) {
  const count = verifiedGrants[entry.service];
  const today = callsToday[entry.service];
  return (
    <li className="connection" data-search={searchable(entry)}>
      <div className="row-name">
        <Logo entry={entry} />
        <a className="row-link" href={`/connectors/${entry.service}`}>
          {entry.label}
        </a>
        <span className="account">
          {entry.account === "—" ? "" : entry.account}
        </span>
      </div>
      <span className="agent-access">
        {entry.queueOnly ? (
          "Queue only"
        ) : entry.agents.length ? (
          <AgentMarks names={entry.agents} />
        ) : (
          "No agents"
        )}
      </span>
      <span className="row-coverage">
        {count ? (
          <Coverage total={count} />
        ) : entry.queueOnly ? (
          "Managed"
        ) : (
          "Unchecked"
        )}
      </span>
      <span className="call-count">
        {today ?? "—"}
        {today !== undefined && (
          <span className="calls-label">
            {today === 1 ? " call today" : " calls today"}
          </span>
        )}
      </span>
      <span className="last-used">{entry.lastUsed ?? "—"}</span>
      <span className="row-arrow">
        <Icon name="chevron-right" size={13} />
      </span>
    </li>
  );
}

function HealthStrip() {
  return (
    <section className="health" aria-label="Connection health">
      <div className="health-numbers">
        <span>
          <strong>
            {working.length} of {hosted.length}
          </strong>{" "}
          hosted working
        </span>
        <span>
          <i className="health-key repair-key" />1 needs reauthorization
        </span>
        <span>
          <i className="health-key home-key" />
          {local.length} waiting on Home Connection
        </span>
        <span className="checked">Checked just now</span>
      </div>
      <nav className="health-track" aria-label="Connector status by service">
        {[
          ...working,
          ...hosted.filter((entry) => entry.state === "reauthorize"),
          ...local,
        ].map((entry) => {
          const state =
            entry.state === "working"
              ? "Working"
              : entry.state === "waiting"
                ? "Waiting on Home Connection"
                : "Needs reauthorization";
          const label = `${entry.label} · ${state}`;
          return (
            <a
              key={entry.service}
              data-state={entry.state}
              href={
                entry.state === "waiting"
                  ? "/home-connection"
                  : `/connectors/${entry.service}`
              }
              title={label}
            >
              <span className="sr-only">{label}</span>
            </a>
          );
        })}
      </nav>
    </section>
  );
}

function ConnectorList() {
  return (
    <section className="content" aria-label="Connected services">
      <section
        className="attention"
        data-search-group
        aria-labelledby="attention-title"
      >
        <header className="section-heading">
          <h2 id="attention-title">Needs you</h2>
          <span>2 issues</span>
        </header>
        <div className="incidents">
          {github?.state === "reauthorize" && (
            <article
              className="incident repair"
              data-search={`${searchable(github)} ${github.missing.join(" ")} needs reauthorization`}
            >
              <header>
                <Logo entry={github} size={32} />
                <div>
                  <h2>
                    <a href="/connectors/github">GitHub</a>
                  </h2>
                  <p className="incident-state">
                    <span className="chip status-chip" data-tone="reauthorize">
                      Needs reauthorization
                    </span>
                  </p>
                </div>
                <Coverage total={grants.length} missing={2} />
              </header>
              <Missing permissions={github.missing} />
              <p className="incident-impact">
                <strong>3 tools blocked</strong>
                <span>2 agents affected</span>
                <AgentMarks names={affected.map(({ name }) => name)} />
              </p>
              <footer>
                <Button
                  href="/connectors/github#permissions"
                  size="sm"
                  variant="primary"
                >
                  Reauthorize
                </Button>
                <span>Last blocked call · 1 min ago</span>
              </footer>
            </article>
          )}
          <article
            className="incident home"
            data-search={`Home Connection ${local.map(searchable).join(" ")}`}
          >
            <header>
              <span className="home-mark">
                <Icon name="home" size={18} />
              </span>
              <div>
                <h2>
                  <a className="incident-link" href="/home-connection">
                    Home Connection
                  </a>
                </h2>
                <p className="incident-state">
                  <span className="chip status-chip" data-tone="waiting">
                    Offline
                  </span>
                  <span>Last seen 25 min ago</span>
                </p>
              </div>
            </header>
            <div className="home-waiting">
              <strong>6 connectors waiting</strong>
              <span
                className="home-logos"
                role="img"
                aria-label={local.map(({ label }) => label).join(", ")}
              >
                {local.map((entry) => (
                  <span key={entry.service} title={entry.label}>
                    <Logo entry={entry} size={19} />
                  </span>
                ))}
              </span>
            </div>
            <footer>
              <Button href="/home-connection" size="sm">
                View connection
                <Icon name="chevron-right" size={12} />
              </Button>
            </footer>
          </article>
        </div>
      </section>
      <div className="overview">
        <HealthStrip />
        <search className="connector-search" aria-label="Connected services">
          <SearchField
            id="connector-search"
            placeholder="Search connectors"
            kbd="/"
          />
          <label className="sr-only" htmlFor="connector-search">
            Search connectors
          </label>
          <span className="sr-only" role="status" id="search-status" />
        </search>
      </div>
      <p className="no-results" hidden>
        No connectors match your search.
      </p>
      <section
        className="working"
        data-search-group
        aria-labelledby="working-title"
      >
        <header className="section-heading">
          <h2 id="working-title">Working</h2>
          <span>{working.length} hosted connectors</span>
        </header>
        <div className="column-head desktop-only" aria-hidden="true">
          <span>Connector</span>
          <span>Who can use it</span>
          <span>Required grants</span>
          <span>Calls today</span>
          <span>Last success</span>
        </div>
        <ul className="rows">
          {working.map((entry) => (
            <Row key={entry.service} entry={entry} />
          ))}
        </ul>
      </section>
      <RecentActivity />
    </section>
  );
}

type OverviewState = "full" | "empty" | "loading";

function Overview({ state }: { state: OverviewState }) {
  if (state === "full") return <ConnectorList />;
  return (
    <section className="content overview-state" aria-label="Connected services">
      {state === "loading" ? (
        <div role="status">
          <span className="sr-only">Loading…</span>
          <SkeletonRows rows={5} />
        </div>
      ) : (
        <EmptyState
          icon="grid"
          title="Nothing connected yet"
          actions={
            <Button
              href="/connectors/add?state=empty"
              variant="primary"
              icon="plus"
            >
              Add a connector
            </Button>
          }
        >
          Connect a service, and your agents can use it.
        </EmptyState>
      )}
    </section>
  );
}

const catalog = [
  {
    title: "Work",
    entries: {
      github: "Repos, pull requests and issues.",
      linear: "Issues, projects and comments.",
      google: "Gmail, Calendar and Drive.",
      discord: "Read and post in your server.",
      "t3-code": "Starts agents on your machine.",
    },
  },
  {
    title: "Infrastructure",
    entries: {
      cloudflare: "DNS, tunnels and access.",
      vercel: "Projects, deploys and logs.",
      unifi: "Network, clients and Wi-Fi.",
      beszel: "Server health and alerts.",
      "uptime-kuma": "Monitors and uptime.",
    },
  },
  {
    title: "Home and media",
    entries: {
      assistant: "Lights, climate and automations.",
      protect: "Cameras, events and the alarm.",
      sonos: "Rooms, queue and volume.",
      spotify: "Music, playlists and playback.",
    },
  },
];

const connectors = [...hosted, ...local];

function Catalog({ empty }: { empty: boolean }) {
  return (
    <section className="content catalog" aria-label="Available services">
      <header className="catalog-heading">
        <h1>Add a connector</h1>
        <search className="connector-search" aria-label="Available services">
          <SearchField
            id="connector-search"
            placeholder="Search connectors"
            kbd="/"
          />
          <label className="sr-only" htmlFor="connector-search">
            Search connectors
          </label>
          <span className="sr-only" role="status" id="search-status" />
        </search>
      </header>
      <p className="no-results" hidden>
        No connector is about that.
      </p>
      {catalog.map(({ title, entries }) => (
        <section key={title} data-search-group>
          <Card flush>
            <header className="section-heading">
              <h2>{title}</h2>
            </header>
            <ul className="rows">
              {Object.entries(entries).map(([service, description]) => {
                const entry = connectors.find(
                  (candidate) => candidate.service === service,
                );
                if (!entry) return null;
                return (
                  <li
                    key={service}
                    data-search={`${entry.label} ${description} ${title}`}
                  >
                    <ListRow
                      href={`/connectors/${service}${empty ? "?disconnected=1" : ""}`}
                      lead={<Logo entry={entry} size={30} />}
                      title={
                        <span className="catalog-name">
                          {entry.label}
                          {entry.state === "waiting" && (
                            <Icon
                              name="home"
                              size={14}
                              label="Needs Home Connection"
                            />
                          )}
                        </span>
                      }
                      subtitle={description}
                      trail={
                        empty ? (
                          <Icon name="plus" size={16} />
                        ) : (
                          <StatusIndicator tone="success">
                            Connected
                          </StatusIndicator>
                        )
                      }
                    />
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      ))}
    </section>
  );
}

const activity = [
  {
    service: "github",
    label: "GitHub",
    event: "Run a workflow",
    actor: "Release",
    state: "Actions grant missing",
    time: "1 min ago",
    tone: "reauthorize",
  },
  {
    service: "linear",
    label: "Linear",
    event: "List issues",
    actor: "Claude",
    state: "Succeeded",
    time: "2 min ago",
    tone: "normal",
  },
  {
    service: "github",
    label: "GitHub",
    event: "List deployments",
    actor: "Codex",
    state: "Deployments grant missing",
    time: "3 min ago",
    tone: "reauthorize",
  },
  {
    service: "assistant",
    label: "Home Assistant",
    event: "Get device state",
    actor: "Home",
    state: "Home Connection offline",
    time: "5 min ago",
    tone: "waiting",
  },
];

function RecentActivity() {
  return (
    <section className="detail-card recent" aria-labelledby="recent-title">
      <header className="section-heading">
        <h2 id="recent-title">Recent connector activity</h2>
        <a href="https://tools.uptonm.dev/activity">
          View activity <Icon name="chevron-right" size={12} />
        </a>
      </header>
      <ol className="activity-rows">
        {activity.map((item) => (
          <li key={item.event} data-tone={item.tone}>
            <span className="activity-source">
              <AgentMarks names={[item.actor]} />
              <a href={`/connectors/${item.service}`}>{item.label}</a>
            </span>
            <span>{item.event}</span>
            <span className="activity-state">{item.state}</span>
            <time>{item.time}</time>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HomeDetail() {
  return (
    <section className="content detail" aria-label="Home Connection details">
      <header className="detail-title">
        <span className="home-mark">
          <Icon name="home" size={18} />
        </span>
        <div>
          <h1>Home Connection</h1>
          <p className="incident-state">
            <span className="chip status-chip" data-tone="waiting">
              Offline
            </span>
            <span>Last seen 25 min ago</span>
          </p>
        </div>
      </header>
      <section className="detail-card">
        <header className="section-heading">
          <h2>Waiting on this connection</h2>
          <span>{local.length} local connectors</span>
        </header>
        <ul className="rows local-rows">
          {local.map((entry) => (
            <Row key={entry.service} entry={entry} />
          ))}
        </ul>
      </section>
    </section>
  );
}

function ConnectorDetail({
  entry,
  disconnected,
}: {
  entry: Connection;
  disconnected: boolean;
}) {
  const hasImpact = entry.state === "reauthorize" && !disconnected;
  const unaffected = entry.agents.filter(
    (name) => !affected.some((agent) => agent.name === name),
  );
  return (
    <section className="content detail" aria-label={`${entry.label} details`}>
      <header className="detail-title">
        <Logo entry={entry} size={40} />
        <div>
          <h1>{entry.label}</h1>
          <p>
            {entry.state === "waiting" ? "Local connector" : "Hosted connector"}
          </p>
        </div>
        <State entry={entry} disconnected={disconnected} />
      </header>
      {hasImpact && (
        <>
          <section
            className="detail-repair"
            id="permissions"
            aria-labelledby="impact-title"
          >
            <div>
              <h2 id="impact-title">Restore access to 3 tools</h2>
              <p>
                Approve Actions and Deployments in GitHub. Existing agent access
                settings still apply.
              </p>
            </div>
            <Button size="sm" variant="primary">
              Reauthorize
            </Button>
          </section>
          <div className="detail-grid">
            <section className="detail-card">
              <header className="section-heading">
                <h2>Permission changes</h2>
                <Coverage total={grants.length} missing={2} />
              </header>
              <ul className="grant-list">
                {grants.map((grant) => (
                  <li key={grant.name} data-missing={grant.missing}>
                    <span className="grant-line">
                      <strong>{grant.name}</strong>
                      <span>{grant.level}</span>
                      <span
                        className="chip status-chip"
                        data-tone={grant.missing ? "reauthorize" : "neutral"}
                      >
                        {grant.missing ? "Missing" : "Granted"}
                      </span>
                    </span>
                    <span className="grant-tools">
                      <strong>{grant.missing ? "Unlocks" : "Available"}</strong>
                      <span>{grant.tools.join(" · ")}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="detail-card">
              <header className="section-heading">
                <h2>Recent calls</h2>
                <span>Latest 4</span>
              </header>
              <ol className="call-list">
                {calls.map((call) => (
                  <li key={call.tool} data-error={!!call.error}>
                    <span className="call-line">
                      <strong>{call.tool}</strong>
                      <span>{call.time}</span>
                    </span>
                    <span className="call-result">
                      <span>{call.name}</span>
                      <span>{call.error ?? "Succeeded"}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </>
      )}
      <section className="detail-card">
        <header className="section-heading">
          <h2>Agent access</h2>
          <span>
            {entry.queueOnly
              ? "Queue only"
              : disconnected
                ? "No access"
                : `${entry.agents.length} agents`}
          </span>
        </header>
        {!disconnected && (
          <div className="agent-impact">
            {hasImpact && (
              <div className="affected">
                <h3>Blocked by missing grants</h3>
                {affected.map((agent) => (
                  <div key={agent.name}>
                    <span className="blocked-mark">
                      <AgentMarks names={[agent.name]} />
                    </span>
                    <span>
                      <strong>{agent.name}</strong>
                      <small>{agent.blocked}</small>
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="other-agents">
              {hasImpact && <h3>Unaffected</h3>}
              {(hasImpact ? unaffected : entry.agents).map((name) => (
                <span key={name}>
                  <AgentMarks names={[name]} />
                  {name}
                </span>
              ))}
              {!entry.agents.length && (
                <span>
                  {entry.queueOnly
                    ? "Only the queue may use this connector."
                    : "No agents may use this connector."}
                </span>
              )}
            </div>
          </div>
        )}
      </section>
      <section className="detail-card account-card">
        <header className="section-heading">
          <h2>Account</h2>
        </header>
        <div className="account-facts">
          <dl>
            <div>
              <dt>Account</dt>
              <dd>{disconnected ? "—" : entry.account}</dd>
            </div>
            {hasImpact && (
              <div>
                <dt>Connection</dt>
                <dd>GitHub App</dd>
              </div>
            )}
            {hasImpact && (
              <div>
                <dt>Connected</dt>
                <dd>Dec 4, 2026</dd>
              </div>
            )}
            {entry.lastUsed && !disconnected && (
              <div>
                <dt>Last success</dt>
                <dd>{entry.lastUsed}</dd>
              </div>
            )}
          </dl>
          {disconnected ? (
            <Button size="sm" variant="primary">
              Connect {entry.label}
            </Button>
          ) : (
            <div className="disconnect">
              <span>Stops all {entry.label} calls from Agent Tools.</span>
              <Button size="sm" variant="danger">
                Disconnect
              </Button>
            </div>
          )}
        </div>
      </section>
    </section>
  );
}

function Sketch({
  entry,
  disconnected,
  home,
  add,
  state,
}: {
  entry?: Connection;
  disconnected: boolean;
  home: boolean;
  add: boolean;
  state: OverviewState;
}) {
  return (
    <div className="sketch">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            account={
              <span className="ls-ws">
                <img src="/agent-tools.svg" width="20" height="20" alt="" />
                Agent Tools
                <Icon name="chevron-down" size={12} color="text-muted" />
              </span>
            }
            active="/connectors"
            sections={sections.map(({ title, modules }) => ({
              title,
              items: modules.map(({ path, icon, label }) => ({
                id: path,
                href: path,
                icon,
                label,
                trail: path === "/approvals" && (
                  <CountBadge count={2} label="waiting" />
                ),
              })),
            }))}
          />
        }
        header={
          entry || home || add ? (
            <PageHeader
              breadcrumb={
                <nav className="crumbs" aria-label="Breadcrumb">
                  <a
                    href={
                      state === "empty" || disconnected
                        ? "/connectors?state=empty"
                        : "/connectors"
                    }
                  >
                    Connectors
                  </a>
                  <Icon name="chevron-right" size={12} />
                  <span aria-current="page">
                    {entry?.label ?? (add ? "Add" : "Home Connection")}
                  </span>
                </nav>
              }
            />
          ) : (
            <PageHeader
              title="Connectors"
              actions={
                <Button
                  href={
                    state === "empty"
                      ? "/connectors/add?state=empty"
                      : "/connectors/add"
                  }
                  size="sm"
                  icon="plus"
                >
                  Add connector
                </Button>
              }
            />
          )
        }
      >
        {home ? (
          <HomeDetail />
        ) : entry ? (
          <ConnectorDetail entry={entry} disconnected={disconnected} />
        ) : add ? (
          <Catalog empty={state === "empty"} />
        ) : (
          <Overview state={state} />
        )}
      </AppShell>
      <div className="phone-nav">
        <BottomTabBar
          active="more"
          items={[
            ...tabs.map(({ path, label, icon }) => ({
              id: path,
              label,
              icon,
              count: path === "/approvals" ? 2 : undefined,
            })),
            { id: "more", label: "More", icon: "menu" },
          ]}
        />
      </div>
    </div>
  );
}

const app = new URL("../../../../../apps/mcp/", import.meta.url);
const fromApp = createRequire(new URL("package.json", app));
const { renderToStaticMarkup } = fromApp("react-dom/server") as {
  renderToStaticMarkup: (element: ReactNode) => string;
};

const page = (view: Parameters<typeof Sketch>[0]) => `<!doctype html>
<html lang="en" data-theme="dark">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${view.entry?.label ?? (view.add ? "Add a connector" : "Connectors")} · Agent Tools</title>
<link rel="stylesheet" href="/kit.css">
<link rel="stylesheet" href="/base.css">
<link rel="stylesheet" href="/sketch.css">
${renderToStaticMarkup(<Sketch {...view} />)}
${view.add || (!view.entry && !view.home && view.state === "full") ? '<script src="/search.js" defer></script>' : ""}
</html>`;

const kit = new URL("../../../built/", import.meta.url);
const assets = new Map([
  ["/kit.css", new URL("kit.css", kit)],
  ["/base.css", new URL("design/base.css", app)],
  ["/sketch.css", new URL("sketch.css", import.meta.url)],
  ["/search.js", new URL("search.js", import.meta.url)],
  ["/agent-tools.svg", new URL("app/icon.svg", app)],
  ["/harnesses/claude.svg", new URL("harnesses/claude.svg", import.meta.url)],
  ["/harnesses/codex.svg", new URL("harnesses/codex.svg", import.meta.url)],
  ...connectors.map(({ service }): [string, URL] => [
    `/logos/${service}.svg`,
    new URL(`public/logos/${service}.svg`, app),
  ]),
]);

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 4354),
  fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    const entry = connectors.find(
      (one) => pathname === `/connectors/${one.service}`,
    );
    const home = pathname === "/home-connection";
    const add = pathname === "/connectors/add";
    const requested = searchParams.get("state");
    const state =
      requested === "empty" || requested === "loading" ? requested : "full";
    const disconnected = searchParams.has("disconnected");
    if (pathname === "/" || pathname === "/connectors" || entry || home || add)
      return new Response(page({ entry, disconnected, home, add, state }), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    const asset =
      assets.get(pathname) ??
      (/^\/fonts\/[\w.-]+\.woff2$/.test(pathname)
        ? new URL(pathname.slice(1), kit)
        : undefined);
    return asset
      ? new Response(Bun.file(asset))
      : new Response("Sketch only", { status: 404 });
  },
});
console.log(server.url.href);
