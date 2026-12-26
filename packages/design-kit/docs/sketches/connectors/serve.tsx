import { createRequire } from "node:module";
import {
  AppIconTile,
  AppShell,
  Avatar,
  BottomTabBar,
  Button,
  CountBadge,
  Icon,
  PageHeader,
  SearchField,
  Sidebar,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";

const USAGE_PAGE = { path: "/usage", icon: "clock", label: "Usage" };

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

function Ring({ working, total }: { working: number; total: number }) {
  return (
    <svg
      className="ring"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <circle className="track" cx="8" cy="8" r="6" />
      {working > 0 && (
        <circle
          className="arc"
          cx="8"
          cy="8"
          r="6"
          pathLength="100"
          strokeDasharray={`${(working / total) * 100} 100`}
          transform="rotate(-90 8 8)"
        />
      )}
    </svg>
  );
}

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

function Row({ entry }: { entry: Connection }) {
  const path = `/connectors/${entry.service}`;
  const agents = entry.queueOnly
    ? "Queue only"
    : `${entry.agents.length} ${entry.agents.length === 1 ? "agent" : "agents"}`;
  return (
    <li
      className="connection"
      data-state={entry.state}
      aria-describedby={entry.state === "waiting" ? "home-offline" : undefined}
      data-search={`${entry.label} ${entry.account} ${entry.agents.join(" ")} ${agents}`}
    >
      <Logo entry={entry} />
      <a className="row-link" href={path}>
        {entry.label}
      </a>
      <span className="account">
        {entry.account === "—" ? (
          <span className="desktop-only">—</span>
        ) : (
          entry.account
        )}
      </span>
      <span className="agents">{agents}</span>
      <span className="last-used">
        {entry.lastUsed ?? <span className="desktop-only">—</span>}
      </span>
      <div className="row-state">
        <State entry={entry} />
        {entry.state !== "reauthorize" && (
          <Icon name="chevron-right" size={13} />
        )}
      </div>
      {entry.state === "reauthorize" && (
        <div className="row-repair">
          <Missing permissions={entry.missing} />
          <Button href={`${path}#permissions`} size="sm" variant="primary">
            Reauthorize
          </Button>
        </div>
      )}
    </li>
  );
}

function Group({
  id,
  name,
  icon,
  entries,
  children,
}: {
  id: string;
  name: string;
  icon: string;
  entries: Connection[];
  children?: ReactNode;
}) {
  const working = entries.filter(({ state }) => state === "working").length;
  return (
    <section className="group" aria-labelledby={id}>
      <div className="group-heading">
        <Ring working={working} total={entries.length} />
        <h2 className="chip" data-tone={id} id={id}>
          <Icon name={icon} size={12} />
          {name}
        </h2>
        <span>
          {working} of {entries.length} working
        </span>
      </div>
      {children}
      <div className="column-head desktop-only" aria-hidden="true">
        <span>Connector</span>
        <span>Account</span>
        <span>Agent access</span>
        <span>Last used</span>
        <span>Status</span>
      </div>
      <ul className="rows">
        {entries.map((entry) => (
          <Row key={entry.service} entry={entry} />
        ))}
      </ul>
    </section>
  );
}

function ConnectorList() {
  return (
    <main className="content" aria-label="Connected services">
      <div className="connector-search">
        <SearchField placeholder="Search connectors" kbd="/" />
        <span className="sr-only" role="status" id="search-status" />
      </div>
      <p className="no-results" hidden>
        No connectors match your search.
      </p>
      <Group id="hosted" name="Hosted" icon="globe" entries={hosted} />
      <Group id="local" name="Local" icon="home" entries={local}>
        <div className="home-connection">
          <Icon name="home" size={14} />
          <span>
            <strong id="home-offline">Home Connection is offline</strong>
          </span>
          <Button size="sm" href="/home-connection">
            Fix connection
          </Button>
        </div>
      </Group>
    </main>
  );
}

const githubAccess = [
  ["Repository contents", "Read and write", "Granted"],
  ["Issues and pull requests", "Read and write", "Granted"],
  ["Actions", "Read and write", "Missing"],
  ["Deployments", "Read", "Missing"],
];

const githubTools = [
  ["List repositories", "Read"],
  ["Get pull request", "Read"],
  ["Comment on pull request", "Write"],
  ["Run a workflow", "Needs Actions"],
  ["List deployments", "Needs Deployments"],
] as const;

function ConnectorDetail({
  entry,
  disconnected,
}: {
  entry: Connection;
  disconnected: boolean;
}) {
  return (
    <main className="content detail">
      <header className="detail-title">
        <Logo entry={entry} size={36} />
        <div>
          <h1>{entry.label}</h1>
          <p>
            {entry.service === "github"
              ? "Repositories, pull requests and builds"
              : entry.account}
          </p>
        </div>
        <State entry={entry} disconnected={disconnected} />
      </header>
      {!disconnected && entry.state === "reauthorize" && (
        <section
          id="permissions"
          className="detail-repair"
          aria-label="Reauthorization required"
        >
          <Icon name="alert" size={16} />
          <Missing permissions={entry.missing} />
          <Button size="sm" variant="primary">
            Reauthorize
          </Button>
        </section>
      )}
      <div className="detail-grid">
        <div className="detail-stack">
          <section className="detail-card">
            <div className="detail-account-heading">
              <h2>Account</h2>
              {disconnected ? (
                <Button size="sm" variant="primary">
                  Connect {entry.label}
                </Button>
              ) : (
                <Button size="sm" variant="danger">
                  Disconnect
                </Button>
              )}
            </div>
            <dl className="facts">
              <div>
                <dt>
                  {entry.service === "github" ? "GitHub account" : "Account"}
                </dt>
                <dd>{disconnected ? "—" : entry.account}</dd>
              </div>
              {entry.service === "github" && (
                <div>
                  <dt>Connection</dt>
                  <dd>GitHub App</dd>
                </div>
              )}
              {entry.lastUsed && !disconnected && (
                <div>
                  <dt>Last used</dt>
                  <dd>{entry.lastUsed}</dd>
                </div>
              )}
            </dl>
          </section>
          {entry.service === "github" && !disconnected && (
            <>
              <section className="detail-card">
                <h2>GitHub App permissions</h2>
                <ul className="detail-rows">
                  {githubAccess.map(([name, access, state]) => (
                    <li key={name}>
                      <span>
                        {name}
                        <small> · {access}</small>
                      </span>
                      <span
                        className="chip status-chip"
                        data-tone={
                          state === "Missing" ? "reauthorize" : "working"
                        }
                      >
                        {state}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="detail-card">
                <h2>
                  Tools <span className="subtle">Examples</span>
                </h2>
                <ul className="detail-rows">
                  {githubTools.map(([name, access]) => (
                    <li key={name}>
                      <span>{name}</span>
                      <span
                        className="chip"
                        data-tone={
                          access.startsWith("Needs") ? "reauthorize" : "neutral"
                        }
                      >
                        {access}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </div>
        <section className="detail-card">
          <h2>
            Who may use it{" "}
            <span className="subtle">
              {!entry.queueOnly && !disconnected ? entry.agents.length : ""}
            </span>
          </h2>
          {disconnected || entry.agents.length === 0 ? (
            <p className="detail-note">
              {entry.queueOnly && !disconnected
                ? "Only the queue"
                : "No agents"}
            </p>
          ) : (
            <ul className="detail-rows roster">
              {entry.agents.map((name) => (
                <li key={name}>
                  <span className="agent-name">
                    <Avatar name={name} bot size={20} />
                    {name}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function Sketch({
  entry,
  disconnected,
}: {
  entry?: Connection;
  disconnected: boolean;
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
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: [...modules, ...(title ? [] : [USAGE_PAGE])].map(
                ({ path, icon, label }) => ({
                  id: path,
                  href: path,
                  icon,
                  label,
                  trail: path === "/approvals" && (
                    <CountBadge count={2} label="waiting" />
                  ),
                }),
              ),
            }))}
          />
        }
        header={
          entry ? (
            <PageHeader
              breadcrumb={
                <nav className="crumbs" aria-label="Breadcrumb">
                  <a href="/connectors">Connectors</a>
                  <Icon name="chevron-right" size={12} />
                  <span aria-current="page">{entry.label}</span>
                </nav>
              }
            />
          ) : (
            <PageHeader
              title="Connectors"
              actions={
                <Button href="/connectors/add" size="sm" icon="plus">
                  Add connector
                </Button>
              }
            />
          )
        }
      >
        {entry ? (
          <ConnectorDetail entry={entry} disconnected={disconnected} />
        ) : (
          <ConnectorList />
        )}
      </AppShell>
      <div className="phone-nav">
        <BottomTabBar
          active="more"
          items={[
            ...TABS.map(({ path, label, icon }) => ({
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

const page = (entry?: Connection, disconnected = false) => `<!doctype html>
<html lang="en" data-theme="dark">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${entry?.label ?? "Connectors"} · Agent Tools</title>
<link rel="stylesheet" href="/kit.css">
<link rel="stylesheet" href="/base.css">
<link rel="stylesheet" href="/sketch.css">
${renderToStaticMarkup(<Sketch entry={entry} disconnected={disconnected} />)}
${entry ? "" : '<script src="/search.js" defer></script>'}
</html>`;

const kit = new URL("../../../built/", import.meta.url);
const assets = new Map([
  ["/kit.css", new URL("kit.css", kit)],
  ["/base.css", new URL("design/base.css", app)],
  ["/sketch.css", new URL("sketch.css", import.meta.url)],
  ["/search.js", new URL("search.js", import.meta.url)],
  ["/agent-tools.svg", new URL("app/icon.svg", app)],
  ...[...hosted, ...local].map(({ service }): [string, URL] => [
    `/logos/${service}.svg`,
    new URL(`public/logos/${service}.svg`, app),
  ]),
]);

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 4354),
  fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    const entry = [...hosted, ...local].find(
      (one) => pathname === `/connectors/${one.service}`,
    );
    if (pathname === "/" || pathname === "/connectors" || entry)
      return new Response(page(entry, searchParams.has("disconnected")), {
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
