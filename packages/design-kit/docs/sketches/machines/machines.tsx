import {
  AppShell,
  Badge,
  BottomTabBar,
  BrandMark,
  Button,
  Card,
  CodeBlock,
  CountBadge,
  Icon,
  InlineCode,
  ListRow,
  PageHeader,
  SectionHeader,
  Sidebar,
  Switch,
} from "@agent-tools/design-kit";
import { useEffect, useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import { systemName } from "../../../../../apps/mcp/server/system-name";

type Machine = {
  name: string;
  system: string;
  since?: string;
  lastUsed?: string;
  home?: boolean;
  revoked?: string;
};

const sample: Machine[] = [
  {
    name: "Studio MacBook Pro",
    system: "darwin",
    since: "Dec 10",
    lastUsed: "8 min ago",
  },
  {
    name: "Home server",
    system: "linux",
    since: "Dec 12",
    lastUsed: "19 min ago",
    home: true,
  },
  { name: "Workshop Linux workstation", system: "linux", since: "Dec 24" },
  { name: "Old Mac mini", system: "darwin", revoked: "3 days ago" },
];

// Reserved address and a visibly fake code for the sketch.
const command =
  "curl -fsSL https://tools.example/install.sh | AGENT_TOOLS_CODE=EXAMPLE sh -s https://tools.example";
const lifetime = 600;
const wideLayout = "(min-width: 1200px)";

function MachineRow({
  machine,
  revoke,
}: {
  machine: Machine;
  revoke: () => void;
}) {
  return (
    <ListRow
      lead={
        <Badge
          tone={machine.home ? "success" : "info"}
          icon={machine.home ? "home" : "laptop"}
        >
          {machine.home ? "Home Connection" : "CLI"}
        </Badge>
      }
      title={
        <span className="own-name whole" dir="auto">
          {machine.name}
        </span>
      }
      subtitle={
        <span dir="auto">
          {systemName(machine.system)}
          {machine.since && !machine.revoked && ` · Since ${machine.since}`}
        </span>
      }
      trail={
        <span className="machine-state">
          {machine.revoked
            ? machine.revoked
            : machine.lastUsed
              ? `Used ${machine.lastUsed}`
              : "Never used"}
        </span>
      }
      actions={
        !machine.revoked && (
          <Button
            variant="danger"
            size="sm"
            onClick={revoke}
            aria-label={`Revoke ${machine.name}`}
          >
            Revoke
          </Button>
        )
      }
    />
  );
}

function Install({
  making,
  seconds,
  make,
}: {
  making: boolean;
  seconds: number | null;
  make: () => void;
}) {
  const [wrap, setWrap] = useState(true);
  const remaining = seconds === null ? null : Math.max(0, seconds);
  return (
    <section className="machine-install" aria-label="Add a machine">
      <SectionHeader title="Add a machine" />
      <Card>
        <div className="install-body">
          <p>
            Install the CLI in <InlineCode>~/.local/bin</InlineCode> on Linux or
            a Mac with Apple silicon. Open the link it prints, check the code
            and press Connect.
          </p>
          <p>
            Already installed? Run <InlineCode>agent-tools login</InlineCode>.
          </p>
          <Button
            variant="primary"
            size="lg"
            icon="terminal"
            loading={making}
            onClick={make}
          >
            {making ? "Making it…" : "Make an install command"}
          </Button>
          {remaining !== null && remaining > 0 && (
            <div className="install-ready">
              <div className="install-time" role="status">
                <svg
                  viewBox="0 0 16 16"
                  width="16"
                  height="16"
                  aria-hidden="true"
                >
                  <circle cx="8" cy="8" r="6.5" className="ring-track" />
                  <circle
                    cx="8"
                    cy="8"
                    r="6.5"
                    pathLength="100"
                    strokeDasharray={`${(remaining / lifetime) * 100} 100`}
                    transform="rotate(-90 8 8)"
                  />
                </svg>
                <span>{Math.ceil(remaining / 60)} min left</span>
              </div>
              <p>Paste this on the new machine. It works once.</p>
              <div className={wrap ? "install-code wrap" : "install-code"}>
                <CodeBlock
                  code={command}
                  title="Install command"
                  lineNumbers={false}
                  copy
                />
              </div>
              <Switch label="Wrap command" checked={wrap} onChange={setWrap} />
            </div>
          )}
          {remaining === 0 && (
            <p role="status">
              This command expired. Make a new one to connect.
            </p>
          )}
        </div>
      </Card>
    </section>
  );
}

export function Machines({ mark }: { mark: string }) {
  const view = new URLSearchParams(location.search).get("view");
  const [machines, setMachines] = useState(view === "empty" ? [] : sample);
  const [making, setMaking] = useState(view === "making");
  const [expires, setExpires] = useState(
    view === "ready" ? Date.now() + 8 * 60_000 : null,
  );
  const [now, setNow] = useState(Date.now);
  const [wide, setWide] = useState(() => matchMedia(wideLayout).matches);
  useEffect(() => {
    const media = matchMedia(wideLayout);
    const sync = () => setWide(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (expires === null) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(tick);
  }, [expires]);

  const signedIn = machines.filter((machine) => !machine.revoked);
  const revoked = machines.filter((machine) => machine.revoked);
  const setupBesideList = wide && machines.length > 0;
  const install = (
    <Install
      making={making}
      seconds={expires === null ? null : Math.ceil((expires - now) / 1_000)}
      make={() => {
        setMaking(true);
        setExpires(null);
        window.setTimeout(() => {
          const time = Date.now();
          setNow(time);
          setExpires(time + lifetime * 1_000);
          setMaking(false);
        }, 600);
      }}
    />
  );

  return (
    <div className="machines-shell">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            account={
              <div className="ls-ws">
                <BrandMark src={mark} size={20} />
                <span>Agent Tools</span>
                <Icon name="chevron-down" size={12} color="text-muted" />
              </div>
            }
            active="/machines"
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: modules.map(({ path, icon, label }) => ({
                id: path,
                icon,
                label,
                trail:
                  path === "/approvals" ? (
                    <CountBadge count={2} label="waiting" />
                  ) : undefined,
              })),
            }))}
          />
        }
        header={<PageHeader title="Machines" />}
      >
        <div className="machine-content">
          {signedIn.length > 0 && (
            <section aria-label="Signed in">
              <SectionHeader
                title="Signed in"
                count={signedIn.length}
                description="Revoke a machine you don’t recognize. It loses access right away."
              />
              <Card flush>
                {signedIn.map((machine) => (
                  <MachineRow
                    key={machine.name}
                    machine={machine}
                    revoke={() =>
                      setMachines((list) =>
                        list.map((item) =>
                          item === machine
                            ? { ...item, revoked: "Just now" }
                            : item,
                        ),
                      )
                    }
                  />
                ))}
              </Card>
            </section>
          )}
          {!setupBesideList && install}
          {revoked.length > 0 && (
            <section aria-label="Revoked">
              <SectionHeader title="Revoked" count={revoked.length} />
              <Card flush>
                {revoked.map((machine) => (
                  <MachineRow
                    key={machine.name}
                    machine={machine}
                    revoke={() => {}}
                  />
                ))}
              </Card>
            </section>
          )}
        </div>
      </AppShell>
      {setupBesideList && <aside className="machine-rail">{install}</aside>}
      <div className="machines-tabs">
        <BottomTabBar
          active="more"
          items={[
            ...TABS.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? 2 : 0,
            })),
            { id: "more", icon: "menu", label: "More" },
          ]}
        />
      </div>
    </div>
  );
}
