import {
  AppShell,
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

type Agent = {
  id: string;
  name: string;
  returnsTo: string;
  state: string;
  access?: string;
  permissions?: { reads: string; writes: string };
};

const waiting: Agent = {
  id: "claude",
  name: "Claude",
  returnsTo: "https://claude.ai/api/mcp/auth_callback",
  state: "Signed in 8m ago",
  access: "No tool access yet",
};
const allowed: Agent[] = [
  {
    id: "chatgpt",
    name: "ChatGPT",
    returnsTo: "https://chatgpt.com/connector/oauth/callback",
    state: "Used 12m ago",
    permissions: { reads: "12 Allow", writes: "2 Allow, 10 Ask" },
  },
  {
    id: "muse",
    name: "Muse",
    returnsTo: "https://muse.example.com/oauth/agent-tools/callback",
    state: "Used 2h ago",
    permissions: { reads: "8 Allow", writes: "5 Ask" },
  },
  {
    id: "calendar",
    name: "Calendar assistant",
    returnsTo:
      "https://calendar.example.com/integrations/agent-tools/oauth/callback",
    state: "Never used",
    permissions: { reads: "4 Allow", writes: "Off" },
  },
  {
    id: "projects",
    name: "Project assistant",
    returnsTo: "https://projects.example.com/oauth/callback",
    state: "Used yesterday",
    permissions: { reads: "6 Allow", writes: "1 Allow, 4 Ask" },
  },
  {
    id: "notes",
    name: "Notes assistant",
    returnsTo: "https://notes.example.com/oauth/callback",
    state: "Used Dec 23",
    permissions: { reads: "9 Allow", writes: "Off" },
  },
  {
    id: "research",
    name: "Research assistant",
    returnsTo: "https://research.example.com/oauth/callback",
    state: "Used 3h ago",
    permissions: { reads: "7 Allow, 2 Off", writes: "Off" },
  },
  {
    id: "inbox",
    name: "Inbox assistant",
    returnsTo: "https://mail.example.com/oauth/callback",
    state: "Used 4h ago",
    permissions: { reads: "5 Allow", writes: "2 Ask, 3 Off" },
  },
  {
    id: "build",
    name: "Build assistant",
    returnsTo: "https://build.example.com/oauth/callback",
    state: "Used yesterday",
    permissions: { reads: "10 Allow", writes: "3 Allow, 2 Ask" },
  },
];
const disconnected: Agent = {
  id: "workspace",
  name: "Workspace helper",
  returnsTo: "https://workspace.example.com/oauth/callback",
  state: "Disconnected Dec 18",
  access: "Access removed",
};
const refusal = {
  id: "notebook",
  name: "Research notebook",
  returnsTo: "https://notebook.example.com/connectors/oauth/callback",
  clientId: "notebook-client-024",
  state: "Tried 22m ago",
  access: "Sign-in could not be verified",
};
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

function Progress({ complete, total }: { complete: number; total: number }) {
  return (
    <svg
      className="progress"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <circle
        cx="12"
        cy="12"
        r="9"
        pathLength="100"
        strokeDasharray={`${(100 * complete) / total} 100`}
      />
    </svg>
  );
}

const agents = [waiting, ...allowed, disconnected];
const settings = ["Allow", "Ask", "Off"];
const services = [
  {
    name: "Google Calendar",
    icon: "calendar",
    reads: "Allow",
    writes: "Ask",
    tools: [
      { name: "List events", column: "Reads", setting: "Allow" },
      { name: "Create an event", column: "Writes", setting: "Ask" },
      { name: "Delete an event", column: "Writes", setting: "Off" },
      { name: "Find a calendar", column: "Reads", setting: "Allow" },
      { name: "Check availability", column: "Reads", setting: "Allow" },
      { name: "Update an event", column: "Writes", setting: "Ask" },
    ],
  },
  {
    name: "GitHub",
    icon: "code",
    reads: "Allow",
    writes: "Ask",
    tools: [
      { name: "List pull requests", column: "Reads", setting: "Allow" },
      { name: "Open a pull request", column: "Writes", setting: "Ask" },
    ],
  },
  {
    name: "Linear",
    icon: "checklist",
    reads: "Allow",
    writes: "Allow",
    tools: [
      { name: "Find issues", column: "Reads", setting: "Allow" },
      { name: "Create an issue", column: "Writes", setting: "Allow" },
    ],
  },
  {
    name: "Tasks",
    icon: "layers",
    reads: "Off",
    writes: "Off",
    tools: [
      { name: "List tasks", column: "Reads", setting: "Off" },
      { name: "Start a task", column: "Writes", setting: "Off" },
    ],
  },
  {
    name: "Gmail",
    icon: "inbox",
    reads: "Allow",
    writes: "Off",
    tools: [
      { name: "Find mail", column: "Reads", setting: "Allow" },
      { name: "Send mail", column: "Writes", setting: "Off" },
    ],
  },
  {
    name: "Google Drive",
    icon: "file",
    reads: "Allow",
    writes: "Ask",
    tools: [
      { name: "List files", column: "Reads", setting: "Allow" },
      { name: "Share a file", column: "Writes", setting: "Ask" },
    ],
  },
];
const linkTo = (id: string) => `#/${id}`;

function CompactRow({
  id,
  name,
  access,
  permissions,
  state,
  action,
}: Pick<Agent, "id" | "name" | "state"> & {
  access?: string;
  permissions?: Agent["permissions"];
  action?: ReactNode;
}) {
  return (
    <li className={`compact-row ${permissions ? "permission-row" : ""}`}>
      <a className="agent-link" href={linkTo(id)}>
        <span className="own-name whole">{name}</span>
      </a>
      {access && <span className="access">{access}</span>}
      {permissions && (
        <div className="permission-summary">
          <span>
            <span className="mobile-label">Reads </span>
            {permissions.reads}
          </span>
          <span>
            <span className="mobile-label">Writes </span>
            {permissions.writes}
          </span>
        </div>
      )}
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

function Permissions({ startOff = false }: { startOff?: boolean }) {
  const [service, setService] = useState(services[0]?.name);
  const selected = services.find(({ name }) => name === service);
  return (
    <div className="permission-grid">
      <section>
        <h2>By service</h2>
        <Card flush>
          <div className="service-grid column-labels">
            <span>Service</span>
            <span>Reads</span>
            <span>Writes</span>
          </div>
          {services.map((item) => (
            <div
              className={`service-grid service-line ${item.name === service ? "selected" : ""}`}
              key={item.name}
            >
              <Button
                size="sm"
                icon={item.icon}
                variant="ghost"
                aria-pressed={item.name === service}
                onClick={() => setService(item.name)}
              >
                {item.name}
              </Button>
              <div className="permission-choice">
                <span className="mobile-label">Reads</span>
                <SegmentedControl
                  label={`${item.name} reads`}
                  options={settings}
                  defaultValue={startOff ? "Off" : item.reads}
                />
              </div>
              <div className="permission-choice">
                <span className="mobile-label">Writes</span>
                <SegmentedControl
                  label={`${item.name} writes`}
                  options={settings}
                  defaultValue={startOff ? "Off" : item.writes}
                />
              </div>
            </div>
          ))}
        </Card>
      </section>
      {selected && (
        <section key={selected.name}>
          <h2>By tool · {selected.name}</h2>
          <Card flush>
            <div className="tool-grid column-labels">
              <span>Tool</span>
              <span>Access</span>
            </div>
            {selected.tools.map((item) => (
              <div className="tool-grid service-line" key={item.name}>
                <span>
                  {item.name}
                  <small>{item.column}</small>
                </span>
                <SegmentedControl
                  label={item.name}
                  options={settings}
                  defaultValue={startOff ? "Off" : item.setting}
                />
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}

export function Sketch() {
  const [route, setRoute] = useState(() =>
    decodeURIComponent(location.hash.slice(2)),
  );
  useEffect(() => {
    function updateRoute() {
      setRoute(decodeURIComponent(location.hash.slice(2)));
    }
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);
  const view = new URLSearchParams(location.search).get("view");
  const [allPaused, setAllPaused] = useState(view === "paused");
  const [paused, setPaused] = useState(() => new Set(["muse"]));
  const [removed, setRemoved] = useState(() => new Set<string>());
  const [showMore, setShowMore] = useState(false);
  const [confirmAgent, setConfirmAgent] = useState<Agent | null>(null);
  const [approvedWaiting, setApprovedWaiting] = useState(false);
  const waitingWithAccess = {
    ...waiting,
    permissions: { reads: "Off", writes: "Off" },
    state: "Never used",
  };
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
  const stateFor = (agent: Agent) =>
    allPaused
      ? "Paused for all"
      : paused.has(agent.id)
        ? "Paused"
        : agent.state;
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
            actions={
              onRoster && (
                <>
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
                </>
              )
            }
          />
        }
      >
        {onRoster && (
          <div className="page roster" key="roster">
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
                    Resume all to restore each agent’s own pause setting.
                  </InlineAlert>
                )}
                {hasWaiting && (
                  <section className="waiting">
                    <h2>
                      Waiting for you <span className="count">1</span>
                    </h2>
                    <ul className="rows">
                      <CompactRow
                        {...waiting}
                        action={
                          <Button
                            size="sm"
                            variant="primary"
                            href={linkTo(waiting.id)}
                          >
                            Choose settings
                          </Button>
                        }
                      />
                    </ul>
                  </section>
                )}
                <section>
                  <div className="section-head">
                    <h2>Allowed</h2>
                    <span className="progress-stat">
                      {connected.length + Number(hasWaiting) > 0 && (
                        <Progress
                          complete={connected.length}
                          total={connected.length + Number(hasWaiting)}
                        />
                      )}
                      {connected.length} of{" "}
                      {connected.length + Number(hasWaiting)} sign-ins allowed
                    </span>
                  </div>
                  <Card flush>
                    <div className="permission-head column-labels">
                      <span>Agent</span>
                      <span>Reads</span>
                      <span>Writes</span>
                      <span>Last used / state</span>
                      <span />
                    </div>
                    <ul className="rows">
                      {connected.map((agent) => (
                        <CompactRow
                          key={agent.id}
                          {...agent}
                          state={stateFor(agent)}
                          action={pauseButton(agent)}
                        />
                      ))}
                    </ul>
                  </Card>
                  <p className="subtle scope">
                    T3 workers use machine access and keep running.
                  </p>
                </section>
                <section>
                  <h2>
                    Disconnected <span className="count">{former.length}</span>
                  </h2>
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
                    </ul>
                  </Card>
                </section>
                <section>
                  <h2>
                    Couldn’t connect <span className="count">1</span>
                  </h2>
                  <Card flush>
                    <ul className="rows">
                      <CompactRow
                        id={refusal.id}
                        name={refusal.name}
                        state={refusal.state}
                      />
                    </ul>
                  </Card>
                </section>
              </>
            )}
          </div>
        )}
        {activeAgent && (
          <div className="page" key={activeAgent.id}>
            <section>
              <div className="section-head detail-head">
                <h1 className="own-name whole">{activeAgent.name}</h1>
                <span className="detail-actions">
                  {permitted && (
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
                  )}
                </span>
              </div>
              <div className="detail-context">
                <div>
                  <p className="subtle detail-meta">
                    {permitted
                      ? stateFor(activeAgent)
                      : removed.has(activeAgent.id)
                        ? "Disconnected just now"
                        : activeAgent.state}
                  </p>
                  <p className="own-address whole">
                    Returns to {activeAgent.returnsTo}
                  </p>
                </div>
                {(permitted || pending) && (
                  <div className="preset-picker">
                    <span>Preset</span>
                    <Select
                      options={["Custom", ...presets.map(({ name }) => name)]}
                      defaultValue={pending ? "Custom" : "Standard"}
                    />
                  </div>
                )}
              </div>
            </section>
            {(permitted || pending) && (
              <>
                <Permissions startOff={pending} />
                {pending && (
                  <div className="detail-actions">
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setConfirmAgent(activeAgent)}
                    >
                      Don’t allow
                    </Button>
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
                  </div>
                )}
              </>
            )}
            {!permitted && !pending && (
              <Card>
                <p>This agent stays out until you choose to let it back in.</p>
              </Card>
            )}
            {allPaused && permitted && (
              <InlineAlert tone="warning">
                Resume all from Agents to restore individual pause settings.
              </InlineAlert>
            )}
          </div>
        )}
        {failed && (
          <div className="page diagnosis" key="diagnosis">
            <h1 className="own-name whole">{refusal.name}</h1>
            <Card>
              <DescriptionList
                items={[
                  { label: "Tried", value: "22m ago" },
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
            <Permissions />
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
