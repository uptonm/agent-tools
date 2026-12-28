import { type ReactNode, useEffect, useState } from "react";
import type * as DesignKit from "../../../attributes";
import * as builtKit from "../../../built/kit";

const {
  AppShell,
  BottomSheet,
  Breadcrumb,
  Button,
  Card,
  ConfirmDialog,
  CopyField,
  CountBadge,
  DescriptionList,
  Icon,
  InlineAlert,
  InlineCode,
  PageHeader,
  SearchField,
  SegmentedControl,
  Select,
  Sidebar,
  SkeletonRows,
} = builtKit as typeof DesignKit;

const sections = [
  {
    title: "",
    modules: [
      { path: "/approvals", icon: "inbox", label: "Approvals" },
      { path: "/activity", icon: "activity", label: "Activity" },
      { path: "/usage", icon: "clock", label: "Usage" },
    ],
  },
  {
    title: "Workspace",
    modules: [
      { path: "/tasks", icon: "checklist", label: "Tasks" },
      { path: "/specs", icon: "file", label: "Specs" },
      { path: "/connectors", icon: "grid", label: "Connectors" },
      { path: "/agents", icon: "bot", label: "Agents" },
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
const modules = sections.flatMap((section) => section.modules);

const endpoint = "https://tools.example.com/mcp";

type Setting = "Allow" | "Ask" | "Off";
type Agent = {
  id: string;
  name: string;
  provider: "muse" | "claude";
  origin: string;
  returnsTo: string;
  state: string;
  signedIn: string;
  preset: string;
  client: string;
  changed: string;
};

const muse: Agent = {
  id: "muse",
  name: "Muse (Akira)",
  provider: "muse",
  origin: "agent.meta.ai",
  returnsTo: "https://agent.meta.ai/oauth/callback",
  state: "8 min ago",
  signedIn: "Dec 18",
  preset: "Custom",
  client: "Muse web",
  changed: "34 min ago · Mike",
};
const claude: Agent = {
  id: "claude",
  name: "Claude · desktop app",
  provider: "claude",
  origin: "claude.ai",
  returnsTo: "https://claude.ai/api/mcp/auth_callback",
  state: "Yesterday",
  signedIn: "Dec 21",
  preset: "Look only",
  client: "Desktop app",
  changed: "Dec 21 · Mike",
};
const waiting: Agent = {
  ...claude,
  id: "claude-sign-in",
  name: "Claude · web browser",
  client: "Web browser",
  changed: "No permission changes yet",
  state: "3 min ago",
  signedIn: "3 min ago",
  preset: "Custom",
};
const disconnected: Agent = {
  ...claude,
  id: "claude-old",
  name: "Claude · laptop browser",
  client: "Laptop browser",
  signedIn: "Dec 17",
  state: "Disconnected Dec 19",
};
const refusal = {
  ...claude,
  id: "claude-failed",
  name: "Claude · mobile browser",
  client: "Mobile browser",
  clientId: "sample-claude-client",
  state: "Tried Dec 20",
};
const allowed = [muse, claude];
const agents = [...allowed, waiting, disconnected];

const presets = [
  {
    name: "Standard",
    about: "Most agents",
    reads: "12 Allow",
    writes: "2 Allow, 10 Ask",
  },
  {
    name: "Look only",
    about: "Trying one out",
    reads: "12 Allow",
    writes: "Off",
  },
  {
    name: "Assistant",
    about: "Mail, calendar, home",
    reads: "8 Allow",
    writes: "5 Ask",
  },
  {
    name: "Builder",
    about: "Code and projects",
    reads: "6 Allow",
    writes: "1 Allow, 4 Ask",
  },
];

const settings: Setting[] = ["Allow", "Ask", "Off"];
const services = [
  {
    name: "Gmail",
    icon: "mail",
    total: 29,
    extraReads: { muse: 6, claude: 0 },
    tools: [
      { name: "Read mail", kind: "Read", muse: "Allow", claude: "Off" },
      { name: "Send mail", kind: "Write", muse: "Ask", claude: "Off" },
      { name: "Delete mail", kind: "Write", muse: "Off", claude: "Off" },
    ],
  },
  {
    name: "Calendar",
    icon: "calendar",
    total: 22,
    extraReads: { muse: 7, claude: 7 },
    tools: [
      { name: "List events", kind: "Read", muse: "Allow", claude: "Allow" },
      { name: "Create events", kind: "Write", muse: "Ask", claude: "Off" },
    ],
  },
  {
    name: "Drive",
    icon: "drive",
    total: 37,
    extraReads: { muse: 11, claude: 11 },
    tools: [
      { name: "Read files", kind: "Read", muse: "Allow", claude: "Allow" },
      { name: "Share files", kind: "Write", muse: "Off", claude: "Off" },
    ],
  },
  {
    name: "Linear",
    icon: "checklist",
    total: 47,
    extraReads: { muse: 18, claude: 8 },
    tools: [
      { name: "Read issues", kind: "Read", muse: "Allow", claude: "Allow" },
      { name: "Create issues", kind: "Write", muse: "Allow", claude: "Off" },
      { name: "Update issues", kind: "Write", muse: "Ask", claude: "Off" },
    ],
  },
  {
    name: "GitHub",
    icon: "code",
    total: 57,
    extraReads: { muse: 0, claude: 0 },
    tools: [
      { name: "Read pull requests", kind: "Read", muse: "Off", claude: "Off" },
      {
        name: "Merge pull requests",
        kind: "Write",
        muse: "Off",
        claude: "Off",
      },
    ],
  },
] as const;
type Service = (typeof services)[number];
type Tool = (typeof services)[number]["tools"][number];
type Access = (tool: Tool) => Setting;
type ExtraReads = (service: Service) => number;

function serviceCounts(
  service: Service,
  access: Access,
  extraReads: ExtraReads,
) {
  const tools: readonly Tool[] = service.tools;
  const reads =
    extraReads(service) +
    tools.filter((tool) => tool.kind === "Read" && access(tool) === "Allow")
      .length;
  const writeAllow = tools.filter(
    (tool) => tool.kind === "Write" && access(tool) === "Allow",
  ).length;
  const ask = tools.filter((tool) => access(tool) === "Ask").length;
  const writeAsk = tools.filter(
    (tool) => tool.kind === "Write" && access(tool) === "Ask",
  ).length;
  const allow =
    extraReads(service) +
    tools.filter((tool) => access(tool) === "Allow").length;
  return {
    reads,
    writeAllow,
    writeAsk,
    allow,
    ask,
    off: service.total - allow - ask,
  };
}

const events = [
  {
    agent: "muse",
    title: "Created a Linear issue",
    context: "Muse · Allowed",
    time: "8 min ago",
  },
  {
    agent: "muse",
    title: "Changed Gmail sending to Ask",
    context: "Mike · Permission change",
    time: "34 min ago",
  },
  {
    agent: "claude",
    title: "Read a calendar",
    context: "Claude · Allowed",
    time: "Yesterday",
  },
  {
    agent: "claude",
    title: "Paused Claude",
    context: "Mike · Access change",
    time: "Yesterday",
  },
  {
    agent: "claude",
    title: "Approved Claude’s sign-in",
    context: "Mike · Sign-in",
    time: "Dec 21",
  },
];
const linkTo = (id: string) => `#/${id}`;

function CompactRow({
  id,
  name,
  access,
  state,
  action,
}: Pick<Agent, "id" | "name" | "state"> & {
  access?: string;
  action?: ReactNode;
}) {
  return (
    <li className="compact-row">
      <a className="agent-link" href={linkTo(id)}>
        <span className="own-name whole">{name}</span>
      </a>
      {access && <span className="access">{access}</span>}
      <span className="state" aria-live="polite">
        {state}
      </span>
      {action ? (
        <span className="row-action">{action}</span>
      ) : (
        <Icon name="chevron-right" size={14} />
      )}
    </li>
  );
}

function Connect({ first }: { first?: boolean }) {
  return (
    <section className="connect">
      <h2>{first ? "Connect your first agent" : "Connect an agent"}</h2>
      <p>Use Muse, Claude, ChatGPT or another MCP client.</p>
      <ol>
        <li>
          <strong>Add the MCP server</strong>
          <Button
            size="sm"
            icon="external"
            href="https://claude.ai/settings/connectors"
          >
            Add to Claude
          </Button>
          <CopyField label="MCP address" value={endpoint} />
        </li>
        <li>
          <strong>Sign in with your account</strong>
          <p>The agent has no access until you choose its permissions.</p>
        </li>
        <li>
          <strong>Choose permissions in Agents</strong>
          <p>
            Check the sign-in address, choose permissions, then press Allow.
          </p>
        </li>
      </ol>
    </section>
  );
}

function Setup() {
  return (
    <div className="page setup">
      <Connect />
      <section>
        <div className="section-head">
          <h2>Presets</h2>
          <Button size="sm" icon="plus" href="#/new-preset">
            New preset
          </Button>
        </div>
        <p className="subtle">
          Presets are copied when applied. Editing one affects future copies.
        </p>
        <Card flush>
          <ul className="rows">
            {presets.map((preset) => (
              <CompactRow
                key={preset.name}
                id={`preset/${preset.name}`}
                name={preset.name}
                access={preset.about}
                state={`Reads ${preset.reads} · Writes ${preset.writes}`}
              />
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}

function ProviderMark({
  provider,
  size = 32,
}: {
  provider: Agent["provider"];
  size?: number;
}) {
  return (
    <span
      className={`provider-mark ${provider}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {provider === "claude" ? (
        <img src="/claude.svg" alt="" />
      ) : (
        <Icon name="compass" size={Math.round(size * 0.66)} />
      )}
    </span>
  );
}

function Identity({ agent, large }: { agent: Agent; large?: boolean }) {
  return (
    <div className="identity-lockup">
      <ProviderMark provider={agent.provider} size={large ? 42 : 32} />
      <div>
        {large ? (
          <h1>{agent.name}</h1>
        ) : (
          <span className="identity-name">{agent.name}</span>
        )}
        <span className="origin">
          {agent.origin} ·{" "}
          {agent.id === "claude"
            ? `Signed in ${agent.signedIn}`
            : "MCP sign-in"}
        </span>
      </div>
    </div>
  );
}

function PostureTrack({ counts }: { counts: readonly number[] }) {
  return (
    <div className="posture-track" aria-hidden="true">
      {settings.map((setting, i) => (
        <span
          key={setting}
          className={setting.toLowerCase()}
          style={{ flexGrow: counts[i] }}
        />
      ))}
    </div>
  );
}

function Posture({
  access,
  extraReads,
}: {
  access: Access;
  extraReads: ExtraReads;
}) {
  const total = services.reduce((sum, service) => sum + service.total, 0);
  const counts = services.reduce<[number, number, number]>(
    ([allow, ask, off], service) => {
      const count = serviceCounts(service, access, extraReads);
      return [allow + count.allow, ask + count.ask, off + count.off];
    },
    [0, 0, 0],
  );
  return (
    <div className="posture">
      <div className="posture-heading">
        <span>Tool permissions</span>
        <span>{total} tools</span>
      </div>
      <PostureTrack counts={counts} />
      <div className="posture-legend">
        {settings.map((setting, i) => (
          <span key={setting}>
            <strong>{counts[i]}</strong> {setting}
          </span>
        ))}
      </div>
    </div>
  );
}

function AccessSummary({
  access,
  extraReads,
}: {
  access: Access;
  extraReads: ExtraReads;
}) {
  const reads = services
    .filter((service) => serviceCounts(service, access, extraReads).reads > 0)
    .map(({ name }) => name);
  const writes = (setting: Setting) =>
    services.flatMap(({ name, tools }) =>
      tools
        .filter((tool) => tool.kind === "Write" && access(tool) === setting)
        .map((tool) => `${tool.name} in ${name}`),
    );
  const openWrites = writes("Allow");
  const askWrites = writes("Ask");
  return (
    <dl className="access-summary">
      <div>
        <dt>Read without asking</dt>
        <dd>{reads.join(", ") || "None"}</dd>
      </div>
      {askWrites.length > 0 || openWrites.length > 0 ? (
        <>
          <div>
            <dt>Writes ask first</dt>
            <dd>{askWrites.join(" · ") || "None"}</dd>
          </div>
          <div>
            <dt>Write without asking</dt>
            <dd className={openWrites.length ? "open-write" : undefined}>
              {openWrites.join(" · ") || "None"}
            </dd>
          </div>
        </>
      ) : (
        <div>
          <dt>Writes</dt>
          <dd>All off</dd>
        </div>
      )}
    </dl>
  );
}

function Timeline({ agent }: { agent?: Agent }) {
  const shown = agent
    ? events.filter((event) => event.agent === agent.id)
    : events;
  return (
    <section className="timeline">
      <h2>Recent access</h2>
      {shown.length ? (
        <Card flush>
          <ol>
            {shown.map((event) => (
              <li key={event.title}>
                <ProviderMark
                  provider={event.agent === "muse" ? "muse" : "claude"}
                  size={24}
                />
                <div>
                  <strong>{event.title}</strong>
                  <p>{event.context}</p>
                </div>
                <span>{event.time}</span>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <p className="subtle">No tool calls yet.</p>
      )}
    </section>
  );
}

function Permissions({
  access,
  extraReads,
  onChange,
}: {
  access: Access;
  extraReads: ExtraReads;
  onChange: (tool: Tool, setting: Setting) => void;
}) {
  return (
    <section className="service-permissions">
      <h2>Permissions by service</h2>
      <Card flush>
        {services.map((service) => {
          const { name, tools, icon, total } = service;
          const { reads, writeAllow, writeAsk, allow, ask, off } =
            serviceCounts(service, access, extraReads);
          const writePosture = [
            writeAllow ? `${writeAllow} write Allow` : "",
            writeAsk ? `${writeAsk} write Ask` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <details key={name} name="agent-services" open={name === "Gmail"}>
              <summary>
                <Icon name="chevron-right" size={14} />
                <strong className="service-name">
                  <Icon name={icon} size={14} />
                  {name}
                </strong>
                <span className="service-posture">
                  {off === total
                    ? "All off"
                    : `${reads} read Allow · ${writePosture || "Writes off"}`}
                  <PostureTrack counts={[allow, ask, off]} />
                  <span>{total} tools</span>
                </span>
              </summary>
              {(["Read", "Write"] as const).map((kind) => {
                const category = tools.filter((tool) => tool.kind === kind);
                const counts = settings.map(
                  (setting) =>
                    category.filter((tool) => access(tool) === setting).length,
                );
                return (
                  <section key={kind} className="permission-category">
                    <h3>{kind === "Read" ? "Reads" : "Writes"}</h3>
                    <PostureTrack counts={counts} />
                    <ul>
                      {category.map((tool) => (
                        <li key={tool.name}>
                          <strong>{tool.name}</strong>
                          <SegmentedControl
                            label={tool.name}
                            options={settings}
                            value={access(tool)}
                            onChange={(value) =>
                              onChange(tool, value as Setting)
                            }
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </details>
          );
        })}
      </Card>
    </section>
  );
}

export function Sketch() {
  const [route, setRoute] = useState(() =>
    decodeURIComponent(location.hash.slice(2)),
  );
  useEffect(() => {
    function updateRoute() {
      setRoute(decodeURIComponent(location.hash.slice(2)));
      document.querySelector(".frame > .scroll")?.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);
  const view = new URLSearchParams(location.search).get("view");
  const [signInsPaused, setSignInsPaused] = useState(view === "paused");
  const [queuePaused, setQueuePaused] = useState(view === "combined");
  const allPaused = signInsPaused || queuePaused;
  const [paused, setPaused] = useState(() => new Set(["claude"]));
  const [removed, setRemoved] = useState(() => new Set<string>());
  const [showMore, setShowMore] = useState(false);
  const [query, setQuery] = useState("");
  const [discovery, setDiscovery] = useState<Record<string, string>>({});
  const [confirmAgent, setConfirmAgent] = useState<Agent | null>(null);
  const [approvedWaiting, setApprovedWaiting] = useState(false);
  const waitingWithAccess = { ...waiting, state: "Never used" };
  const available = approvedWaiting ? [waitingWithAccess, ...allowed] : allowed;
  const connected = available.filter(({ id }) => !removed.has(id));
  const former = [
    ...available.filter(({ id }) => removed.has(id)),
    disconnected,
  ];
  const hasWaiting = !approvedWaiting && !removed.has(waiting.id);
  const activeAgent =
    connected.find(({ id }) => id === route) ??
    agents.find(({ id }) => id === route);
  const failed = route === refusal.id;
  const preset = presets.find(({ name }) => route === `preset/${name}`);
  const setup = route === "setup";
  const title = activeAgent
    ? "Agent settings"
    : failed
      ? "Connection details"
      : setup
        ? "Setup"
        : preset || route === "new-preset"
          ? "Preset"
          : "Agents";
  const onRoster = title === "Agents";
  const empty = view === "empty";
  const loading = view === "loading";
  const [selectedPresets, setSelectedPresets] = useState<
    Record<string, string>
  >({});
  const [overrides, setOverrides] = useState<Record<string, Setting>>({});
  const accessFor =
    (agent: Agent): Access =>
    (tool) =>
      overrides[`${agent.id}/${tool.name}`] ??
      (agent.id === waiting.id ? "Off" : tool[agent.provider]);
  const extraReadsFor =
    (agent: Agent): ExtraReads =>
    (service) => {
      const presetName = selectedPresets[agent.id];
      if (presetName === "Standard") return service.extraReads.muse;
      if (presetName === "Look only") return service.extraReads.claude;
      return agent.id === waiting.id ? 0 : service.extraReads[agent.provider];
    };
  function applyPreset(agent: Agent, name: string) {
    setSelectedPresets((current) => ({ ...current, [agent.id]: name }));
    if (name === "Custom") return;
    const entries = services
      .flatMap(({ tools }) => [...tools] as Tool[])
      .map((tool) => {
        const setting = name === "Standard" ? tool.muse : tool.claude;
        return [`${agent.id}/${tool.name}`, setting] as const;
      });
    setOverrides((current) => ({ ...current, ...Object.fromEntries(entries) }));
  }
  function changeAccess(agent: Agent, tool: Tool, value: Setting) {
    setOverrides((current) => ({
      ...current,
      [`${agent.id}/${tool.name}`]: value,
    }));
  }
  const stateFor = (agent: Agent) =>
    allPaused ? "Paused for all" : paused.has(agent.id) ? "Paused" : "Active";
  const search = query.trim().toLowerCase();
  const matches = (...words: string[]) =>
    words.join(" ").toLowerCase().includes(search);
  const shownConnected = connected.filter((agent) =>
    matches(agent.name, agent.origin, agent.returnsTo, stateFor(agent), "web"),
  );
  const shownFormer = former.filter((agent) =>
    matches(agent.name, agent.origin, agent.returnsTo, "disconnected web"),
  );
  const showWaiting =
    hasWaiting &&
    matches(waiting.name, waiting.origin, waiting.returnsTo, "waiting web");
  const showRefusal = matches(refusal.name, "sign-in failed web");
  const showHistory = shownFormer.length > 0 || showRefusal;
  function toggle(id: string) {
    setPaused((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function pauseButton(agent: Agent) {
    const resume = paused.has(agent.id);
    return (
      <Button
        size="sm"
        icon={resume ? "play" : "pause"}
        disabled={allPaused}
        aria-label={`${resume ? "Resume" : "Pause"} ${agent.name}`}
        onClick={() => toggle(agent.id)}
      >
        {resume ? "Resume" : "Pause"}
      </Button>
    );
  }
  const permitted = activeAgent && connected.includes(activeAgent);
  const pending = activeAgent === waiting && hasWaiting;

  return (
    <div className="sketch">
      <AppShell
        height="auto"
        sidebar={
          <Sidebar
            active="/agents"
            account={
              <div className="ls-ws">
                <span className="brand">
                  <Icon name="bot" size={14} />
                </span>
                Agent Tools
              </div>
            }
            sections={sections.map(({ title, modules: items }) => ({
              title: title || undefined,
              items: items.map(({ path, icon, label }) => ({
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
          <PageHeader
            title={onRoster ? title : undefined}
            breadcrumb={
              onRoster ? undefined : (
                <Breadcrumb
                  items={[{ label: "Agents", href: "#/" }, { label: title }]}
                />
              )
            }
          />
        }
      >
        {onRoster && (
          <div className="page access-page" key="roster">
            <div className="access-mast">
              <div>
                <h1>Agent access</h1>
                {!empty && !loading && (
                  <p className="subtle">
                    {hasWaiting ? "1 waiting · " : ""}
                    {
                      connected.filter((agent) => stateFor(agent) === "Active")
                        .length
                    }{" "}
                    active ·{" "}
                    {
                      connected.filter((agent) => stateFor(agent) !== "Active")
                        .length
                    }{" "}
                    paused
                  </p>
                )}
              </div>
              <div className="mast-actions">
                {!empty && !loading && (
                  <SearchField
                    placeholder="Search agents"
                    aria-label="Search agents"
                    value={query}
                    onChange={setQuery}
                  />
                )}
                {!empty && !loading && connected.length > 0 && (
                  <Button
                    size="sm"
                    icon={signInsPaused ? "play" : "pause"}
                    onClick={() => setSignInsPaused(!signInsPaused)}
                  >
                    {signInsPaused
                      ? "Resume all sign-ins"
                      : "Pause all sign-ins"}
                  </Button>
                )}
                <Button size="sm" icon="plus" href="#/setup">
                  Connect
                </Button>
              </div>
            </div>
            {loading ? (
              <Card>
                <div role="status" aria-label="Loading agents">
                  <SkeletonRows rows={6} />
                </div>
              </Card>
            ) : empty ? (
              <Card>
                <Connect first />
              </Card>
            ) : (
              <>
                {signInsPaused && (
                  <InlineAlert
                    tone="warning"
                    title="All agent sign-ins are paused"
                  >
                    {queuePaused
                      ? "The combined pause is also on. Resuming sign-ins here leaves that pause in effect."
                      : "Individual pause settings stay in place. T3 workers can keep running and taking new work."}
                  </InlineAlert>
                )}
                <div className="access-layout">
                  <div className="access-main">
                    {showWaiting && (
                      <section className="decision">
                        <div className="decision-heading">
                          <Icon name="inbox" size={16} />
                          <h2>Waiting for your decision</h2>
                          <span>Signed in {waiting.state}</span>
                        </div>
                        <Identity agent={waiting} />
                        <p>
                          This browser starts with all tools Off. Allowing it
                          leaves the desktop sign-in as it is.
                        </p>
                        <div className="detail-actions">
                          <Button
                            size="sm"
                            variant="primary"
                            href={linkTo(waiting.id)}
                          >
                            Choose settings
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirmAgent(waiting)}
                          >
                            Decline
                          </Button>
                        </div>
                      </section>
                    )}
                    {search &&
                      !showWaiting &&
                      !shownConnected.length &&
                      !showHistory && (
                        <p className="subtle" role="status">
                          No agents match your search.
                        </p>
                      )}
                    {shownConnected.length > 0 && (
                      <section>
                        <div className="section-head">
                          <h2>Signed-in agents</h2>
                          <span className="subtle">
                            {shownConnected.length} allowed
                          </span>
                        </div>
                        <div className="agent-cards">
                          {shownConnected.map((agent) => {
                            const state = stateFor(agent);
                            const access = accessFor(agent);
                            const extraReads = extraReadsFor(agent);
                            return (
                              <article className="agent-profile" key={agent.id}>
                                <header>
                                  <a href={linkTo(agent.id)}>
                                    <Identity agent={agent} />
                                  </a>
                                  <span
                                    className={`access-state ${state === "Active" ? "active" : "paused"}`}
                                  >
                                    {state}
                                  </span>
                                </header>
                                <AccessSummary
                                  access={access}
                                  extraReads={extraReads}
                                />
                                <Posture
                                  access={access}
                                  extraReads={extraReads}
                                />
                                <footer>
                                  <span>Last used · {agent.state}</span>
                                  {pauseButton(agent)}
                                </footer>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    )}
                    {showHistory && (
                      <section className="history">
                        <h2>Other sign-ins</h2>
                        <Card flush>
                          <ul className="rows">
                            {shownFormer.map((agent) => (
                              <CompactRow
                                key={agent.id}
                                id={agent.id}
                                name={agent.name}
                                access={`Signed in ${agent.signedIn}`}
                                state={
                                  removed.has(agent.id)
                                    ? "Disconnected just now"
                                    : agent.state
                                }
                              />
                            ))}
                            {showRefusal && (
                              <CompactRow
                                id={refusal.id}
                                name={refusal.name}
                                access="Sign-in failed"
                                state={refusal.state}
                              />
                            )}
                          </ul>
                        </Card>
                      </section>
                    )}
                  </div>
                  <aside className="access-rail">
                    <section className="machine-access">
                      <div className="section-head">
                        <h2>
                          <Icon name="laptop" size={16} /> Queue workers
                        </h2>
                        <span className="access-state machine">
                          Machine access
                        </span>
                      </div>
                      <p>
                        T3 workers run on signed-in machines. The queue can
                        start work while only agent sign-ins are paused.
                      </p>
                      {queuePaused && (
                        <InlineAlert
                          tone="warning"
                          title="Agents and queue are paused"
                        >
                          New starts, worker replies, and merges are held.
                          Running workers and your own CLI sign-in keep working.
                          Separate sign-in and individual pauses stay in place
                          when you resume.
                        </InlineAlert>
                      )}
                      <div className="machine-links">
                        <span>
                          <Icon name="laptop" size={13} /> Managed in Machines
                        </span>
                        <span>
                          <Icon name="checklist" size={13} /> Queue in Tasks
                        </span>
                      </div>
                      <div className="detail-actions">
                        <Button
                          size="sm"
                          icon={queuePaused ? "play" : "pause"}
                          onClick={() => setQueuePaused(!queuePaused)}
                        >
                          {queuePaused
                            ? "Resume agents and queue"
                            : "Pause agents and queue"}
                        </Button>
                      </div>
                    </section>
                    <Timeline />
                  </aside>
                </div>
              </>
            )}
          </div>
        )}
        {activeAgent && (
          <div className="page access-page agent-page" key={activeAgent.id}>
            <header className="profile-heading">
              <Identity agent={activeAgent} large />
              <span
                className={`access-state ${permitted && stateFor(activeAgent) === "Active" ? "active" : "paused"}`}
              >
                {permitted
                  ? stateFor(activeAgent)
                  : pending
                    ? "Waiting"
                    : "Disconnected"}
              </span>
            </header>
            <div className="profile-meta">
              <span>
                Signed in <strong>{activeAgent.signedIn}</strong>
              </span>
              <span>
                Last used <strong>{permitted ? activeAgent.state : "—"}</strong>
              </span>
            </div>
            <div className="access-layout">
              <div className="access-main">
                <section className="effective">
                  <h2>
                    {permitted && stateFor(activeAgent) === "Active"
                      ? "Effective access"
                      : pending
                        ? "Proposed access"
                        : permitted
                          ? "Access when resumed"
                          : "Access removed"}
                  </h2>
                  {!permitted && !pending ? (
                    <p className="subtle">This sign-in has no access.</p>
                  ) : (
                    <>
                      {permitted && stateFor(activeAgent) !== "Active" && (
                        <p className="subtle">
                          Tool calls are blocked while paused.
                        </p>
                      )}
                      <AccessSummary
                        access={accessFor(activeAgent)}
                        extraReads={extraReadsFor(activeAgent)}
                      />
                      <Posture
                        access={accessFor(activeAgent)}
                        extraReads={extraReadsFor(activeAgent)}
                      />
                    </>
                  )}
                </section>
                {(permitted || pending) && (
                  <Permissions
                    access={accessFor(activeAgent)}
                    extraReads={extraReadsFor(activeAgent)}
                    onChange={(tool, value) =>
                      changeAccess(activeAgent, tool, value)
                    }
                  />
                )}
              </div>
              <aside className="access-rail">
                <Timeline agent={activeAgent} />
                <section className="connection-facts">
                  <h2>Sign-in details</h2>
                  <div className="change-fact">
                    <span>Client</span>
                    <strong>{activeAgent.client}</strong>
                  </div>
                  <div className="change-fact">
                    <span>Permissions last changed</span>
                    <strong>
                      {Object.keys(overrides).some((key) =>
                        key.startsWith(`${activeAgent.id}/`),
                      )
                        ? "Just now · Mike"
                        : activeAgent.changed}
                    </strong>
                  </div>
                  {(permitted || pending) && (
                    <>
                      <div className="preset-picker">
                        <span>Preset</span>
                        <Select
                          options={["Custom", "Standard", "Look only"]}
                          value={
                            selectedPresets[activeAgent.id] ??
                            activeAgent.preset
                          }
                          onChange={(name) => applyPreset(activeAgent, name)}
                        />
                      </div>
                      <p className="subtle">
                        A preset copies a starting set of permissions. Later
                        preset edits leave this agent’s access as it is.
                      </p>
                    </>
                  )}
                  <details>
                    <summary>Return address</summary>
                    <span className="own-address whole">
                      {activeAgent.returnsTo}
                    </span>
                  </details>
                </section>
                {permitted && (
                  <section className="connection-facts">
                    <h2>Tool discovery</h2>
                    <Select
                      aria-label="Tool discovery"
                      options={["Automatic", "Every tool", "A search"]}
                      value={discovery[activeAgent.id] ?? "Automatic"}
                      onChange={(value) =>
                        setDiscovery({ ...discovery, [activeAgent.id]: value })
                      }
                    />
                    <p className="subtle">
                      Choose how this agent finds its tools.
                    </p>
                  </section>
                )}
                {(permitted || pending) && (
                  <section className="agent-actions">
                    <h2>{pending ? "Sign-in decision" : "Access controls"}</h2>
                    <p className="subtle">
                      {pending
                        ? "Allow this sign-in with the permissions shown."
                        : "Pause blocks new tool calls and keeps settings. Disconnect removes access."}
                    </p>
                    <div className="detail-actions">
                      {permitted ? (
                        <>
                          {pauseButton(activeAgent)}
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setConfirmAgent(activeAgent)}
                          >
                            Disconnect
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              setApprovedWaiting(true);
                              location.hash = "/";
                            }}
                          >
                            Allow
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setConfirmAgent(activeAgent)}
                          >
                            Decline
                          </Button>
                        </>
                      )}
                    </div>
                  </section>
                )}
              </aside>
            </div>
          </div>
        )}
        {failed && (
          <div className="page diagnosis" key="diagnosis">
            <h1 className="own-name whole">{refusal.name}</h1>
            <Card>
              <DescriptionList
                items={[
                  { label: "Tried", value: "Dec 20" },
                  {
                    label: "Returns to",
                    value: (
                      <span className="own-address whole">
                        {refusal.returnsTo}
                      </span>
                    ),
                  },
                  {
                    label: "Client ID",
                    value: (
                      <span className="own-address whole">
                        {refusal.clientId}
                      </span>
                    ),
                  },
                  {
                    label: "Why",
                    value: (
                      <span>
                        Its sign-in doesn’t name a server. The client must send
                        this server’s address as{" "}
                        <InlineCode>resource</InlineCode>.
                      </span>
                    ),
                  },
                ]}
              />
            </Card>
          </div>
        )}
        {setup && <Setup />}
        {(preset || route === "new-preset") && (
          <div className="page">
            <h1>{preset?.name ?? "New preset"}</h1>
            <Permissions
              access={() => "Off"}
              extraReads={() => 0}
              onChange={() => {}}
            />
          </div>
        )}
      </AppShell>
      <div className="phone-navigation">
        <Button
          variant="ghost"
          icon="menu"
          aria-haspopup="dialog"
          aria-expanded={showMore}
          onClick={() => setShowMore(true)}
        >
          Menu
        </Button>
      </div>
      {showMore && (
        <BottomSheet
          open
          title="Navigation"
          onClose={() => setShowMore(false)}
          items={modules.map(({ path, icon, label }) => ({
            icon,
            label,
            ...(path === "/agents" && {
              onSelect: () => {
                location.hash = "/";
                setShowMore(false);
              },
            }),
          }))}
        />
      )}
      {confirmAgent && (
        <ConfirmDialog
          title={
            confirmAgent === waiting
              ? "Keep this agent out?"
              : "Disconnect this agent?"
          }
          description="It will lose access to Agent Tools."
          confirmLabel={confirmAgent === waiting ? "Don’t allow" : "Disconnect"}
          destructive
          onCancel={() => setConfirmAgent(null)}
          onConfirm={() => {
            setRemoved((before) => new Set([...before, confirmAgent.id]));
            setConfirmAgent(null);
            location.hash = "/";
          }}
        />
      )}
    </div>
  );
}
