import {
  AppShell,
  Badge,
  BottomTabBar,
  BrandMark,
  Button,
  Card,
  CodeBlock,
  ConfirmDialog,
  CountBadge,
  DropdownMenu,
  Icon,
  InlineAlert,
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

type WorkerState = "available" | "cordoned" | "draining" | "stuck" | "drained";

type Workers = {
  state: WorkerState;
  places: number;
  busy: number;
  checkpoints?: { saved: number; total: number };
};

type Machine = {
  name: string;
  system: string;
  since?: string;
  lastUsed?: string;
  home?: boolean;
  revoked?: string;
  workers?: Workers;
};

const sample: Machine[] = [
  {
    name: "Studio MacBook Pro",
    system: "darwin",
    since: "Dec 10",
    lastUsed: "8 min ago",
    workers: { state: "available", places: 4, busy: 2 },
  },
  {
    name: "Home server",
    system: "linux",
    since: "Dec 12",
    lastUsed: "19 min ago",
    home: true,
  },
  {
    name: "Workshop Linux workstation",
    system: "linux",
    since: "Dec 24",
    lastUsed: "4 min ago",
    workers: {
      state: "draining",
      places: 3,
      busy: 1,
      checkpoints: { saved: 2, total: 3 },
    },
  },
  {
    name: "Build Mac mini",
    system: "darwin",
    since: "Dec 21",
    lastUsed: "15 min ago",
    workers: {
      state: "stuck",
      places: 2,
      busy: 1,
      checkpoints: { saved: 1, total: 2 },
    },
  },
  { name: "Old Mac mini", system: "darwin", revoked: "3 days ago" },
];

// Reserved address and a visibly fake code for the sketch.
const command =
  "curl -fsSL https://tools.example/install.sh | AGENT_TOOLS_CODE=EXAMPLE sh -s https://tools.example";
const lifetime = 600;
const wideLayout = "(min-width: 1200px)";

function Ring({ fraction }: { fraction: number }) {
  return (
    <svg
      className="machine-ring"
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
        strokeDasharray={`${fraction * 100} 100`}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}

const workerStates: Record<WorkerState, string> = {
  available: "Accepting work",
  cordoned: "Cordoned",
  draining: "Draining",
  stuck: "Drain timed out",
  drained: "Drained",
};

function MachineRow({
  machine,
  change,
  revoke,
}: {
  machine: Machine;
  change?: (state: WorkerState) => void;
  revoke?: () => void;
}) {
  const workers = machine.revoked ? undefined : machine.workers;
  const state = workers?.state;
  const checkpoints = workers?.checkpoints;
  const used = machine.lastUsed ? `Used ${machine.lastUsed}` : "Never used";
  const actions = [];
  if (state === "available") {
    actions.push({
      label: "Cordon",
      description: "Stop new work. Let current work continue.",
      onSelect: () => change?.("cordoned"),
    });
  }
  if (state === "available" || state === "cordoned") {
    actions.push({
      label: "Drain",
      description: "Cordon and ask running workers to save checkpoints.",
      onSelect: () => change?.("draining"),
    });
  }
  if (state === "cordoned" || state === "stuck" || state === "drained") {
    actions.push({
      label: "Undrain",
      description: "Allow new work. Skipped runs stay skipped.",
      onSelect: () => change?.("available"),
    });
  }

  return (
    <div className={`machine-entry ${state ?? ""}`}>
      <ListRow
        lead={
          <Badge
            tone={workers ? "info" : machine.home ? "success" : "neutral"}
            icon={machine.home ? "home" : workers ? "terminal" : "laptop"}
          >
            {workers ? "T3 worker" : machine.home ? "Home Connection" : "CLI"}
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
            {workers && ` · ${used}`}
          </span>
        }
        trail={
          <span className="machine-state">
            {state ? workerStates[state] : (machine.revoked ?? used)}
          </span>
        }
        actions={
          revoke && (
            <DropdownMenu
              align="end"
              width={236}
              trigger={
                <Button
                  variant="secondary"
                  size="sm"
                  iconEnd="chevron-down"
                  aria-label={`Manage ${machine.name}`}
                >
                  Manage
                </Button>
              }
              items={[
                ...actions,
                ...(actions.length ? ["sep" as const] : []),
                { label: "Revoke access", danger: true, onSelect: revoke },
              ]}
            />
          )
        }
      />
      {workers && (
        <div className="worker-detail">
          <span className="worker-places">
            <strong>
              {workers.busy} of {workers.places}
            </strong>{" "}
            worker places in use
          </span>
          {checkpoints && (
            <span className="worker-checkpoints">
              <Ring fraction={checkpoints.saved / checkpoints.total} />
              {checkpoints.saved} of {checkpoints.total} checkpoints saved
            </span>
          )}
          {state === "cordoned" && (
            <p>
              Nothing new starts. Scheduled runs are recorded as skipped and
              won’t catch up.
            </p>
          )}
          {state === "draining" && (
            <p>Waiting for workers to save. No new work starts.</p>
          )}
          {state === "stuck" && (
            <p>Still cordoned. One worker missed the checkpoint deadline.</p>
          )}
          {state === "drained" && (
            <p>Still cordoned until you choose Undrain.</p>
          )}
        </div>
      )}
    </div>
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
                <Ring fraction={remaining / lifetime} />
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
  const [machines, setMachines] = useState(() => {
    if (view === "empty") return [];
    if (view !== "cordoned" && view !== "drained") return sample;
    return sample.map((machine, index) => {
      if (index !== 0 || !machine.workers) return machine;
      const workers = { ...machine.workers };
      workers.state = view;
      if (view === "drained") {
        workers.checkpoints = { saved: workers.busy, total: workers.busy };
        workers.busy = 0;
      }
      return { ...machine, workers };
    });
  });
  const [revoke, setRevoke] = useState<Machine | null>(null);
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
  const hosts = signedIn.filter((machine) => machine.workers);
  const allCordoned =
    hosts.length > 0 &&
    hosts.every((machine) => machine.workers?.state !== "available");

  function changeWorkerState(machine: Machine, state: WorkerState) {
    setMachines((list) =>
      list.map((item) => {
        if (item.name !== machine.name || !item.workers || item.revoked)
          return item;
        const workers: Workers = {
          ...item.workers,
          state,
          checkpoints: undefined,
        };
        if (state === "draining" && workers.busy > 0) {
          workers.checkpoints = { saved: 0, total: workers.busy };
        }
        if (state === "draining" && workers.busy === 0)
          workers.state = "drained";
        return { ...item, workers };
      }),
    );

    if (state !== "draining") return;
    // A successful checkpoint in the sketch. The seeded examples show a drain in progress and a timeout.
    window.setTimeout(() => {
      setMachines((list) =>
        list.map((item) => {
          if (
            item.name !== machine.name ||
            item.revoked ||
            item.workers?.state !== "draining"
          )
            return item;
          const { busy, places } = item.workers;
          return {
            ...item,
            workers: {
              state: "drained",
              places,
              busy: 0,
              checkpoints: { saved: busy, total: busy },
            },
          };
        }),
      );
    }, 4_000);
  }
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
              <SectionHeader title="Signed in" count={signedIn.length} />
              {allCordoned && (
                <div className="cordon-warning">
                  <InlineAlert
                    tone="warning"
                    title="All worker machines are cordoned"
                  >
                    Nothing new starts. Scheduled runs are recorded as skipped,
                    with no catch-up. Undrain a machine to take new work.
                  </InlineAlert>
                </div>
              )}
              <Card flush>
                {signedIn
                  .slice()
                  .sort(
                    (a, b) =>
                      Number(Boolean(b.workers)) - Number(Boolean(a.workers)),
                  )
                  .map((machine) => (
                    <MachineRow
                      key={machine.name}
                      machine={machine}
                      change={(state) => changeWorkerState(machine, state)}
                      revoke={() => setRevoke(machine)}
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
                  <MachineRow key={machine.name} machine={machine} />
                ))}
              </Card>
            </section>
          )}
        </div>
      </AppShell>
      {setupBesideList && <aside className="machine-rail">{install}</aside>}
      {revoke && (
        <ConfirmDialog
          title="Revoke machine access?"
          description={`${revoke.name} loses access to Agent Tools right away.`}
          confirmLabel="Revoke access"
          destructive
          onCancel={() => setRevoke(null)}
          onConfirm={() => {
            setMachines((list) =>
              list.map((item) =>
                item === revoke ? { ...item, revoked: "Just now" } : item,
              ),
            );
            setRevoke(null);
          }}
        />
      )}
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
