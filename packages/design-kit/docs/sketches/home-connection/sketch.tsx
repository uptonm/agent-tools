import {
  AppIconTile,
  AppShell,
  BackLink,
  Badge,
  BottomTabBar,
  Button,
  Card,
  CodeBlock,
  ConfirmDialog,
  CountBadge,
  DescriptionList,
  Dialog,
  Icon,
  IconButton,
  InlineAlert,
  InlineCode,
  ListRow,
  PageHeader,
  Sidebar,
} from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";

const title = "Home Connection";
const pageId = "/home-connection";
const usagePage = { path: "/usage", icon: "clock", label: "Usage" };
const machine = "Studio server";
const scene = new URLSearchParams(location.search).get("scene");
const setup = scene === "setup";
const offline = scene === "offline";
const outdated = scene === "outdated";

const connected = [
  {
    name: "Home Assistant",
    logo: "assistant",
    scope: "Home automation",
    address: "http://homeassistant.local:8123",
    problem: "The server timed out.",
  },
  {
    name: "Sonos",
    logo: "sonos",
    scope: "Speakers",
    address: "192.168.1.0/24",
  },
  {
    name: "Beszel",
    logo: "beszel",
    scope: "Server metrics",
    address: "http://beszel.local:8090",
  },
  {
    name: "Uptime Kuma",
    logo: "uptime-kuma",
    scope: "Uptime checks",
    address: "http://uptime.local:3001",
  },
];
const discoverable = [
  { name: "UniFi", logo: "unifi" },
  { name: "UniFi Protect", logo: "protect" },
];
const answering = connected.filter(({ problem }) => !problem).length;
const connectorId = new URLSearchParams(location.search).get("connector");
const detail = connected.find(({ logo }) => logo === connectorId);
const lastSeen = offline ? "Last seen 18 min ago" : "Last seen just now";

function ConnectorDetail({
  connector,
}: {
  connector: (typeof connected)[number];
}) {
  return (
    <>
      <BackLink href="/">Home Connection</BackLink>
      {connector.problem && (
        <InlineAlert tone="warning" title={connector.problem}>
          Home Connection is online. Check that {connector.name} is running and
          that its address is right, then use Check again.
        </InlineAlert>
      )}
      <Card title={<h2>Connection</h2>}>
        <DescriptionList
          items={[
            { label: "Through", value: <a href="/">Home Connection</a> },
            { label: "Machine", value: machine },
            {
              label: connector.logo === "sonos" ? "Network" : "Address",
              value: <InlineCode>{connector.address}</InlineCode>,
            },
          ]}
        />
      </Card>
    </>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  return (
    <svg className="connection-ring" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" />
      <circle
        className="done"
        cx="10"
        cy="10"
        r="7.5"
        pathLength="100"
        strokeDasharray={`${(100 * done) / total} 100`}
        transform="rotate(-90 10 10)"
      />
    </svg>
  );
}

function PathNode({
  icon,
  name,
  shortName,
}: {
  icon: string;
  name: string;
  shortName?: string;
}) {
  return (
    <span className="path-node">
      <Icon name={icon} size={16} />
      {shortName ? (
        <>
          <span className="path-full-name">{name}</span>
          <span className="path-short-name">{shortName}</span>
        </>
      ) : (
        <span>{name}</span>
      )}
    </span>
  );
}

function Path() {
  return (
    <section className="connection-path" aria-label="Connection path">
      <PathNode icon="cloud" name="Agent Tools" />
      <span className={offline ? "path-edge failed" : "path-edge"}>
        <Badge tone={offline ? "danger" : "info"} icon={offline ? "x" : "lock"}>
          {offline ? (
            "Tunnel down"
          ) : (
            <>
              Tunnel<span className="path-qualifier"> · private</span>
            </>
          )}
        </Badge>
      </span>
      <PathNode icon="server" name={machine} shortName="Server" />
      <span
        className={offline ? "path-edge unavailable" : "path-edge"}
        aria-hidden="true"
      >
        <Icon name="chevron-right" size={12} />
      </span>
      <PathNode icon="home" name="Devices" />
    </section>
  );
}

function Command({ code }: { code: string }) {
  return (
    <div className="connection-code">
      <CodeBlock code={code} title="Terminal" plain lineNumbers={false} />
    </div>
  );
}

function ConnectorRows({
  show,
}: {
  show: (title: string, message: string) => void;
}) {
  const [looking, setLooking] = useState<string>();
  function find(name: string) {
    setLooking(name);
    window.setTimeout(() => {
      setLooking(undefined);
      show(name, `The search finished. No ${name} device answered.`);
    }, 700);
  }

  return (
    <div className="flat-groups">
      <Card
        title={<h2>Local connectors</h2>}
        actions={
          <span className="connection-tally">
            <Ring done={answering} total={connected.length} />
            {answering} of {connected.length} answering
          </span>
        }
        flush
      >
        <div className="connection-rows">
          {connected.map(({ name, logo, scope, problem }) => (
            <div key={logo} className={problem ? "needs-attention" : undefined}>
              <ListRow
                lead={
                  <AppIconTile
                    name={name}
                    src={`/logos/${logo}.svg`}
                    size={24}
                  />
                }
                href={`/?connector=${logo}`}
                title={
                  <>
                    {name}
                    <span className="connector-scope">{scope}</span>
                  </>
                }
                trail={
                  <>
                    <Badge tone={problem ? "warning" : "success"}>
                      {problem ? "Not answering" : "Answering"}
                    </Badge>
                    <span className="open-connector">
                      Open <Icon name="chevron-right" size={12} />
                    </span>
                  </>
                }
              />
            </div>
          ))}
        </div>
      </Card>
      <Card
        title={<h2>Find on your network</h2>}
        actions={<span className="discovery-note">Up to 10 seconds</span>}
        flush
      >
        <div className="connection-rows">
          {discoverable.map(({ name, logo }) => (
            <div key={logo}>
              <ListRow
                lead={
                  <AppIconTile
                    name={name}
                    src={`/logos/${logo}.svg`}
                    size={24}
                  />
                }
                title={name}
                trail={<span className="row-state">Not connected</span>}
                actions={
                  <Button
                    size="sm"
                    loading={looking === name}
                    disabled={Boolean(looking)}
                    onClick={() => find(name)}
                  >
                    Find<span className="ls-sr"> {name}</span>
                  </Button>
                }
              />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

const changes = {
  cloudflare: {
    title: "Replace the Cloudflare key?",
    label: "Replace key",
    text: "The current key stays in use until the new one works. To switch back, enter the old key again while it’s still valid.",
  },
  agentTools: {
    title: "Replace the Agent Tools key?",
    label: "Replace key",
    text: "The old key stops working once the machine at home gets the new one. You can’t restore the old key. If the machine doesn’t pick up the new one, run Home Connection setup there again.",
  },
  remove: {
    title: "Remove Home Connection?",
    label: "Remove Home Connection",
    text: "Local connectors stop working immediately. The tunnel and its settings stay on Cloudflare. To reconnect, set up Home Connection again on the machine at home.",
  },
};

type Change = keyof typeof changes;

function WaitingWork() {
  const work = [
    {
      title: "Check server health",
      subtitle: "Scheduled for 8:00 AM",
      icon: "clock",
    },
    {
      title: "Read living room temperature",
      subtitle: "Requested just now",
      icon: "home",
    },
  ];

  return (
    <Card
      title={<h2>Work waiting for Home Connection</h2>}
      actions={
        <span className="connection-tally">
          <Ring done={0} total={work.length} />
          {work.length} waiting
        </span>
      }
      flush
    >
      <div className="connection-rows">
        {work.map(({ title, subtitle, icon }) => (
          <div key={title}>
            <ListRow
              lead={<AppIconTile name={title} icon={icon} size={24} />}
              title={title}
              subtitle={subtitle}
              trail={<span className="row-state">Waiting</span>}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}

function Details({ confirm }: { confirm: (change: Change) => void }) {
  return (
    <div className="connection-stack">
      <div className="flat-groups">
        <Card title={<h2>Connection</h2>}>
          <DescriptionList
            items={[
              { label: "Runs on", value: machine },
              {
                label: "Address",
                value: <InlineCode>home.example.net</InlineCode>,
              },
              ...(!offline
                ? [
                    {
                      label: "Version",
                      value: outdated
                        ? "Older than this app"
                        : "Same as this app",
                    },
                  ]
                : []),
            ]}
          />
        </Card>
        <Card title={<h2>Connection keys</h2>} flush>
          <div className="connection-rows connection-key-rows">
            <div>
              <ListRow
                title={
                  <span className="key-name">
                    Cloudflare{" "}
                    <span className="key-expiry" title="Expires in 24 days">
                      24 days
                    </span>
                  </span>
                }
                subtitle={<InlineCode>••••a7f2</InlineCode>}
                actions={
                  <Button size="sm" onClick={() => confirm("cloudflare")}>
                    Replace…<span className="ls-sr"> Cloudflare key</span>
                  </Button>
                }
              />
            </div>
            <div>
              <ListRow
                title="Agent Tools"
                subtitle={<InlineCode>••••9c4e</InlineCode>}
                actions={
                  <Button size="sm" onClick={() => confirm("agentTools")}>
                    Replace…<span className="ls-sr"> Agent Tools key</span>
                  </Button>
                }
              />
            </div>
          </div>
        </Card>
      </div>
      <div>
        <Button
          variant="ghost"
          className="remove-connection"
          size="sm"
          icon="trash"
          onClick={() => confirm("remove")}
        >
          Remove Home Connection…
        </Button>
      </div>
    </div>
  );
}

export function Sketch() {
  const [railOpen, setRailOpen] = useState(true);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<{ title: string; text: string }>();
  const show = (title: string, text: string) => setMessage({ title, text });
  const [change, setChange] = useState<Change>();
  const details = <Details confirm={setChange} />;
  const hasDetails = !setup && !detail;
  const state = checking
    ? "Checking…"
    : offline
      ? "Offline"
      : detail
        ? detail.problem
          ? "Not answering"
          : "Answering"
        : "Online";
  const confirmation = change ? changes[change] : undefined;
  const closeConfirmation = () => setChange(undefined);

  function check() {
    setChecking(true);
    window.setTimeout(() => setChecking(false), 650);
  }

  const overview: ReactNode = setup ? (
    <Card title={<h2>Run on the machine at home</h2>}>
      <div className="connection-stack">
        <p>Run this command, then open the link it shows to finish setup.</p>
        <Command code="agent-tools home-connection install" />
      </div>
    </Card>
  ) : (
    <>
      <Path />
      {offline && (
        <InlineAlert tone="danger" title="Home Connection is offline">
          Local work is waiting. Cloud connectors still work. Check the tunnel
          on {machine}.
        </InlineAlert>
      )}
      {outdated && (
        <InlineAlert
          tone="warning"
          title="The machine at home runs an older CLI"
        >
          <div className="connection-stack">
            <p>Run this command there to update it.</p>
            <Command code="cd / && sudo env HOME=/var/lib/agent-tools agent-tools upgrade" />
          </div>
        </InlineAlert>
      )}
      {offline ? <WaitingWork /> : <ConnectorRows show={show} />}
    </>
  );

  return (
    <div
      className={`connection-shell${railOpen && hasDetails ? " show-rail" : ""}`}
    >
      {hasDetails && (
        <aside
          className="connection-rail"
          aria-label="Connection details"
          inert={!railOpen}
        >
          <div className="rail-header">
            <h2>Connection details</h2>
            <IconButton
              icon="x"
              label="Hide connection details"
              onClick={() => setRailOpen(false)}
            />
          </div>
          <div className="rail-scroll">{details}</div>
        </aside>
      )}
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            active={pageId}
            account={
              <div className="connection-account">
                <img src="/mark.svg" width={20} height={20} alt="" />
                <span>Agent Tools</span>
                <Icon name="chevron-down" size={12} color="text-muted" />
              </div>
            }
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: [...modules, ...(title ? [] : [usagePage])].map(
                ({ path, icon, label }) => ({
                  id: path,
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
          <PageHeader
            title={detail?.name ?? (setup ? "Set up Home Connection" : title)}
            meta={
              !setup && (
                <span className="connection-health">
                  <Badge
                    tone={
                      checking
                        ? "info"
                        : offline
                          ? "danger"
                          : detail?.problem
                            ? "warning"
                            : "success"
                    }
                  >
                    {state}
                  </Badge>
                  {hasDetails && <span className="last-seen">{lastSeen}</span>}
                </span>
              )
            }
            actions={
              !setup && (
                <>
                  {hasDetails && !railOpen && (
                    <Button
                      className="show-details"
                      size="sm"
                      icon="sliders"
                      onClick={() => setRailOpen(true)}
                    >
                      Details
                    </Button>
                  )}
                  <Button
                    size="sm"
                    icon="refresh"
                    loading={checking}
                    onClick={check}
                  >
                    {detail ? "Check again" : "Check now"}
                  </Button>
                </>
              )
            }
          />
        }
      >
        <div className="connection-content">
          {hasDetails && <p className="mobile-last-seen">{lastSeen}</p>}
          <div className="connection-stack">
            {detail ? <ConnectorDetail connector={detail} /> : overview}
          </div>
          {hasDetails && (
            <div className="connection-inline-details">{details}</div>
          )}
        </div>
      </AppShell>
      <div className="connection-tabs">
        <BottomTabBar
          active="more"
          items={[
            ...TABS.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? 2 : 0,
            })),
            { id: "more", label: "More", icon: "menu" },
          ]}
        />
      </div>
      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.text}
          confirmLabel={confirmation.label}
          destructive={change === "remove"}
          onConfirm={closeConfirmation}
          onCancel={closeConfirmation}
        />
      )}
      {message && (
        <Dialog
          title={message.title}
          open
          onClose={() => setMessage(undefined)}
        >
          <p>{message.text}</p>
        </Dialog>
      )}
    </div>
  );
}
