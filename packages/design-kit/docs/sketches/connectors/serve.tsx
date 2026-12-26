import { createRequire } from "node:module";
import {
  AppIconTile,
  AppShell,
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

type Connection = {
  service: string;
  label: string;
  account: string;
  mayUse: string;
  lastUsed?: string;
} & (
  | { state: "working" | "waiting" }
  | { state: "reauthorize"; missing: string }
);

const hosted: Connection[] = [
  {
    service: "github",
    label: "GitHub",
    account: "uptonm",
    mayUse: "Claude, Codex, Reviewer, Release, Docs, Home",
    lastUsed: "4 min ago",
    state: "reauthorize",
    missing: "Actions (read and write), Deployments (read)",
  },
  {
    service: "linear",
    label: "Linear",
    account: "Uptonm",
    mayUse: "Claude, Codex, Reviewer, Release, Docs, Home",
    lastUsed: "2 min ago",
    state: "working",
  },
  {
    service: "google",
    label: "Google",
    account: "mike@example.com",
    mayUse: "Claude, Codex, Docs",
    lastUsed: "18 min ago",
    state: "working",
  },
  {
    service: "vercel",
    label: "Vercel",
    account: "uptonm",
    mayUse: "Claude, Codex, Reviewer, Release",
    lastUsed: "1 hour ago",
    state: "working",
  },
  {
    service: "t3-code",
    label: "T3 Code",
    account: "Mike’s workstation",
    mayUse: "Only the queue",
    state: "working",
  },
  {
    service: "spotify",
    label: "Spotify",
    account: "Mike",
    mayUse: "Claude",
    lastUsed: "Yesterday",
    state: "working",
  },
];

const local: Connection[] = [
  {
    service: "assistant",
    label: "Home Assistant",
    account: "—",
    mayUse: "Claude, Home",
    lastUsed: "27 min ago",
    state: "waiting",
  },
  {
    service: "protect",
    label: "UniFi Protect",
    account: "—",
    mayUse: "No agents",
    lastUsed: "Not lately",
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

function Row({ entry }: { entry: Connection }) {
  const path = `/connectors/${entry.service}`;
  const needsReauth = entry.state === "reauthorize";
  return (
    <li
      className="connection"
      data-state={entry.state}
      data-search={`${entry.label} ${entry.account} ${entry.mayUse}`}
    >
      <div className="identity">
        <span aria-hidden="true">
          <AppIconTile
            name={entry.label}
            src={`/logos/${entry.service}.svg`}
            size={30}
          />
        </span>
        <div className="identity-text">
          {needsReauth ? (
            <strong>{entry.label}</strong>
          ) : (
            <a href={path}>{entry.label}</a>
          )}
          <span className="account">
            <span className="sr-only">Account </span>
            {entry.account}
          </span>
        </div>
      </div>
      <div className="usage">
        <span className="access">
          <span>May use</span> {entry.mayUse}
        </span>
        {entry.lastUsed && (
          <span>
            <span className="sr-only">Last used </span>
            {entry.lastUsed}
          </span>
        )}
      </div>
      <span className="state">
        {needsReauth
          ? "Needs reauthorization"
          : entry.state === "waiting"
            ? "Waiting for Home Connection"
            : "Working"}
      </span>
      {needsReauth && (
        <>
          <div className="action">
            <Button href={path} size="sm" variant="primary">
              Reauthorize
            </Button>
          </div>
          <p className="missing">
            <strong>Missing permissions</strong>
            <span>{entry.missing}</span>
          </p>
        </>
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
    <section className={`group ${id}`} aria-labelledby={id}>
      <div className="group-heading">
        <Ring working={working} total={entries.length} />
        <h2 className="chip" id={id}>
          <Icon name={icon} size={12} />
          {name}
        </h2>
        <span className="group-count">
          {working} of {entries.length} working
        </span>
      </div>
      {children}
      <ul className="rows">
        {entries.map((entry) => (
          <Row key={entry.service} entry={entry} />
        ))}
      </ul>
    </section>
  );
}

function HomeConnection() {
  return (
    <aside className="home-connection" aria-labelledby="home-heading">
      <h2 id="home-heading">
        <Icon name="home" size={16} />
        Home Connection
      </h2>
      <div className="home-status">
        <strong>Offline</strong>
        <p>
          The machine at home last answered 25 min ago. Local connectors wait
          until it’s back.
        </p>
        <Button size="sm" href="/home-connection">
          Fix Home Connection
        </Button>
      </div>
    </aside>
  );
}

function Sketch() {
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
          <PageHeader
            title="Connectors"
            actions={
              <Button href="/connectors/add" icon="plus">
                Add connector
              </Button>
            }
          />
        }
      >
        <main className="content" aria-label="Connected services">
          <div className="connector-search">
            <SearchField placeholder="Search connectors" kbd="/" />
            <span className="sr-only" role="status" id="search-status" />
          </div>
          <p className="no-results" hidden>
            No connectors match your search.
          </p>
          <Group id="hosted" name="Hosted" icon="globe" entries={hosted} />
          <HomeConnection />
          <Group id="local" name="Local" icon="home" entries={local} />
        </main>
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

const page = `<!doctype html>
<html lang="en" data-theme="dark">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Connectors · Agent Tools</title>
<link rel="stylesheet" href="/kit.css">
<link rel="stylesheet" href="/base.css">
<link rel="stylesheet" href="/sketch.css">
${renderToStaticMarkup(<Sketch />)}
<script src="/search.js" defer></script>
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
    const { pathname } = new URL(request.url);
    if (pathname === "/")
      return new Response(page, {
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
