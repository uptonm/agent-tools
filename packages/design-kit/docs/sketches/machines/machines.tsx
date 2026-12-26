import {
  AppShell,
  BackLink,
  Badge,
  BottomTabBar,
  BrandMark,
  Button,
  Card,
  CodeBlock,
  ConfirmDialog,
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

const usagePage = { path: "/usage", icon: "clock", label: "Usage" };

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
  {
    name: "CI Linux host",
    system: "linux",
    since: "Dec 8",
    lastUsed: "1 hour ago",
    workers: { state: "cordoned", places: 4, busy: 0 },
  },
  {
    name: "Release Mac Studio",
    system: "darwin",
    since: "Dec 16",
    lastUsed: "43 min ago",
    workers: {
      state: "drained",
      places: 2,
      busy: 0,
      checkpoints: { saved: 2, total: 2 },
    },
  },
  {
    name: "Travel MacBook Air",
    system: "darwin",
    since: "Dec 3",
    lastUsed: "Yesterday",
  },
  {
    name: "Development VM",
    system: "linux",
    since: "Dec 18",
    lastUsed: "2 hours ago",
  },
  { name: "Test Mac mini", system: "darwin", since: "Dec 25" },
  {
    name: "Archive workstation",
    system: "linux",
    since: "Dec 6",
    lastUsed: "4 days ago",
  },
  { name: "Old Mac mini", system: "darwin", revoked: "3 days ago" },
  { name: "Temporary Linux VM", system: "linux", revoked: "1 week ago" },
];

// Reserved address and a visibly fake code for the sketch.
const command =
  "curl -fsSL https://tools.example/install.sh | AGENT_TOOLS_CODE=EXAMPLE sh -s https://tools.example";
const lifetime = 600;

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

const tones = {
  available: "success",
  cordoned: "neutral",
  draining: "warning",
  stuck: "danger",
  drained: "info",
} as const;

function State({ state }: { state: WorkerState }) {
  return <Badge tone={tones[state]}>{workerStates[state]}</Badge>;
}

function Actions({
  state,
  change,
}: {
  state: WorkerState;
  change: (state: WorkerState) => void;
}) {
  return (
    <div className="row-actions">
      {state === "available" && (
        <Button size="sm" onClick={() => change("cordoned")}>
          Cordon
        </Button>
      )}
      {(state === "available" || state === "cordoned") && (
        <Button size="sm" onClick={() => change("draining")}>
          Drain
        </Button>
      )}
      {state !== "available" && state !== "draining" && (
        <Button size="sm" onClick={() => change("available")}>
          Undrain
        </Button>
      )}
    </div>
  );
}

function Checkpoints({ saved, total }: { saved: number; total: number }) {
  return (
    <span className="checkpoint">
      <Ring fraction={saved / total} />
      <span>
        {saved} of {total} checkpoints saved
      </span>
    </span>
  );
}

function Meta({ machine }: { machine: Machine }) {
  return (
    <span className="machine-meta">
      {systemName(machine.system)}
      {machine.home && " · Home Connection only"}
      {machine.since && ` · Since ${machine.since}`}
      {machine.revoked
        ? ` · Revoked ${machine.revoked}`
        : machine.lastUsed
          ? ` · Used ${machine.lastUsed}`
          : " · Never used"}
    </span>
  );
}

function MachineRow({
  machine,
  change,
}: {
  machine: Machine;
  change: (state: WorkerState) => void;
}) {
  const workers = machine.revoked ? undefined : machine.workers;
  return (
    <div className={`machine-entry ${workers?.state ?? ""}`}>
      <a
        className="machine-link own-name whole"
        dir="auto"
        href={`#${machine.name.toLowerCase().replaceAll(" ", "-")}`}
      >
        {machine.name}
      </a>
      <span className="row-meta">
        <Meta machine={machine} />
      </span>
      {workers && (
        <>
          <span className="row-state">
            <State state={workers.state} />
          </span>
          <span className="row-usage">
            <span>
              <strong>
                {workers.busy}/{workers.places}
              </strong>{" "}
              places
            </span>
            {workers.checkpoints && <Checkpoints {...workers.checkpoints} />}
          </span>
          <Actions state={workers.state} change={change} />
        </>
      )}
      <span className="row-next">
        <Icon name="chevron-right" size={14} />
      </span>
    </div>
  );
}

type RecordRow = {
  title: string;
  detail?: string;
  status: string;
  tone: "success" | "danger" | "warning" | "neutral";
};

function Records({ title, rows }: { title: string; rows: RecordRow[] }) {
  return (
    <section className="detail-group" aria-label={title}>
      <SectionHeader title={title} />
      <Card flush>
        {rows.map((row) => (
          <ListRow
            key={row.title}
            title={row.title}
            subtitle={row.detail}
            trail={<Badge tone={row.tone}>{row.status}</Badge>}
          />
        ))}
      </Card>
    </section>
  );
}

function MachineDetail({
  machine,
  change,
  revoke,
}: {
  machine: Machine;
  change: (state: WorkerState) => void;
  revoke: () => void;
}) {
  const workers = machine.revoked ? undefined : machine.workers;
  const timedOut = workers?.state === "stuck";
  const drained = workers?.state === "drained";
  const checkpoints = workers?.checkpoints;
  const exampleWorkers = [
    "Build and lint",
    "Connector integration checks",
    "Check the CLI package",
    "Review test results",
  ];
  return (
    <div className={`machine-detail ${workers?.state ?? ""}`}>
      <section className="detail-heading">
        <div>
          <h1 className="own-name whole" dir="auto">
            {machine.name}
          </h1>
          <Meta machine={machine} />
        </div>
        {workers && (
          <div className="detail-actions">
            <State state={workers.state} />
            <Actions state={workers.state} change={change} />
          </div>
        )}
      </section>
      {workers && (
        <>
          <div className="detail-summary">
            <span>
              <strong>
                {workers.busy} of {workers.places}
              </strong>{" "}
              worker places in use
            </span>
            {checkpoints && <Checkpoints {...checkpoints} />}
          </div>
          <div className="detail-grid">
            <Records
              title="Workers"
              rows={Array.from(
                { length: checkpoints?.total ?? workers.busy },
                (_, index): RecordRow => {
                  const saved = checkpoints && index < checkpoints.saved;
                  return {
                    title: exampleWorkers[index] ?? `Worker ${index + 1}`,
                    detail: saved
                      ? "Checkpoint saved · Worker stopped"
                      : "Worker running",
                    status: saved
                      ? "Saved"
                      : timedOut
                        ? "Timed out"
                        : checkpoints
                          ? "Saving"
                          : "Running",
                    tone: saved
                      ? "success"
                      : timedOut
                        ? "danger"
                        : checkpoints
                          ? "warning"
                          : "neutral",
                  };
                },
              ).concat(
                !checkpoints && workers.busy === 0
                  ? [
                      {
                        title: "No workers running",
                        status: "Idle",
                        tone: "neutral",
                      },
                    ]
                  : [],
              )}
            />
            {checkpoints && (
              <Records
                title="Drain timeline"
                rows={[
                  {
                    title: "Cordon and request checkpoints",
                    status: "14:20",
                    tone: "neutral",
                  },
                  {
                    title: `${checkpoints.saved} of ${checkpoints.total} checkpoints saved`,
                    status: "14:21",
                    tone: "neutral",
                  },
                  {
                    title: timedOut
                      ? "Checkpoint deadline passed"
                      : drained
                        ? "Drain complete"
                        : "Checkpoint deadline",
                    detail: timedOut
                      ? "Machine stays cordoned until you choose Undrain."
                      : "New work stays paused until you choose Undrain.",
                    status: drained ? "14:22" : "14:25",
                    tone: timedOut ? "danger" : "neutral",
                  },
                ]}
              />
            )}
            {workers.state !== "available" && (
              <div className="skipped-runs">
                <Records
                  title="Scheduled runs"
                  rows={[
                    {
                      title: "Refresh connector status",
                      detail: "Today at 14:30",
                      status: "Skipped",
                      tone: "neutral",
                    },
                    {
                      title: "Check for CLI updates",
                      detail: "Today at 14:45",
                      status: "Skipped",
                      tone: "neutral",
                    },
                  ]}
                />
                <p>
                  Recorded while cordoned. Skipped runs won’t catch up after
                  Undrain.
                </p>
              </div>
            )}
          </div>
        </>
      )}
      {!machine.revoked && (
        <section className="access-row" aria-label="Machine access">
          <div>
            <strong>Machine access</strong>
            <p>Revoking disconnects this machine immediately.</p>
          </div>
          <Button size="sm" variant="danger" onClick={revoke}>
            Revoke access
          </Button>
        </section>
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
            size="sm"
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
  const [selected, setSelected] = useState(() => location.hash.slice(1));
  useEffect(() => {
    function sync() {
      setSelected(location.hash.slice(1));
      document.querySelector(".frame > .scroll")?.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const detail = machines.find(
    (machine) => machine.name.toLowerCase().replaceAll(" ", "-") === selected,
  );
  useEffect(() => {
    if (expires === null) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(tick);
  }, [expires]);

  const signedIn = machines.filter((machine) => !machine.revoked);
  const revoked = machines.filter((machine) => machine.revoked);
  const hosts = signedIn.filter((machine) => machine.workers);
  const otherMachines = signedIn.filter((machine) => !machine.workers);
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
              items: [...modules, ...(title ? [] : [usagePage])].map(
                ({ path, icon, label }) => ({
                  id: path,
                  icon,
                  label,
                  trail:
                    path === "/approvals" ? (
                      <CountBadge count={2} label="waiting" />
                    ) : undefined,
                }),
              ),
            }))}
          />
        }
        header={
          detail ? (
            <PageHeader breadcrumb={<BackLink href="#">Machines</BackLink>} />
          ) : (
            <PageHeader title="Machines" />
          )
        }
      >
        <div className="machine-content">
          {detail ? (
            <MachineDetail
              machine={detail}
              change={(state) => changeWorkerState(detail, state)}
              revoke={() => setRevoke(detail)}
            />
          ) : (
            <>
              <section aria-label="Signed in">
                <SectionHeader title="Signed in" count={signedIn.length} />
                {allCordoned && (
                  <div className="cordon-warning" role="status">
                    <Icon name="alert" size={14} />
                    <p>
                      <strong>All worker machines cordoned.</strong> Scheduled
                      runs are skipped with no catch-up.
                    </p>
                  </div>
                )}
                {signedIn.length > 0 && (
                  <Card flush>
                    {[
                      {
                        title: "T3 worker machines",
                        machines: hosts,
                        workers: true,
                      },
                      {
                        title: "Other machines",
                        machines: otherMachines,
                        workers: false,
                      },
                    ]
                      .filter((group) => group.machines.length > 0)
                      .map((group) => (
                        <section
                          className="machine-group"
                          key={group.title}
                          aria-label={group.title}
                        >
                          <div className="machine-group-head">
                            <h3>{group.title}</h3>
                            {group.workers && (
                              <>
                                <span className="group-state">State</span>
                                <span className="group-places">Places</span>
                                <span className="group-checkpoints">
                                  Checkpoints
                                </span>
                              </>
                            )}
                          </div>
                          {group.machines.map((machine) => (
                            <MachineRow
                              key={machine.name}
                              machine={machine}
                              change={(state) =>
                                changeWorkerState(machine, state)
                              }
                            />
                          ))}
                        </section>
                      ))}
                  </Card>
                )}
              </section>
              <details
                className="quiet-section"
                open={
                  signedIn.length === 0 || view === "ready" || view === "making"
                }
              >
                <summary>
                  <Icon name="plus" size={15} />
                  <span>Add a machine</span>
                  <Icon name="chevron-right" size={14} />
                </summary>
                {install}
              </details>
              {revoked.length > 0 && (
                <details className="quiet-section">
                  <summary>
                    <Icon name="history" size={15} />
                    <span>Revoked</span>
                    <CountBadge count={revoked.length} />
                    <Icon name="chevron-right" size={14} />
                  </summary>
                  <Card flush>
                    {revoked.map((machine) => (
                      <MachineRow
                        key={machine.name}
                        machine={machine}
                        change={() => {}}
                      />
                    ))}
                  </Card>
                </details>
              )}
            </>
          )}
        </div>
      </AppShell>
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
