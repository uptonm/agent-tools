import {
  AppShell,
  BottomSheet,
  BottomTabBar,
  Button,
  Card,
  CopyField,
  CountBadge,
  DescriptionList,
  Dialog,
  Icon,
  InlineAlert,
  InlineCode,
  PageHeader,
  Sidebar,
  SkeletonRows,
  TextLink,
} from "@agent-tools/design-kit";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";

const endpoint = "https://tools.example.com/mcp";

type Agent = {
  name: string;
  returnsTo: string;
  state: string;
  access: string;
};

const waiting: Agent = {
  name: "Claude",
  returnsTo: "https://claude.ai/api/mcp/auth_callback",
  state: "Signed in 8m ago",
  access: "No tool access yet",
};
const allowed: Agent[] = [
  {
    name: "ChatGPT",
    returnsTo: "https://chatgpt.com/connector/oauth/callback",
    state: "Used 12m ago",
    access: "Reads 12 Allow · Writes 2 Allow, 10 Ask",
  },
  {
    name: "Muse",
    returnsTo: "https://muse.example.com/oauth/agent-tools/callback",
    state: "Used 2h ago",
    access: "Reads 8 Allow · Writes 5 Ask",
  },
  {
    name: "Calendar assistant",
    returnsTo:
      "https://calendar.example.com/integrations/agent-tools/oauth/callback",
    state: "Never used",
    access: "Reads 4 Allow · Writes Off",
  },
];
const disconnected: Agent = {
  name: "Workspace helper",
  returnsTo: "https://workspace.example.com/oauth/callback",
  state: "Disconnected Dec 18",
  access: "Access removed",
};
const refusal = {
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

type Preset = (typeof presets)[number];
type Selection =
  | { agent: Agent }
  | { preset: Preset }
  | "new-preset"
  | "connect"
  | "setup"
  | null;

const viewport = matchMedia("(min-width: 1120px)");
function watchWidth(update: () => void) {
  viewport.addEventListener("change", update);
  return () => viewport.removeEventListener("change", update);
}

function Progress({ complete, total }: { complete: number; total: number }) {
  return (
    <svg
      className="progress"
      width="24"
      height="24"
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

function Kind({
  icon,
  tone = "info",
  children,
}: {
  icon: string;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <span className={`kind ${tone}`}>
      <Icon name={icon} size={13} /> {children}
    </span>
  );
}

function Identity({
  agent,
  details,
  onOpen,
}: {
  agent: Agent;
  details?: boolean;
  onOpen?: () => void;
}) {
  return (
    <div className="identity">
      <span className="own-name whole">
        {onOpen ? (
          <TextLink inline onClick={onOpen}>
            {agent.name}
          </TextLink>
        ) : (
          agent.name
        )}
      </span>
      <span className={details ? "own-address whole" : "agent-access"}>
        {details ? `Returns to ${agent.returnsTo}` : agent.access}
      </span>
    </div>
  );
}

function AgentRow({
  agent,
  action,
  primary,
  pauseControl,
}: {
  agent: Agent;
  action: () => void;
  primary?: boolean;
  pauseControl?: {
    paused: boolean;
    blocked: boolean;
    toggle: () => void;
  };
}) {
  return (
    <li className="agent-row">
      <div className="agent-kind">
        <Kind icon="bot">Agent</Kind>
      </div>
      <Identity agent={agent} onOpen={pauseControl ? action : undefined} />
      <div className="row-end">
        <span className="state" aria-live="polite">
          {pauseControl?.blocked
            ? "Paused for all"
            : pauseControl?.paused
              ? "Paused"
              : agent.state}
        </span>
        {pauseControl ? (
          <Button
            size="sm"
            icon={pauseControl.paused ? "play" : "pause"}
            onClick={pauseControl.toggle}
            disabled={pauseControl.blocked}
            aria-label={`${pauseControl.paused ? "Resume" : "Pause"} ${agent.name}`}
          >
            {pauseControl.paused ? "Resume" : "Pause"}
          </Button>
        ) : (
          <Button
            size="sm"
            variant={primary ? "primary" : "ghost"}
            onClick={action}
          >
            {primary ? "Choose settings" : "View settings"}
          </Button>
        )}
      </div>
    </li>
  );
}

function Connect({ first, onAdd }: { first?: boolean; onAdd: () => void }) {
  return (
    <section className="connect">
      <h2>{first ? "Connect your first agent" : "Connect an agent"}</h2>
      <p>Give Claude, ChatGPT, Muse or another MCP client this address.</p>
      <CopyField label="MCP address" value={endpoint} />
      <Button size="sm" icon="link" onClick={onAdd}>
        Add to Claude
      </Button>
      <ol>
        <li>Sign in and approve the client.</li>
        <li>Come back to choose what it may do, then press Allow.</li>
      </ol>
      <p>
        The agent chooses its name. Check where it returns to before you let it
        in.
      </p>
    </section>
  );
}

function Setup({
  onSelect,
  empty,
}: {
  onSelect: (selection: Selection) => void;
  empty: boolean;
}) {
  return (
    <div className="setup-content">
      <section className="presets">
        <div className="section-head">
          <h2>Presets</h2>
          <Button size="sm" icon="plus" onClick={() => onSelect("new-preset")}>
            New preset
          </Button>
        </div>
        <p>
          Choose what a new agent starts with. Changes to a preset affect future
          copies.
        </p>
        <Card flush>
          <ul className="preset-list">
            {presets.map((preset) => (
              <li key={preset.name}>
                <button
                  type="button"
                  className="ls-reset preset"
                  onClick={() => onSelect({ preset })}
                >
                  <Kind icon="layers" tone="violet">
                    Preset
                  </Kind>
                  <span className="preset-name">{preset.name}</span>
                  <Icon name="chevron-right" size={14} />
                  <span className="preset-description">{preset.about}</span>
                  <span className="preset-access">
                    Reads {preset.reads} · Writes {preset.writes}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </section>
      {!empty && <Connect onAdd={() => onSelect("connect")} />}
    </div>
  );
}

function Refusal() {
  return (
    <section aria-labelledby="refusals">
      <h2 id="refusals">
        Couldn't connect <span className="section-count">1</span>
      </h2>
      <Card flush>
        <details className="refusal" open>
          <summary className="agent-row">
            <div className="agent-kind">
              <Kind icon="bot">Agent</Kind>
            </div>
            <Identity agent={refusal} />
            <div className="row-end">
              <span className="state">{refusal.state}</span>
              <span className="refusal-action">
                Details <Icon name="chevron-down" size={14} />
              </span>
            </div>
          </summary>
          <div className="refusal-details">
            <DescriptionList
              items={[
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
                      Its sign-in doesn't say which server it's for. The agent
                      has to send this server's address as{" "}
                      <InlineCode>resource</InlineCode> when it signs in.
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </details>
      </Card>
    </section>
  );
}

export function Sketch() {
  const wide = useSyncExternalStore(watchWidth, () => viewport.matches);
  const [showUnder, setShowUnder] = useState(true);
  const [selection, select] = useState<Selection>(null);
  const view = new URLSearchParams(location.search).get("view");
  const empty = view === "empty";
  const loading = view === "loading";
  const [paused, setPaused] = useState(view === "paused");
  const [pausedAgents, setPausedAgents] = useState(() => new Set(["Muse"]));
  const toggleAgent = (name: string) => {
    setPausedAgents((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  const [waitingVisible, setWaitingVisible] = useState(true);
  const close = () => select(null);
  const openSetup = () => (wide ? setShowUnder(!showUnder) : select("setup"));
  const chooseAgent = (agent: Agent) => select({ agent });
  const selectedAgent =
    selection && typeof selection === "object" && "agent" in selection
      ? selection.agent
      : null;
  const selectedPreset =
    selection && typeof selection === "object" && "preset" in selection
      ? selection.preset
      : null;
  const canPause = !loading && !empty;
  const modalTitle =
    selection === "setup"
      ? "Presets and setup"
      : selection === "new-preset"
        ? "New preset"
        : selection === "connect"
          ? "Connection setup"
          : (selectedPreset?.name ?? "Agent settings");
  const modal = (
    <div className="modal-content">
      {selection === "setup" && <Setup onSelect={select} empty={empty} />}
      {selection === "connect" && (
        <p>Claude shows you what it adds before you approve the connection.</p>
      )}
      {selection === "new-preset" && (
        <p>A new preset starts with every tool off.</p>
      )}
      {selectedPreset && (
        <DescriptionList
          items={[
            { label: "Reads", value: selectedPreset.reads },
            { label: "Writes", value: selectedPreset.writes },
          ]}
        />
      )}
      {selectedAgent && (
        <>
          <Identity agent={selectedAgent} details />
          <p>{selectedAgent.access}</p>
          <p className="state">
            {allowed.includes(selectedAgent) && paused
              ? "Paused for all"
              : pausedAgents.has(selectedAgent.name)
                ? "Paused"
                : selectedAgent.state}
          </p>
          {selectedAgent === waiting && (
            <>
              <InlineAlert tone="warning">
                Check the return address before you allow this agent.
              </InlineAlert>
              <div className="modal-actions">
                <Button
                  variant="danger"
                  onClick={() => {
                    setWaitingVisible(false);
                    close();
                  }}
                >
                  Don't allow
                </Button>
                <Button onClick={close}>Back to agents</Button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className={`sketch ${wide && showUnder ? "uncovered" : ""}`}>
      {wide && showUnder && (
        <aside className="under" aria-label="Presets and setup">
          <Setup onSelect={select} empty={empty} />
        </aside>
      )}
      <AppShell
        height="auto"
        sidebar={
          <Sidebar
            active="/agents"
            account={
              <div className="ls-ws">
                <span className="brand">
                  <Icon name="bot" size={14} />
                </span>{" "}
                Agent Tools
              </div>
            }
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
        header={
          <PageHeader
            title="Agents"
            actions={
              <>
                {canPause && (
                  <Button
                    size="sm"
                    icon={paused ? "play" : "pause"}
                    onClick={() => setPaused(!paused)}
                  >
                    {paused ? "Resume all agents" : "Pause all agents"}
                  </Button>
                )}
                <span className="setup-trigger">
                  <Button size="sm" icon="settings" onClick={openSetup}>
                    Presets and setup
                  </Button>
                </span>
              </>
            }
          />
        }
      >
        <div className="roster">
          {loading ? (
            <Card>
              <div role="status" aria-label="Loading agents" aria-busy="true">
                <SkeletonRows rows={6} />
              </div>
            </Card>
          ) : empty ? (
            <Card>
              <div className="first">
                <Connect first onAdd={() => select("connect")} />
              </div>
            </Card>
          ) : (
            <>
              {paused && (
                <InlineAlert tone="warning" title="All agents are paused">
                  Agents can't start tool calls until you resume all agents.
                  Each agent keeps its own pause setting. Changes already
                  running continue.
                </InlineAlert>
              )}
              {waitingVisible && (
                <section className="waiting" aria-labelledby="waiting">
                  <div className="waiting-head">
                    <h2 id="waiting">
                      Waiting for you <span className="section-count">1</span>
                    </h2>
                    <p>
                      {paused
                        ? "You can let it in now. It starts once you resume."
                        : "This agent can use tools once you allow it."}
                    </p>
                  </div>
                  <ul className="agent-list">
                    <AgentRow
                      agent={waiting}
                      action={() => chooseAgent(waiting)}
                      primary
                    />
                  </ul>
                </section>
              )}
              <section aria-labelledby="allowed">
                <div className="section-head allowed-head">
                  <h2 id="allowed">Allowed</h2>
                  <span className="progress-stat">
                    <Progress complete={3} total={waitingVisible ? 4 : 3} />{" "}
                    {waitingVisible
                      ? "3 of 4 current sign-ins allowed"
                      : "3 of 3 current sign-ins allowed"}
                  </span>
                </div>
                <p className="pause-scope">
                  T3 workers use machine access through the queue. Pausing agents
                  leaves those workers running.
                </p>
                <Card flush>
                  <ul className="agent-list">
                    {allowed.map((agent) => (
                      <AgentRow
                        key={agent.name}
                        agent={agent}
                        pauseControl={{
                          paused: pausedAgents.has(agent.name),
                          blocked: paused,
                          toggle: () => toggleAgent(agent.name),
                        }}
                        action={() => chooseAgent(agent)}
                      />
                    ))}
                  </ul>
                </Card>
              </section>
              <section aria-labelledby="disconnected">
                <h2 id="disconnected">
                  Disconnected <span className="section-count">1</span>
                </h2>
                <Card flush>
                  <ul className="agent-list">
                    <AgentRow
                      agent={disconnected}
                      action={() => chooseAgent(disconnected)}
                    />
                  </ul>
                </Card>
              </section>
              <Refusal />
            </>
          )}
        </div>
      </AppShell>
      {wide && showUnder && (
        <div className="corner">
          <Button size="sm" icon="settings" onClick={openSetup}>
            Hide presets and setup
          </Button>
        </div>
      )}
      <BottomTabBar
        active="/agents"
        items={[
          ...TABS.map(({ path, icon, label }) => ({
            id: path,
            icon,
            label,
            count: path === "/approvals" ? 2 : undefined,
          })),
          { id: "more", icon: "menu", label: "More" },
        ]}
      />
      {selection &&
        (wide ? (
          <Dialog title={modalTitle} open onClose={close}>
            {modal}
          </Dialog>
        ) : (
          <BottomSheet title={modalTitle} open onClose={close}>
            {modal}
          </BottomSheet>
        ))}
    </div>
  );
}
