import { type ReactNode, useState } from "react";
import type * as DesignKit from "../../../attributes";
import * as builtKit from "../../../built/kit";

const {
  Accordion,
  AppIconTile,
  AppShell,
  BackLink,
  Badge,
  BottomTabBar,
  Button,
  Card,
  CodeBlock,
  ConfirmDialog,
  CopyField,
  CountBadge,
  DescriptionList,
  Dialog,
  Field,
  Icon,
  InlineAlert,
  InlineCode,
  ListRow,
  PageHeader,
  PasswordField,
  Sidebar,
  SkeletonRows,
  StatusIndicator,
  TextField,
  TextLink,
} = builtKit as typeof DesignKit;

const title = "Home Connection";
const pageId = "/home-connection";
const approvals = { path: "/approvals", icon: "inbox", label: "Approvals" };
const activity = { path: "/activity", icon: "activity", label: "Activity" };
const tasks = { path: "/tasks", icon: "checklist", label: "Tasks" };
const agents = { path: "/agents", icon: "bot", label: "Agents" };
const tabs = [approvals, tasks, agents, activity];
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
      agents,
    ],
  },
  {
    title: "Infrastructure",
    modules: [
      { path: pageId, icon: "home", label: title },
      { path: "/machines", icon: "laptop", label: "Machines" },
    ],
  },
];
const machine = "Studio server";
const query = new URLSearchParams(location.search);
const scene = query.get("scene");
const setup = scene === "setup";
const loading = scene === "loading";
const empty = scene === "empty";
const waitingEmpty = scene === "offline-empty";
const offline = scene === "offline" || waitingEmpty;
const outdated = scene === "outdated";

const connected = [
  {
    name: "Home Assistant",
    logo: "assistant",
    scope: "Home automation",
    address: "http://assistant.example:8123",
    problem: "The server timed out.",
  },
  {
    name: "Sonos",
    logo: "sonos",
    scope: "Speakers",
    address: "192.0.2.0/24",
    response: 48,
  },
  {
    name: "Beszel",
    logo: "beszel",
    scope: "Server metrics",
    address: "http://beszel.example:8090",
    response: 36,
  },
  {
    name: "Uptime Kuma",
    logo: "uptime-kuma",
    scope: "Uptime checks",
    address: "http://uptime.example:3001",
    response: 43,
  },
];
const discoverable = [
  { name: "UniFi", logo: "unifi" },
  { name: "UniFi Protect", logo: "protect" },
];
const answering = connected.filter(({ problem }) => !problem).length;
const connectorId = query.get("connector");
const detail = connected.find(({ logo }) => logo === connectorId);
const overviewHref = scene ? `/?scene=${scene}` : "/";
const connectorHref = (logo: string) =>
  `/?${new URLSearchParams({ ...(scene ? { scene } : {}), connector: logo })}`;
// The 24-hour sample ends at 09:30. Ranges count minutes from 09:30 yesterday.
const outages = offline
  ? [
      { start: 1002, end: 1010 },
      { start: 1422, end: 1440 },
    ]
  : [{ start: 1002, end: 1010 }];
const downMinutes = outages.reduce(
  (sum, { start, end }) => sum + end - start,
  0,
);
const uptime = ((1 - downMinutes / 1440) * 100).toFixed(2);

function ConnectorDetail({
  connector,
}: {
  connector: (typeof connected)[number];
}) {
  return (
    <>
      <BackLink href={overviewHref}>Home Connection</BackLink>
      {offline && (
        <InlineAlert tone="danger" title="The tunnel is offline">
          Agent Tools can’t check this connector until Home Connection is back.
        </InlineAlert>
      )}
      {!offline && connector.problem && (
        <InlineAlert tone="warning" title={connector.problem}>
          Home Connection is online. Check that {connector.name} is running and
          that its address is right, then use Check again.
        </InlineAlert>
      )}
      <Card title={<h2>Connection</h2>}>
        <DescriptionList
          items={[
            {
              label: "Through",
              value: <TextLink href={overviewHref}>Home Connection</TextLink>,
            },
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

function HealthTimeline() {
  return (
    <figure className="health-timeline">
      <figcaption>
        <strong>Tunnel availability</strong>
        <span>Last 24 hours</span>
      </figcaption>
      <div
        className={empty ? "uptime-track no-data" : "uptime-track"}
        role="img"
        aria-label={
          empty
            ? "No observations yet."
            : `Tunnel was up ${uptime}% of the past 24 hours. Down from 02:12 to 02:20${offline ? " and since 09:12" : ""}.`
        }
      >
        {!empty &&
          outages.map(({ start, end }) => (
            <span
              key={start}
              style={{
                left: `${start / 14.4}%`,
                width: `${(end - start) / 14.4}%`,
              }}
            />
          ))}
      </div>
      <div className="timeline-axis" aria-hidden="true">
        <span>Yesterday, 09:30</span>
        <span>Today, 09:30</span>
      </div>
      <div className="timeline-legend">
        <span>
          <i /> Available
        </span>
        {empty ? (
          <span className="no-data">
            <i /> No data
          </span>
        ) : (
          <span className="outage">
            <i /> {downMinutes} min offline
          </span>
        )}
      </div>
    </figure>
  );
}

function ConnectionHealth() {
  return (
    <section
      className={offline ? "health-panel is-offline" : "health-panel"}
      aria-label="Connection health"
    >
      <header className="health-summary">
        <div className="health-lead">
          <h2>Connection health</h2>
          <Badge
            tone={offline ? "danger" : "success"}
            icon={offline ? "alert" : "check"}
          >
            {offline ? "Tunnel offline" : "Tunnel online"}
          </Badge>
        </div>
        <dl className="health-stats">
          <div>
            <dt>24h uptime</dt>
            <dd>{empty ? "—" : `${uptime}%`}</dd>
          </div>
          <div>
            <dt>Last handshake</dt>
            <dd>{offline ? "18 min ago" : "12 sec ago"}</dd>
          </div>
          <div>
            <dt>Tunnel round trip</dt>
            <dd>{offline ? "Unavailable" : "32 ms"}</dd>
          </div>
        </dl>
      </header>
      <section className="topology" aria-label="Connection path">
        <div className="topology-node">
          <AppIconTile name="Agent Tools" icon="cloud" size={20} />
          <div>
            <strong>Agent Tools</strong>
            <span>Cloud · reachable</span>
          </div>
        </div>
        <div className="tunnel-hop">
          <Badge
            tone={offline ? "danger" : "success"}
            icon={offline ? "x" : "lock"}
          >
            {offline ? "Down since 09:12" : "Tunnel open"}
          </Badge>
        </div>
        <div className="topology-node server-node">
          <AppIconTile name={machine} icon="server" size={20} />
          <div>
            <strong>{machine}</strong>
            <span>{offline ? "Last seen 09:12" : "Machine reachable"}</span>
          </div>
        </div>
        <section className="topology-branches" aria-label="Local devices">
          {empty && <p className="empty-copy">No local devices connected.</p>}
          {!empty &&
            connected.map(({ logo, name, problem, response }) => (
              <a
                className="topology-device"
                key={logo}
                href={connectorHref(logo)}
              >
                <AppIconTile name={name} src={`/logos/${logo}.svg`} size={24} />
                <strong>{name}</strong>
                <span
                  className={
                    offline
                      ? undefined
                      : problem
                        ? "device-warn"
                        : "device-good"
                  }
                >
                  {offline
                    ? "Unreachable"
                    : problem
                      ? "Timed out"
                      : `${response} ms`}
                </span>
              </a>
            ))}
        </section>
      </section>
      <HealthTimeline />
    </section>
  );
}

function ConnectionEvents() {
  const events = [
    ...(offline
      ? [
          {
            time: "09:12",
            tone: "down",
            name: "Tunnel stopped answering",
            detail: "Studio server stopped responding to checks.",
          },
        ]
      : []),
    {
      time: "02:20",
      tone: "up",
      name: "Tunnel reconnected",
      detail: "Checks recovered after 8 min offline.",
    },
    {
      time: "02:12",
      tone: "down",
      name: "Tunnel stopped answering",
      detail: "Agent Tools could no longer reach Studio server.",
    },
  ];
  return (
    <Card title={<h2>Recent connection events</h2>} flush>
      {empty ? (
        <p className="empty-copy">
          No connection changes recorded in the last 24 hours.
        </p>
      ) : (
        <ol className="connection-events">
          {events.map(({ time, tone, name, detail }) => (
            <li key={time}>
              <Icon
                name={tone === "up" ? "check" : "x"}
                size={14}
                color={tone === "up" ? "success" : "danger"}
              />
              <div>
                <strong>{name}</strong>
                <p>{detail}</p>
              </div>
              <time>{time}</time>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Command({ code }: { code: string }) {
  return (
    <div className="connection-code">
      <CodeBlock code={code} title="Terminal" plain lineNumbers={false} />
    </div>
  );
}

function SetupPreview() {
  return (
    <>
      <Card title={<h2>On the machine at home</h2>}>
        <div className="connection-stack">
          <p>
            Run this on a Linux machine that’s always on, then open the link it
            shows.
          </p>
          <CopyField
            label="Command"
            value="agent-tools home-connection install"
          />
        </div>
      </Card>
      <Accordion
        items={[
          {
            title: "Set it up by hand",
            children: (
              <div className="connection-stack">
                <TextLink
                  external
                  href="https://github.com/uptonm/agent-tools/blob/main/docs/setup.md#home-connection-by-hand"
                >
                  Every step is in the guide on GitHub
                </TextLink>
                <InlineAlert title="No machine is signed in yet">
                  Add the machine at home before setting up the tunnel by hand.
                </InlineAlert>
              </div>
            ),
          },
        ]}
      />
    </>
  );
}

function LoadingPreview() {
  return (
    <section
      className="connection-stack"
      aria-busy="true"
      aria-label="Checking Home Connection"
    >
      <Card title={<h2>Connection health</h2>}>
        <SkeletonRows rows={2} />
      </Card>
      <div className="connection-lower">
        <Card title={<h2>Local connectors</h2>} flush>
          <SkeletonRows rows={3} />
        </Card>
        <Card title={<h2>Recent connection events</h2>} flush>
          <SkeletonRows rows={2} />
        </Card>
      </div>
    </section>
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
          !empty && (
            <span className="connection-tally">
              <Ring done={answering} total={connected.length} />
              {answering} of {connected.length} answering
            </span>
          )
        }
        flush
      >
        <div className="connection-rows">
          {empty && (
            <p className="empty-copy">No local connectors are set up yet.</p>
          )}
          {!empty &&
            connected.map(({ name, logo, scope, problem, response }) => (
              <div
                key={logo}
                className={problem ? "needs-attention" : undefined}
              >
                <ListRow
                  lead={
                    <AppIconTile
                      name={name}
                      src={`/logos/${logo}.svg`}
                      size={24}
                    />
                  }
                  href={connectorHref(logo)}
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
                      {response && (
                        <span className="row-state response-time">
                          {response} ms
                        </span>
                      )}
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
  const work = waitingEmpty
    ? []
    : [
        {
          title: "List systems",
          subtitle: "Requested 6 min ago",
          logo: "beszel",
        },
        {
          title: "Read living room temperature",
          subtitle: "Requested just now",
          logo: "assistant",
        },
      ];

  return (
    <Card
      title={<h2>Work waiting for Home Connection</h2>}
      actions={<span className="connection-tally">{work.length} waiting</span>}
      flush
    >
      <div className="connection-rows">
        {waitingEmpty && (
          <p className="empty-copy">No local requests are waiting.</p>
        )}
        {work.map(({ title, subtitle, logo }) => (
          <div key={title}>
            <ListRow
              lead={
                <AppIconTile
                  name={title}
                  src={`/logos/${logo}.svg`}
                  size={24}
                />
              }
              title={title}
              subtitle={subtitle}
              trail={<span className="row-state">Awaiting approval</span>}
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
                lead={<Icon name="key" size={14} color="text-muted" />}
                title={
                  <span className="key-name">
                    Cloudflare{" "}
                    <span className="key-expiry" title="Expires in 24 days">
                      24 days left
                    </span>
                    <InlineCode>d19ca7f2</InlineCode>
                  </span>
                }
                actions={
                  <Button size="sm" onClick={() => confirm("cloudflare")}>
                    Replace…<span className="ls-sr"> Cloudflare key</span>
                  </Button>
                }
              />
            </div>
            <div>
              <ListRow
                lead={<Icon name="key" size={14} color="text-muted" />}
                title={
                  <span className="key-name">
                    Agent Tools <span className="key-expiry">18 days old</span>
                    <InlineCode>e2319c4e</InlineCode>
                  </span>
                }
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
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<{ title: string; text: string }>();
  const show = (title: string, text: string) => setMessage({ title, text });
  const [change, setChange] = useState<Change>();
  const details = <Details confirm={setChange} />;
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
    <SetupPreview />
  ) : loading ? (
    <LoadingPreview />
  ) : (
    <>
      <ConnectionHealth />
      {offline && (
        <InlineAlert tone="danger" title="Home Connection is offline">
          {!waitingEmpty && "Local requests are waiting for approval. "}
          Cloud connectors still work. Check that {machine} is on and its
          Cloudflare Tunnel is running, then use Check now.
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
      <div className="connection-lower">
        {offline ? <WaitingWork /> : <ConnectorRows show={show} />}
        <div className="connection-stack">
          <ConnectionEvents />
          {details}
        </div>
      </div>
    </>
  );

  return (
    <div className="connection-shell">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            active={pageId}
            account={
              <div className="ls-ws connection-account">
                <img src="/mark.svg" width={20} height={20} alt="" />
                <span>Agent Tools</span>
                <Icon name="chevron-down" size={12} color="text-muted" />
              </div>
            }
            sections={sections.map(({ title, modules }) => ({
              title,
              items: modules.map(({ path, icon, label }) => ({
                id: path,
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
            title={detail?.name ?? (setup ? "Set up Home Connection" : title)}
            meta={
              loading ? (
                <StatusIndicator busy>Checking…</StatusIndicator>
              ) : (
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
                  </span>
                )
              )
            }
            actions={
              !setup &&
              !loading && (
                <Button
                  size="sm"
                  icon="refresh"
                  loading={checking}
                  onClick={check}
                >
                  {detail ? "Check again" : "Check now"}
                </Button>
              )
            }
          />
        }
      >
        <div className="connection-content">
          <div className="connection-stack">
            {detail ? <ConnectorDetail connector={detail} /> : overview}
          </div>
        </div>
      </AppShell>
      <div className="connection-tabs">
        <BottomTabBar
          active="more"
          items={[
            ...tabs.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? 2 : 0,
            })),
            { id: "more", label: "More", icon: "menu" },
          ]}
        />
      </div>
      {change === "cloudflare" && (
        <Dialog
          title={changes.cloudflare.title}
          open
          onClose={closeConfirmation}
        >
          <form
            className="connection-stack"
            onSubmit={(event) => {
              event.preventDefault();
              closeConfirmation();
            }}
          >
            <p>{changes.cloudflare.text}</p>
            <Field label="Service token client ID">
              <TextField mono required autoComplete="off" />
            </Field>
            <Field label="Service token client secret">
              <PasswordField required autoComplete="off" />
            </Field>
            <Field
              label="Expires"
              optional
              help="Cloudflare shows this next to the token. Only a reminder."
            >
              <TextField type="date" />
            </Field>
            <div className="connection-dialog-actions">
              <Button onClick={closeConfirmation}>Cancel</Button>
              <Button type="submit" variant="primary">
                Check and replace
              </Button>
            </div>
          </form>
        </Dialog>
      )}
      {confirmation && change !== "cloudflare" && (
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
