import { useEffect, useState } from "react";
import type * as DesignKit from "../../../attributes";
import * as builtKit from "../../../built/kit";
import claude from "./providers/claude.svg" with { type: "text" };
import codex from "./providers/codex.svg" with { type: "text" };
import grokBuild from "./providers/grok-build.svg" with { type: "text" };

const {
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
} = builtKit as typeof DesignKit;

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
      { path: "/home-connection", icon: "home", label: "Home Connection" },
      { path: "/machines", icon: "laptop", label: "Machines" },
    ],
  },
];

const systems = new Map([
  ["darwin", "macOS"],
  ["linux", "Linux"],
]);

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
    lastUsed: "2 min ago",
    workers: { state: "available", places: 3, busy: 1 },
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
      {systems.get(machine.system) ?? machine.system}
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

function MachineRow({ machine }: { machine: Machine }) {
  return (
    <div className="machine-entry">
      <a
        className="machine-link own-name whole"
        dir="auto"
        href={machineHref(machine)}
      >
        {machine.name}
      </a>
      <span className="row-meta">
        <Meta machine={machine} />
      </span>
      <span className="row-next">
        <Icon name="chevron-right" size={14} />
      </span>
    </div>
  );
}

const providerMarks = { Codex: codex, Claude: claude, "Grok Build": grokBuild };

type Run = {
  task: string;
  model: string;
  provider: keyof typeof providerMarks;
};
const runs: Record<string, Run[]> = {
  "Development VM": [
    {
      task: "Check installation paths",
      model: "GPT-6.2 Sol",
      provider: "Codex",
    },
  ],
  "Studio MacBook Pro": [
    { task: "Check the CLI package", model: "GPT-6.2 Sol", provider: "Codex" },
    { task: "Review approval copy", model: "Sonnet", provider: "Claude" },
  ],
  "Workshop Linux workstation": [
    { task: "Replay connector checks", model: "Opus", provider: "Grok Build" },
    { task: "Run queue tests", model: "GPT-6.2 Sol", provider: "Codex" },
    { task: "Review connector fixtures", model: "Sonnet", provider: "Claude" },
  ],
  "Build Mac mini": [
    { task: "Build and lint", model: "GPT-6.2 Sol", provider: "Codex" },
    {
      task: "Connector integration checks",
      model: "Opus",
      provider: "Grok Build",
    },
  ],
  "Release Mac Studio": [
    { task: "Check release notes", model: "Sonnet", provider: "Claude" },
    { task: "Verify the CLI archive", model: "GPT-6.2 Sol", provider: "Codex" },
  ],
};

function Model({ run }: { run: Run }) {
  return (
    <span className="run-model">
      <img
        src={`data:image/svg+xml;base64,${btoa(providerMarks[run.provider])}`}
        alt={run.provider}
        title={run.provider}
        width="14"
        height="14"
      />
      {run.provider} · {run.model}
    </span>
  );
}

const readings = {
  "Development VM": [
    [34, 37, 38, 41, 40, 46],
    [21, 24, 32, 33, 27, 29],
    [56, 57, 57, 57, 58, 58],
  ],
  "Studio MacBook Pro": [
    [42, 50, 48, 58, 53, 62],
    [18, 35, 32, 49, 33, 38],
    [49, 50, 50, 51, 52, 52],
  ],
  "Workshop Linux workstation": [
    [62, 64, 67, 71, 74, 76],
    [45, 42, 51, 47, 31, 28],
    [65, 66, 66, 67, 68, 68],
  ],
  "Build Mac mini": [
    [58, 63, 72, 81, 91, 92],
    [46, 51, 76, 69, 62, 67],
    [71, 75, 82, 87, 93, 95],
  ],
  "CI Linux host": [
    [31, 27, 23, 21, 20, 18],
    [29, 27, 10, 11, 6, 8],
    [72, 72, 73, 73, 73, 73],
  ],
  "Release Mac Studio": [
    [54, 43, 39, 33, 30, 27],
    [45, 38, 29, 18, 12, 9],
    [49, 50, 50, 50, 51, 51],
  ],
} satisfies Record<string, number[][]>;
const metrics = ["Memory", "CPU", "Disk"];
const pressureLimit = 85;

function Trend({ values, large }: { values: number[]; large?: boolean }) {
  const points = values
    .map((value, i) => `${i * 19 + 2},${30 - value * 0.28}`)
    .join(" ");
  return (
    <svg
      className={large ? "trend large" : "trend"}
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {large && (
        <>
          <path d="M0 2H100 M0 16H100 M0 30H100" className="trend-grid" />
          <line
            x1="0"
            x2="100"
            y1={30 - pressureLimit * 0.28}
            y2={30 - pressureLimit * 0.28}
            className="trend-limit"
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
      <polyline points={points} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Resources({
  machine,
  large,
  compact,
}: {
  machine: Machine;
  large?: boolean;
  compact?: boolean;
}) {
  const history = (readings as Record<string, number[][]>)[machine.name];
  if (!history) return null;
  return (
    <div className={large ? "resources history" : "resources"}>
      {history.map((values, i) => {
        const value = values.at(-1) ?? 0;
        const label = metrics[i];
        return (
          <div
            className={`reading ${value >= pressureLimit ? "high" : ""}`}
            key={label}
          >
            <span title={label}>
              {compact ? label?.[0] : label} <strong>{value}%</strong>
            </span>
            <meter min={0} max={100} value={value} aria-label={label} />
            <Trend values={values} large={large} />
          </div>
        );
      })}
    </div>
  );
}

function Slots({ workers, machine }: { workers: Workers; machine?: string }) {
  return (
    <span
      className={`machine-slots ${workers.state}`}
      role="img"
      aria-label={`${machine ? `${machine}, ` : ""}${workers.busy} of ${workers.places} places in use, ${workerStates[workers.state]}`}
    >
      {Array.from(
        { length: workers.places },
        (_, index) => `place-${index + 1}`,
      ).map((place, index) => (
        <i className={index < workers.busy ? "busy" : undefined} key={place} />
      ))}
    </span>
  );
}

const capacityOrder: WorkerState[] = [
  "available",
  "cordoned",
  "draining",
  "stuck",
  "drained",
];

function FleetCapacity({ hosts }: { hosts: Machine[] }) {
  const groups = capacityOrder.map((state) => {
    const machines = hosts.flatMap(({ name, workers }) =>
      workers?.state === state ? [{ name, workers }] : [],
    );
    return {
      state,
      machines,
      places: machines.reduce(
        (sum, machine) => sum + machine.workers.places,
        0,
      ),
    };
  });
  const total = groups.reduce((sum, group) => sum + group.places, 0);
  const accepting = groups[0]?.places ?? 0;
  const free = (groups[0]?.machines ?? []).reduce(
    (sum, { workers }) => sum + workers.places - workers.busy,
    0,
  );
  return (
    <section
      className={free === 0 ? "capacity no-room" : "capacity"}
      aria-label="Fleet capacity"
    >
      <p className="board-label">Fleet capacity</p>
      <h1>
        <strong>{free}</strong> places ready
      </h1>
      <p className="capacity-total">
        {free} free of {accepting} accepting places · {total} total
      </p>
      <div className="fleet-track">
        {groups
          .flatMap((group) => group.machines)
          .map(({ name, workers }) => (
            <div
              className="fleet-segment"
              key={name}
              title={name}
              style={{ flexGrow: workers.places }}
            >
              <Slots workers={workers} machine={name} />
            </div>
          ))}
      </div>
      <div className="capacity-legend">
        {groups
          .filter((group) => group.state !== "available" && group.places > 0)
          .map((group) => (
            <span className={group.state} key={group.state}>
              <i /> <strong>{group.places}</strong>{" "}
              {group.state === "stuck"
                ? "Timed out"
                : workerStates[group.state]}
            </span>
          ))}
      </div>
      <p className="slot-key">
        <span>
          <i /> In use
        </span>
        <span>
          <i /> Free
        </span>
        <span>
          <i /> Blocked
        </span>
      </p>
    </section>
  );
}

function Attention({
  host,
  change,
}: {
  host: Machine;
  change: (state: WorkerState) => void;
}) {
  const run = runs[host.name]?.at(-1);
  return (
    <section className="needs-you" aria-label="Needs you">
      <p className="board-label">
        <Icon name="alert" size={14} /> Needs you
      </p>
      <div className="attention-heading">
        <a className="attention-name" href={machineHref(host)}>
          {host.name}
        </a>
        <p className="attention-state">Drain timed out · 14:25</p>
      </div>
      {run && (
        <div className="attention-run">
          <strong>{run.task}</strong>
          <Model run={run} />
        </div>
      )}
      {host.workers && (
        <div className="attention-slots">
          <Slots workers={host.workers} />
          {host.workers.checkpoints && (
            <Checkpoints {...host.workers.checkpoints} />
          )}
        </div>
      )}
      <Resources machine={host} />
      <div className="attention-decision">
        <p className="attention-copy">
          Stays cordoned until you Undrain. Skipped runs won’t catch up.
        </p>
        <Button size="sm" onClick={() => change("available")}>
          Undrain
        </Button>
      </div>
    </section>
  );
}

function machineHref(machine: Machine) {
  return `#${machine.name.toLowerCase().replaceAll(" ", "-")}`;
}

function WorkerRow({
  machine,
  change,
  compact,
}: {
  machine: Machine;
  compact: boolean;
  change: (state: WorkerState) => void;
}) {
  const workers = machine.workers;
  if (!workers) return null;
  const active = workers.busy
    ? (runs[machine.name] ?? []).slice(-workers.busy)
    : [];
  return (
    <article className={`fleet-row ${workers.state}`}>
      <div className="fleet-identity">
        <a className="own-name whole" href={machineHref(machine)}>
          {machine.name}
        </a>
        <Meta machine={machine} />
      </div>
      <div className="fleet-places">
        {workers.state !== "available" && <State state={workers.state} />}
        <Slots workers={workers} />
        {workers.checkpoints && <Checkpoints {...workers.checkpoints} />}
      </div>
      <div className="fleet-work">
        {active.length ? (
          active.map((run) => (
            <div className="work-line" key={run.task}>
              <span>{run.task}</span>
              <Model run={run} />
            </div>
          ))
        ) : (
          <span className="machine-meta">No workers running</span>
        )}
      </div>
      <Resources machine={machine} compact={compact} />
      <Actions state={workers.state} change={change} />
    </article>
  );
}

type RecordRow = {
  title: string;
  detail?: string;
  run?: Run;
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
            subtitle={
              <>
                {row.run && <Model run={row.run} />}
                {row.detail && (
                  <span className="record-detail">{row.detail}</span>
                )}
              </>
            }
            trail={<Badge tone={row.tone}>{row.status}</Badge>}
          />
        ))}
      </Card>
    </section>
  );
}

function DrainTimeline({ rows }: { rows: RecordRow[] }) {
  return (
    <section className="detail-group" aria-label="Drain timeline">
      <SectionHeader title="Drain timeline" />
      <Card>
        <ol className="drain-events">
          {rows.map((row) => (
            <li className={row.tone} key={row.title}>
              <span className="event-node" />
              <time>{row.status}</time>
              <div>
                <strong>{row.title}</strong>
                {row.detail && <p>{row.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}

function MachineDetail({
  machine,
  change,
  revoke,
  reroute,
}: {
  machine: Machine;
  reroute: { name: string; free: number }[];
  change: (state: WorkerState) => void;
  revoke: () => void;
}) {
  const workers = machine.revoked ? undefined : machine.workers;
  const timedOut = workers?.state === "stuck";
  const drained = workers?.state === "drained";
  const checkpoints = workers?.checkpoints;
  const exampleWorkers = runs[machine.name] ?? [];
  const access = !machine.revoked && (
    <section className="access-row" aria-label="Machine access">
      <div>
        <strong>Machine access</strong>
        <p>Revoking disconnects this machine immediately.</p>
      </div>
      <Button size="sm" variant="danger" onClick={revoke}>
        Revoke access
      </Button>
    </section>
  );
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
          <div className="impact-grid">
            <section className="detail-capacity" aria-label="Capacity impact">
              <p className="board-label">Capacity impact</p>
              <h2>
                {workers.state === "available"
                  ? workers.places - workers.busy
                  : 0}{" "}
                places open here
              </h2>
              <div className="detail-summary">
                <Slots workers={workers} />
                {checkpoints && <Checkpoints {...checkpoints} />}
              </div>
              {workers.state === "available" ? (
                <p>This machine accepts new work.</p>
              ) : reroute.length > 0 ? (
                <div className="reroute">
                  <p>New work can run on</p>
                  {reroute.map((target) => (
                    <div key={target.name}>
                      <span>{target.name}</span>
                      <strong>{target.free} free</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No other worker machine has a free place. New work waits.</p>
              )}
            </section>
            <section className="resource-panel" aria-label="Resource history">
              <p className="board-label">
                Resource history <span>Last 30 min</span>
              </p>
              <Resources machine={machine} large />
              <p className="history-axis">
                <span>30 min ago</span>
                <span className="threshold-key">
                  {pressureLimit}% pressure line
                </span>
                <span>Now</span>
              </p>
            </section>
          </div>
          <div className="detail-grid">
            <Records
              title="Workers"
              rows={Array.from(
                { length: checkpoints?.total ?? workers.busy },
                (_, index): RecordRow => {
                  const saved = checkpoints && index < checkpoints.saved;
                  return {
                    title: exampleWorkers[index]?.task ?? `Worker ${index + 1}`,
                    run: exampleWorkers[index],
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
              <DrainTimeline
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
            {machine.name === "Build Mac mini" && (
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
            {access}
          </div>
        </>
      )}
      {!workers && access}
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
    if (view === "empty" || view === "making" || view === "ready") return [];
    if (view !== "cordoned" && view !== "drained") return sample;
    return sample.map((machine, index) => {
      if (machine.workers?.state !== "available") return machine;
      if (view === "drained" && index !== 0) return machine;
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
    // Rehearse a successful drain with staged checkpoints on the sample data.
    window.setTimeout(() => {
      setMachines((list) =>
        list.map((item) => {
          const workers = item.workers;
          if (
            item.name !== machine.name ||
            item.revoked ||
            workers?.state !== "draining" ||
            !workers.checkpoints ||
            workers.checkpoints.total < 2
          )
            return item;
          return {
            ...item,
            workers: {
              ...workers,
              busy: 1,
              checkpoints: {
                ...workers.checkpoints,
                saved: workers.checkpoints.total - 1,
              },
            },
          };
        }),
      );
    }, 2_000);
    window.setTimeout(() => {
      setMachines((list) =>
        list.map((item) => {
          if (
            item.name !== machine.name ||
            item.revoked ||
            item.workers?.state !== "draining"
          )
            return item;
          const { busy, places, checkpoints } = item.workers;
          const total = checkpoints?.total ?? busy;
          return {
            ...item,
            workers: {
              state: "drained",
              places,
              busy: 0,
              checkpoints: { saved: total, total },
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
            sections={sections.map(({ title, modules }) => ({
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
              reroute={hosts
                .filter(
                  (host) =>
                    host !== detail &&
                    host.workers?.state === "available" &&
                    host.workers.busy < host.workers.places,
                )
                .map(({ name, workers }) => ({
                  name,
                  free: workers ? workers.places - workers.busy : 0,
                }))}
            />
          ) : (
            <>
              {hosts.length > 0 && (
                <>
                  {allCordoned && (
                    <div className="cordon-warning" role="status">
                      <Icon name="alert" size={14} />
                      <p>
                        <strong>All worker machines cordoned.</strong> Scheduled
                        runs are skipped with no catch-up.
                      </p>
                    </div>
                  )}
                  <div className="fleet-lead">
                    <FleetCapacity hosts={hosts} />
                    {hosts
                      .filter((host) => host.workers?.state === "stuck")
                      .map((host) => (
                        <Attention
                          host={host}
                          key={host.name}
                          change={(state) => changeWorkerState(host, state)}
                        />
                      ))}
                  </div>
                  {[
                    {
                      title: "Accepting work",
                      machines: hosts.filter(
                        (host) => host.workers?.state === "available",
                      ),
                    },
                    {
                      title: "Cordoned & draining",
                      machines: hosts.filter(
                        (host) => host.workers?.state !== "available",
                      ),
                    },
                  ]
                    .filter((group) => group.machines.length)
                    .map((group) => (
                      <section
                        className="fleet-group"
                        key={group.title}
                        aria-label={group.title}
                      >
                        <SectionHeader
                          title={group.title}
                          count={group.machines.length}
                        />
                        <Card flush>
                          {group.machines.map((machine, index) => (
                            <WorkerRow
                              compact={index > 0}
                              machine={machine}
                              key={machine.name}
                              change={(state) =>
                                changeWorkerState(machine, state)
                              }
                            />
                          ))}
                        </Card>
                      </section>
                    ))}
                </>
              )}
              <div className="fleet-utilities">
                {otherMachines.length > 0 && (
                  <details className="quiet-section">
                    <summary>
                      Other signed-in machines{" "}
                      <CountBadge count={otherMachines.length} />
                    </summary>
                    <Card flush>
                      {otherMachines.map((machine) => (
                        <MachineRow key={machine.name} machine={machine} />
                      ))}
                    </Card>
                  </details>
                )}
                <details
                  className="quiet-section"
                  open={
                    signedIn.length === 0 ||
                    view === "ready" ||
                    view === "making"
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
                        <MachineRow key={machine.name} machine={machine} />
                      ))}
                    </Card>
                  </details>
                )}
              </div>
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
            ...tabs.map(({ path, icon, label }) => ({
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
