import {
  AppIconTile,
  AppShell,
  Badge,
  BottomTabBar,
  Button,
  Card,
  Checkbox,
  CodeBlock,
  CountBadge,
  DescriptionList,
  Dialog,
  Icon,
  IconButton,
  InlineAlert,
  InlineCode,
  ListRow,
  PageHeader,
  SegmentedControl,
  Sidebar,
} from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";

const title = "Home Connection";
const pageId = "/home-connection";
const machine = "Studio server";
const scene = new URLSearchParams(location.search).get("scene");
const setup = scene === "setup";
const offline = scene === "offline";
const outdated = scene === "outdated";

const connected = [
  {
    name: "Home Assistant",
    logo: "assistant",
    problem: "The server timed out.",
  },
  { name: "Sonos", logo: "sonos" },
  { name: "Beszel", logo: "beszel" },
];
const discoverable = [
  { name: "UniFi", logo: "unifi" },
  { name: "UniFi Protect", logo: "protect" },
];
const answering = connected.filter(({ problem }) => !problem).length;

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
  detail,
}: {
  icon: string;
  name: string;
  detail: string;
}) {
  return (
    <div className="path-node">
      <AppIconTile icon={icon} name={name} size={36} />
      <div>
        <strong>{name}</strong>
        <p>{detail}</p>
      </div>
    </div>
  );
}

function Path() {
  return (
    <Card title={<h2>Connection path</h2>}>
      <div className="connection-path">
        <PathNode icon="cloud" name="Agent Tools" detail="Hosted app" />
        <div className="path-edge">
          <Badge tone={offline ? "danger" : "info"} icon="lock">
            {offline ? "Tunnel offline" : "Private tunnel"}
          </Badge>
        </div>
        <PathNode icon="server" name={machine} detail="Machine at home" />
        <div className="path-edge">
          <Badge tone="neutral">Home network</Badge>
        </div>
        <PathNode
          icon="home"
          name="Your devices"
          detail={offline ? "Can’t be reached" : "3 local connectors"}
        />
      </div>
    </Card>
  );
}

function Command({ code }: { code: string }) {
  const [wrap, setWrap] = useState(true);
  return (
    <div className={wrap ? "connection-code wrap" : "connection-code"}>
      <CodeBlock code={code} title="Terminal" plain lineNumbers={false} />
      <Checkbox label="Wrap lines" checked={wrap} onChange={setWrap} />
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
    <>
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
          {connected.map(({ name, logo, problem }) => (
            <div key={logo} className={problem ? "needs-attention" : undefined}>
              <ListRow
                lead={
                  <AppIconTile
                    name={name}
                    src={`/logos/${logo}.svg`}
                    size={32}
                  />
                }
                title={name}
                subtitle={problem}
                two
                trail={
                  <span className={problem ? "row-state problem" : "row-state"}>
                    {problem ? "Not answering" : "Answering"}
                  </span>
                }
                actions={
                  problem && (
                    <Button size="sm" onClick={() => show(name, problem)}>
                      Open
                      <span className="ls-sr"> {name}</span>
                    </Button>
                  )
                }
              />
            </div>
          ))}
        </div>
      </Card>
      <Card title={<h2>Find on your network</h2>} flush>
        <div className="connection-rows">
          {discoverable.map(({ name, logo }) => (
            <div key={logo}>
              <ListRow
                lead={
                  <AppIconTile
                    name={name}
                    src={`/logos/${logo}.svg`}
                    size={32}
                  />
                }
                title={name}
                two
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
        <p className="discovery-note">A search takes up to 10 seconds.</p>
      </Card>
    </>
  );
}

function Details({ show }: { show: (title: string, message: string) => void }) {
  return (
    <div className="connection-stack">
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
            { label: "Last seen", value: offline ? "18 min ago" : "Just now" },
          ]}
        />
      </Card>
      <Card title={<h2>Locks</h2>} flush>
        <div className="connection-rows">
          <div>
            <ListRow
              title="Cloudflare"
              subtitle={<InlineCode>••••a7f2</InlineCode>}
              trail={<span className="row-state">Expires in 24 days</span>}
              actions={
                <Button
                  size="sm"
                  onClick={() =>
                    show(
                      "Replace Cloudflare’s key",
                      "The new key is checked before the current one is replaced.",
                    )
                  }
                >
                  Replace<span className="ls-sr"> Cloudflare’s key</span>
                </Button>
              }
            />
          </div>
          <div>
            <ListRow
              title="Agent Tools"
              subtitle={<InlineCode>••••9c4e</InlineCode>}
              actions={
                <Button
                  size="sm"
                  onClick={() =>
                    show(
                      "Replace Agent Tools’ key",
                      "The machine at home needs the new key to answer calls.",
                    )
                  }
                >
                  Replace<span className="ls-sr"> Agent Tools’ key</span>
                </Button>
              }
            />
          </div>
        </div>
      </Card>
      <div>
        <Button
          variant="ghost"
          icon="trash"
          onClick={() =>
            show(
              "Remove Home Connection",
              "Local connectors stop working right away. The tunnel, DNS record, application and service token stay on Cloudflare.",
            )
          }
        >
          Remove Home Connection…
        </Button>
      </div>
    </div>
  );
}

export function Sketch() {
  const [view, setView] = useState("overview");
  const [railOpen, setRailOpen] = useState(true);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<{ title: string; text: string }>();
  const show = (title: string, text: string) => setMessage({ title, text });
  const details = <Details show={show} />;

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
      {offline && (
        <InlineAlert tone="danger" title="Local connectors are unavailable">
          Check that {machine} is on and that the Cloudflare Tunnel is running.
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
      <Path />
      {!offline && <ConnectorRows show={show} />}
    </>
  );

  return (
    <div
      className={`connection-shell${railOpen && !setup ? " show-rail" : ""}`}
    >
      {!setup && (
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
            title={setup ? "Set up Home Connection" : title}
            meta={
              !setup && (
                <Badge
                  tone={offline ? "danger" : checking ? "info" : "success"}
                >
                  {checking ? "Checking…" : offline ? "Offline" : "Online"}
                </Badge>
              )
            }
            actions={
              !setup && (
                <>
                  {!railOpen && (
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
                    Check now
                  </Button>
                </>
              )
            }
          />
        }
      >
        <div className="connection-content">
          <p className="connection-intro">
            Private access to your local connectors.
          </p>
          {!setup && (
            <div className="connection-switch">
              <SegmentedControl
                label="Home Connection view"
                value={view}
                onChange={setView}
                options={[
                  { label: "Overview", value: "overview" },
                  { label: "Details", value: "details" },
                ]}
              />
            </div>
          )}
          <div
            className="connection-stack connection-overview"
            data-current={view === "overview"}
          >
            {overview}
          </div>
          {!setup && (
            <div
              className="connection-inline-details"
              data-current={view === "details"}
            >
              {details}
            </div>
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
