import {
  AppShell,
  Avatar,
  BottomSheet,
  BottomTabBar,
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
  SegmentedControl,
  Select,
  Sidebar,
  SkeletonRows,
} from "@agent-tools/design-kit";
import { type ReactNode, useEffect, useState } from "react";
import { MORE, SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";

const usagePage = { path: "/usage", icon: "clock", label: "Usage" };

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
};
const claude: Agent = {
  id: "claude",
  name: "Claude",
  provider: "claude",
  origin: "claude.ai",
  returnsTo: "https://claude.ai/api/mcp/auth_callback",
  state: "Yesterday",
  signedIn: "Dec 21",
  preset: "Look only",
};
const waiting: Agent = {
  ...claude,
  id: "claude-sign-in",
  name: "Claude · new sign-in",
  state: "3 min ago",
  signedIn: "3 min ago",
  preset: "Custom",
};
const disconnected: Agent = {
  ...claude,
  id: "claude-old",
  name: "Claude · previous sign-in",
  state: "Disconnected Dec 19",
};
const refusal = {
  ...claude,
  id: "claude-failed",
  name: "Claude · failed sign-in",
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
    tools: [
      { name: "Read mail", kind: "Read", muse: "Allow", claude: "Off" },
      { name: "Send mail", kind: "Write", muse: "Ask", claude: "Off" },
      { name: "Delete mail", kind: "Write", muse: "Off", claude: "Off" },
    ],
  },
  {
    name: "Calendar",
    tools: [
      { name: "List events", kind: "Read", muse: "Allow", claude: "Allow" },
      { name: "Create events", kind: "Write", muse: "Ask", claude: "Off" },
    ],
  },
  {
    name: "Drive",
    tools: [
      { name: "Read files", kind: "Read", muse: "Allow", claude: "Allow" },
      { name: "Share files", kind: "Write", muse: "Off", claude: "Off" },
    ],
  },
  {
    name: "Linear",
    tools: [
      { name: "Read issues", kind: "Read", muse: "Allow", claude: "Allow" },
      { name: "Create issues", kind: "Write", muse: "Allow", claude: "Off" },
      { name: "Update issues", kind: "Write", muse: "Ask", claude: "Off" },
    ],
  },
  {
    name: "GitHub",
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
type Tool = (typeof services)[number]["tools"][number];
type Access = (tool: Tool) => Setting;

const events = [
  {
    agent: "muse",
    title: "Created a Linear issue",
    context: "Muse · Allowed",
    time: "8 min ago",
    icon: "checklist",
  },
  {
    agent: "muse",
    title: "Changed Gmail sending to Ask",
    context: "Mike · Permission change",
    time: "34 min ago",
    icon: "settings",
  },
  {
    agent: "claude",
    title: "Read a calendar",
    context: "Claude · Allowed",
    time: "Yesterday",
    icon: "calendar",
  },
  {
    agent: "claude",
    title: "Paused Claude",
    context: "Mike · Access change",
    time: "Yesterday",
    icon: "pause",
  },
  {
    agent: "claude",
    title: "Approved Claude’s sign-in",
    context: "Mike · Sign-in",
    time: "Dec 21",
    icon: "lock",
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
      <CopyField label="MCP address" value={endpoint} />
      <Button
        size="sm"
        icon="external"
        href="https://claude.ai/settings/connectors"
      >
        Add to Claude
      </Button>
      <p>
        In your MCP client, add this address and approve sign-in. Return here to
        choose permissions.
      </p>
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

function Identity({ agent, large }: { agent: Agent; large?: boolean }) {
  return (
    <div className="identity-lockup">
      {agent.provider === "claude" ? (
        <span className={`provider-mark ${large ? "large" : ""}`}>
          <img src="/claude.svg" alt="" />
        </span>
      ) : (
        <Avatar name="Muse" square size={large ? 42 : 32} />
      )}
      <div>
        {large ? (
          <h1>{agent.name}</h1>
        ) : (
          <span className="identity-name">{agent.name}</span>
        )}
        <span className="origin">{agent.origin} · MCP sign-in</span>
      </div>
    </div>
  );
}

function Posture({ access }: { access: Access }) {
  const tools = services.flatMap(({ tools }) => [...tools] as Tool[]);
  const counts = settings.map(
    (setting) => tools.filter((tool) => access(tool) === setting).length,
  );
  return (
    <div className="posture">
      <div className="posture-heading">
        <span>Tool permissions</span>
        <span>{tools.length} tools</span>
      </div>
      <div className="posture-track" aria-hidden="true">
        {settings.map((setting, i) => (
          <span
            key={setting}
            className={setting.toLowerCase()}
            style={{ flexGrow: counts[i] }}
          />
        ))}
      </div>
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

function AccessSummary({ access }: { access: Access }) {
  const reads = services
    .filter(({ tools }) =>
      tools.some((tool) => tool.kind === "Read" && access(tool) === "Allow"),
    )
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
                <Icon name={event.icon} size={14} />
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
  onChange,
}: {
  access: Access;
  onChange: (tool: Tool, setting: Setting) => void;
}) {
  return (
    <section className="service-permissions">
      <h2>Permissions by service</h2>
      <Card flush>
        {services.map(({ name, tools }) => {
          const allowed = tools.filter(
            (tool) => access(tool) === "Allow",
          ).length;
          const ask = tools.filter((tool) => access(tool) === "Ask").length;
          return (
            <details key={name} name="agent-services" open={name === "Gmail"}>
              <summary>
                <Icon name="chevron-right" size={14} />
                <strong>{name}</strong>
                <span>
                  {allowed === 0 && ask === 0
                    ? "All off"
                    : `${allowed} Allow · ${ask} Ask · ${tools.length - allowed - ask} Off`}
                </span>
              </summary>
              <ul>
                {tools.map((tool) => (
                  <li key={tool.name}>
                    <div>
                      {tool.name}
                      <small>{tool.kind}</small>
                    </div>
                    <SegmentedControl
                      label={tool.name}
                      options={settings}
                      value={access(tool)}
                      onChange={(value) => onChange(tool, value as Setting)}
                    />
                  </li>
                ))}
              </ul>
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
  const [allPaused, setAllPaused] = useState(view === "paused");
  const [paused, setPaused] = useState(() => new Set(["claude"]));
  const [removed, setRemoved] = useState(() => new Set<string>());
  const [showMore, setShowMore] = useState(false);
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
    setSelectedPresets((current) => ({ ...current, [agent.id]: "Custom" }));
    setOverrides((current) => ({
      ...current,
      [`${agent.id}/${tool.name}`]: value,
    }));
  }
  const stateFor = (agent: Agent) =>
    allPaused ? "Paused for all" : paused.has(agent.id) ? "Paused" : "Active";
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
                <p className="subtle">Sample permissions and activity</p>
              </div>
              <div className="mast-actions">
                {!empty && !loading && connected.length > 0 && (
                  <Button
                    size="sm"
                    icon={allPaused ? "play" : "pause"}
                    onClick={() => setAllPaused(!allPaused)}
                  >
                    {allPaused ? "Resume all agents" : "Pause all agents"}
                  </Button>
                )}
                <Button size="sm" icon="settings" href="#/setup">
                  Setup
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
              <Connect first />
            ) : (
              <>
                {allPaused && (
                  <InlineAlert tone="warning" title="All agents are paused">
                    Resume all restores individual pause settings. Running
                    workers continue and new queue work waits.
                  </InlineAlert>
                )}
                <div className="access-layout">
                  <div className="access-main">
                    {hasWaiting && (
                      <section className="decision">
                        <div className="decision-heading">
                          <Icon name="inbox" size={16} />
                          <h2>Waiting for your decision</h2>
                          <span>Signed in {waiting.state}</span>
                        </div>
                        <Identity agent={waiting} />
                        <p>This sign-in starts with all tools Off.</p>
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
                    <section>
                      <div className="section-head">
                        <h2>Signed-in agents</h2>
                        <span className="subtle">
                          {connected.length} allowed
                        </span>
                      </div>
                      <div className="agent-cards">
                        {connected.map((agent) => {
                          const state = stateFor(agent);
                          const access = accessFor(agent);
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
                              <AccessSummary access={access} />
                              <Posture access={access} />
                              <footer>
                                <span>Last used · {agent.state}</span>
                                {pauseButton(agent)}
                              </footer>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                    <section className="history">
                      <h2>Other sign-ins</h2>
                      <Card flush>
                        <ul className="rows">
                          {former.map((agent) => (
                            <CompactRow
                              key={agent.id}
                              id={agent.id}
                              name={agent.name}
                              state={
                                removed.has(agent.id)
                                  ? "Disconnected just now"
                                  : agent.state
                              }
                            />
                          ))}
                          <CompactRow
                            id={refusal.id}
                            name={refusal.name}
                            state={refusal.state}
                          />
                        </ul>
                      </Card>
                    </section>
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
                        T3 workers and the CLI on signed-in machines act as you.
                      </p>
                      <p>
                        Pause all keeps individual settings. Workers already
                        running continue, and new work waits for Resume all.
                      </p>
                      <div className="machine-links">
                        <span>
                          <Icon name="laptop" size={13} /> Managed in Machines
                        </span>
                        <span>
                          <Icon name="checklist" size={13} /> Queue in Tasks
                        </span>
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
                      <AccessSummary access={accessFor(activeAgent)} />
                      <Posture access={accessFor(activeAgent)} />
                    </>
                  )}
                </section>
                {(permitted || pending) && (
                  <Permissions
                    access={accessFor(activeAgent)}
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
            <Permissions access={() => "Off"} onChange={() => {}} />
          </div>
        )}
      </AppShell>
      <BottomTabBar
        active="/agents"
        onChange={(id) => {
          if (id === "more") setShowMore(true);
          if (id === "/agents") location.hash = "/";
        }}
        items={[
          ...TABS.map(({ path, icon, label }) => ({
            id: path,
            label,
            icon,
            count: path === "/approvals" ? 2 : undefined,
          })),
          { id: "more", label: "More", icon: "menu" },
        ]}
      />
      {showMore && (
        <BottomSheet
          open
          title="More"
          onClose={() => setShowMore(false)}
          items={[usagePage, ...MORE].map(({ icon, label }) => ({
            icon,
            label,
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
