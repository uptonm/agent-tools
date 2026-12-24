import * as React from "react";
import { createRoot } from "react-dom/client";
import * as L from "@agent-tools/design-kit";
import { TERMINALS } from "./terminals.js";

const { AppShell, Sidebar, PageHeader, BottomTabBar, AccountMenu, SectionHeader, ListRow, Avatar, Button, IconButton, Breadcrumb, Card, DescriptionList, SegmentedControl, StatusIndicator, Badge, CopyField, InlineAlert, Icon, RadioGroup, EmptyState } = L;
const q = new URLSearchParams(location.search);
const page = q.get("p") ?? "machines";
const which = q.get("s") ?? "";
const phone = innerWidth < 768;

/* One sidebar for all six parts, and the five places Mike chose for the phone. Machines is under More there. */
const NAV = [
  { items: [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "messages", label: "Messages", icon: "message" }, { id: "activity", label: "Activity", icon: "activity" }] },
  { title: "Workspace", items: [{ id: "tasks", label: "Tasks", icon: "checklist" }, { id: "specs", label: "Specs", icon: "file" }, { id: "artifacts", label: "Artifacts", icon: "package" }, { id: "memory", label: "Memory", icon: "database" }, { id: "skills", label: "Skills", icon: "compass" }, { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot", count: page === "add" ? 1 : undefined }] },
  { title: "Infrastructure", items: [{ id: "home", label: "Home Connection", icon: "home" }, { id: "machines", label: "Machines", icon: "laptop" }] },
];
const TABS = [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "tasks", label: "Tasks", icon: "checklist" }, { id: "agents", label: "Agents", icon: "bot", count: page === "add" ? 1 : undefined }, { id: "activity", label: "Activity", icon: "activity" }, { id: "more", label: "More", icon: "more" }];

function Frame({ active, bar, children, ...rest }) {
  return <div className="id-app">
    <div className="id-body"><AppShell height="100%" {...rest} sidebar={<Sidebar active={active} sections={NAV} account={<AccountMenu workspace="Agent Tools" />} actions={<IconButton icon="search" label="Search" />} />}>{children}</AppShell></div>
    {bar && <div className="id-bar">{bar}</div>}
    {phone && !bar && <BottomTabBar items={TABS} active={active === "machines" ? "more" : active} />}
  </div>;
}

const Mark = ({ icon, size = 32 }) => <span className="id-tile" style={{ width: size, height: size }}><Icon name={icon} size={Math.round(size * 0.5)} /></span>;
const Logo = ({ s, size = 32 }) => <span className="id-tile" role="img" aria-label={s} style={{ width: size, height: size }}><i style={{ "--logo": `url(logos/${s}.svg)` }} /></span>;
/* Names of agents and machines are plain text. */
const Cmd = ({ children }) => <code className="ls-code-inline">{children}</code>;

/* The three kinds of machine. */
const KIND = {
  open: { word: "Open", tone: "warning" },
  guarded: { word: "Guarded", tone: "info" },
  separate: { word: "Separate", tone: "success" },
  broken: { word: "Open", tone: "danger" },
};
const Kind = ({ kind }) => <Badge tone={KIND[kind].tone}>{KIND[kind].word}</Badge>;

const ICON = { you: "user", agent: "bot", unnamed: "terminal", home: "home" };
const Who = ({ kind, name, how, trail }) => <ListRow
  lead={kind === "agent" ? <Avatar name={name} bot size={32} /> : <Mark icon={ICON[kind]} />}
  title={name}
  subtitle={how}
  trail={typeof trail === "string" ? <span className="ls-muted">{trail}</span> : trail}
  onClick={kind === "you" ? undefined : () => {}} />;

const MACHINES = {
  boris: {
    name: "boris", icon: "server", system: "Linux", since: "Dec 4, 2026", kind: "separate", checked: "2h ago", cli: "v31",
    about: "Every agent here has a user or a container of its own. None of them can read your sign-in, or another’s.",
    who: [
      { kind: "you", name: "You", how: "The user mike", trail: "Everything" },
      { kind: "agent", name: "Claude Code", how: "Its own user, claude", trail: "2 min ago" },
      { kind: "agent", name: "T3 Code", how: "Its own container", trail: "1h ago" },
      { kind: "agent", name: "Codex", how: "Its own user, codex", trail: "Never used" },
      { kind: "home", name: "Home Connection", how: "Its own user, agent-tools", trail: <StatusIndicator tone="success">Online</StatusIndicator> },
    ],
    note: "Home Connection only runs the local tools that the site sends. It can’t call a tool itself, and has no levels.",
  },
  macbook: {
    name: "MacBook", icon: "laptop", system: "macOS", since: "Dec 4, 2026", kind: "guarded", checked: "6h ago", cli: "v31",
    about: "Agents here share your user. None of them can be you without your finger or your phone.",
    reach: { title: "Agents here can use each other’s sign-ins", text: "So count on the most that any of them may do: change Linear and Sonos by itself, and ask you for the rest. Gmail, Drive and Protect are off for all three." },
    who: [
      { kind: "you", name: "You", how: "By Touch ID, one command at a time", trail: "Dec 20" },
      { kind: "agent", name: "Claude Code", how: "Shares your user", trail: "5 min ago" },
      { kind: "agent", name: "Codex", how: "Shares your user", trail: "3d ago" },
      { kind: "unnamed", name: "Unnamed", how: "Every call without a name", trail: "1h ago" },
    ],
    note: "Unnamed is your own typing, your scripts, or an agent that left its name out. It has levels like any agent.",
  },
  fresh: {
    name: "mini", icon: "monitor", system: "macOS", since: "Dec 24, 2026", kind: "guarded", checked: "2 min ago", cli: "v31",
    about: "Nothing here counts as you yet. What Unnamed may not do asks on your phone.",
    who: [{ kind: "unnamed", name: "Unnamed", how: "Every call from here, for now", trail: "Never used" }],
    empty: true,
  },
  open: {
    name: "studio", icon: "laptop", system: "Linux", since: "Dec 21, 2026", kind: "open", checked: "Never", cli: "v28",
    about: "Everything here counts as you. An agent on studio can do all that you can, and Activity can’t tell the two of you apart.",
    who: [{ kind: "you", name: "You", how: "Every call, whoever makes it", trail: "6h ago" }],
    guard: true,
  },
  root: {
    name: "boris", icon: "server", system: "Linux", since: "Dec 4, 2026", kind: "broken", checked: "4 min ago", cli: "v31", was: "Separate until 4 min ago",
    about: "Count everything here as you, until this is closed.",
    alarm: { title: "Scout can become root on boris", text: <>Its user is in the group <Cmd>sudo</Cmd>. Root can read every sign-in here, so Scout can do all that you can, whatever its levels say. Take that away from it, then run <Cmd>agent-tools check</Cmd> on boris.</> },
    who: [
      { kind: "you", name: "You", how: "The user mike", trail: "Everything" },
      { kind: "agent", name: "Scout", how: "Its own user, scout", trail: <StatusIndicator tone="danger">Root</StatusIndicator> },
      { kind: "agent", name: "Claude Code", how: "Its own user, claude", trail: "9 min ago" },
      { kind: "agent", name: "T3 Code", how: "Its own container", trail: "1h ago" },
      { kind: "home", name: "Home Connection", how: "Its own user, agent-tools", trail: <StatusIndicator tone="success">Online</StatusIndicator> },
    ],
  },
};

const AddAgent = ({ on }) => <Card title="Add an agent">
  <p className="id-text">Run this on {on}, where the agent runs. It prints a link, and the agent waits for you on Agents.</p>
  <CopyField mono label="Command" value="agent-tools agent add claude-code" />
  <p className="id-text ls-muted">Or <Cmd>codex</Cmd>, <Cmd>t3-code</Cmd>, or a name of your own.</p>
</Card>;

function Machine() {
  const m = MACHINES[which] ?? MACHINES.boris;
  const facts = [{ label: "System", value: m.system }, { label: "Signed in", value: m.since }, { label: "Checked", value: m.checked }, { label: "CLI", value: m.cli }];
  const details = <Card title="Machine"><DescriptionList labelWidth={84} items={facts} /></Card>;
  return <Frame active="machines" rail={phone ? undefined : details}
    header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Machines", icon: "laptop", href: "#" }, { label: m.name }]} />} actions={<IconButton icon="more" label="More" />} />}>
    <div className="ls-page">
      <div className="id-title"><Mark icon={m.icon} size={phone ? 40 : 48} /><div><h1 className="ls-h1">{m.name}</h1><p>{m.system}, since {m.since}</p></div></div>
      <div className="id-kind">
        <div className="top"><Kind kind={m.kind} /><span className="ls-muted">{m.was ?? (m.checked === "Never" ? "Never checked" : `Checked ${m.checked}`)}</span></div>
        <p>{m.about}</p>
      </div>
      {m.alarm && <div className="id-gap"><InlineAlert tone="danger" title={m.alarm.title} actions={<Button size={phone ? "lg" : "sm"} variant="danger">Disconnect Scout</Button>}>{m.alarm.text}</InlineAlert></div>}
      {m.reach && <div className="id-gap"><InlineAlert tone="warning" title={m.reach.title}>{m.reach.text}</InlineAlert></div>}
      <SectionHeader title="Who’s on it" count={m.who.length} />
      <Card flush><div className="id-rows">{m.who.map((w) => <Who key={w.name} {...w} />)}</div></Card>
      {m.note && <p className="id-note ls-muted">{m.note}</p>}
      <div className="id-space" />
      {m.empty && <Card><EmptyState icon="bot" title="No agents here yet">One command for each agent, run on mini where the agent runs. It prints a link, and the agent waits for you on Agents.</EmptyState><CopyField mono label="Command" value="agent-tools agent add claude-code" /></Card>}
      {m.guard && <Card title="Guard this machine">
        <p className="id-text">From its next call, everything on studio is an agent called Unnamed, with levels that you choose. What it may not do asks on your phone. Agents that you add later get names and levels of their own.</p>
        <Button variant="primary" size={phone ? "touch" : "md"} block={phone}>Guard studio</Button>
      </Card>}
      {!m.empty && !m.guard && <AddAgent on={m.name} />}
      {phone && <><div className="id-space" />{details}</>}
    </div>
  </Frame>;
}

function Machines() {
  const list = [["boris", "separate", "3 agents and Home Connection", "2 min ago"], ["macbook", "guarded", "2 agents and Unnamed", "5 min ago"], ["open", "open", "Counts as you", "6h ago"]];
  return <Frame active="machines" header={<PageHeader title="Machines" />}>
    <div className="ls-page">
      <SectionHeader title="Signed in" count={3} description="Each one says how well it keeps your agents apart from you." />
      <Card flush><div className="id-rows">{list.map(([id, kind, text, seen]) => { const m = MACHINES[id]; return <ListRow key={id} onClick={() => {}} lead={<Mark icon={m.icon} />} title={m.name} subtitle={text} trail={<span className="id-trail">{!phone && <span className="ls-muted">{seen}</span>}<Kind kind={kind} /><Icon name="chevron-right" size={14} /></span>} />; })}</div></Card>
      <div className="id-space" />
      <Card title="What the words mean"><ul className="id-words">
        <li><Kind kind="separate" /><span>Agents have a user or a container of their own. They can’t reach your sign-in.</span></li>
        <li><Kind kind="guarded" /><span>Agents share your user. They can’t be you without your finger or your phone.</span></li>
        <li><Kind kind="open" /><span>Everything there counts as you.</span></li>
      </ul></Card>
      <div className="id-space" />
      <Card title="Add a machine">
        <p className="id-text">The command installs the CLI and prints a link: open it, check the code and press Connect. A new machine starts Guarded.</p>
        <Button variant="primary" size={phone ? "touch" : "md"} block={phone}>Make an install command</Button>
      </Card>
    </div>
  </Frame>;
}

/* Letting an agent on a machine in. */
const LEVELS = ["Off", "Look", "Ask", "Allow"];
const GROUPS = [
  ["Work", [["github", "GitHub"], ["linear", "Linear"], ["google", "Gmail"], ["google", "Calendar"], ["google", "Drive"], ["discord", "Discord"]]],
  ["Infrastructure", [["cloudflare", "Cloudflare"], ["vercel", "Vercel"], ["unifi", "UniFi"], ["beszel", "Beszel"], ["uptime-kuma", "Uptime Kuma"]]],
  ["Home and media", [["assistant", "Home Assistant"], ["protect", "Protect"], ["sonos", "Sonos"], ["spotify", "Spotify"]]],
];
const PRESET_LEVELS = {
  Builder: { GitHub: "Ask", Linear: "Ask", Cloudflare: "Ask", Vercel: "Ask", Beszel: "Look", "Uptime Kuma": "Look" },
  Standard: { GitHub: "Ask", Linear: "Allow", Calendar: "Ask", Discord: "Ask", Cloudflare: "Ask", Vercel: "Ask", UniFi: "Ask", Beszel: "Ask", "Uptime Kuma": "Ask", "Home Assistant": "Allow", Sonos: "Allow", Spotify: "Ask" },
};
const PRESETS = [{ value: "Standard", label: "Standard", help: "Most agents" }, { value: "Look only", label: "Look only", help: "Trying one out" }, { value: "Assistant", label: "Assistant", help: "Mail, calendar, home" }, { value: "Builder", label: "Builder", help: "Code and projects" }];

const ADD = {
  own: {
    name: "Claude Code", on: "boris", as: "the user claude", code: "KTRV-MWQD", preset: "Builder",
    where: [["Machine", <span className="id-inline">boris<Kind kind="separate" /></span>], ["Runs as", "Its own user, claude"], ["Becomes root", "No"], ["Can read", "Only its own sign-in"]],
  },
  shared: {
    name: "Claude Code", on: "MacBook", as: "your user", code: "KTRV-MWQD", preset: "Standard",
    where: [["Machine", <span className="id-inline">MacBook<Kind kind="guarded" /></span>], ["Runs as", "Your user, mike"], ["Becomes root", "No"], ["Can read", "The sign-ins of Codex and Unnamed"]],
    alert: { tone: "warning", title: "It shares your user with Codex and Unnamed", text: "Each of them can use what you allow here, and Claude Code can use theirs. Give it nothing that you wouldn’t give all three." },
  },
  root: {
    name: "Scout", on: "boris", as: "the user scout", code: "QHPD-XWLT", preset: "Look only", danger: true,
    where: [["Machine", <span className="id-inline">boris<Kind kind="separate" /></span>], ["Runs as", "Its own user, scout"], ["Becomes root", <StatusIndicator tone="danger">Yes, it’s in the group sudo</StatusIndicator>], ["Can read", "Every sign-in on boris, yours too"]],
    alert: { tone: "danger", title: "Levels can’t hold Scout on boris", text: "It can become root there, and root can read your sign-in. If you allow it, boris counts as Open, and Scout can do all that you can." },
  },
};

function Add() {
  const crumbs = <PageHeader breadcrumb={<Breadcrumb items={[{ label: "Agents", icon: "bot", href: "#" }, { label: "New agent" }]} />} />;
  if (which === "nothing") return <Frame active="agents" header={crumbs}><div className="ls-page"><div className="id-center"><EmptyState page icon="clock" title="Nothing is waiting under this code" actions={<Button size={phone ? "lg" : "md"}>See your agents</Button>}>The code <Cmd>KTRV-MWQD</Cmd> ran out after 10 minutes, or you answered it already. Run <Cmd>agent-tools agent add</Cmd> again for a new link.</EmptyState></div></div></Frame>;
  const a = ADD[which] ?? ADD.own;
  const levels = PRESET_LEVELS[a.preset] ?? {};
  const decide = <div className="id-decide"><Button size={phone ? "touch" : "lg"} variant={a.danger ? "primary" : "secondary"} block={phone}>Don’t allow</Button><Button size={phone ? "touch" : "lg"} variant={a.danger ? "danger" : "primary"} block={phone}>{a.danger ? "Allow anyway" : "Allow"}</Button></div>;
  return <Frame active="agents" header={crumbs} bar={phone ? <div className="id-barin"><span className="ls-muted">{a.preset}</span>{decide}</div> : undefined}>
    <div className="ls-page">
      <div className="id-title top"><Avatar name={a.name} bot size={phone ? 40 : 48} /><div><h1 className="ls-h1">{a.name}</h1><p>On {a.on}, as {a.as}</p><p className="small">Asked 1 min ago</p></div></div>
      <div className="id-code"><div><span className="ls-muted">Code</span><b>{a.code}</b></div><p>Your terminal on {a.on} shows the same code. If it doesn’t, or you didn’t just run the command there, don’t allow it.</p></div>
      {a.alert && <div className="id-gap"><InlineAlert tone={a.alert.tone} title={a.alert.title}>{a.alert.text}</InlineAlert></div>}
      <Card title="Where it runs"><DescriptionList labelWidth={phone ? 104 : 120} items={a.where.map(([label, value]) => ({ label, value }))} /></Card>
      <div className="id-space" />
      <SectionHeader title="Start with a preset" description="It fills in the levels below. Change any of them before you allow it, or later." />
      <div className="id-presets"><RadioGroup cards label="Preset" defaultValue={a.preset} options={PRESETS} /></div>
      <div className="id-space" />
      <SectionHeader title="What it may do" />
      <dl className="id-legend"><div><dt>Off</dt><dd>Can’t see it</dd></div><div><dt>Look</dt><dd>Only reads</dd></div><div><dt>Ask</dt><dd>You approve changes</dd></div><div><dt>Allow</dt><dd>Changes by itself</dd></div></dl>
      <Card flush>{GROUPS.map(([title, list]) => <div className="id-group" key={title}><h3>{title}</h3>{list.map(([logo, label]) => <div className={`id-level ${levels[label] ? "" : "off"}`} key={label}><Logo s={logo} /><b>{label}</b><SegmentedControl label={label} options={LEVELS} defaultValue={levels[label] ?? "Off"} /></div>)}</div>)}</Card>
      <p className="id-note ls-muted">Some things ask you every time, even on Allow: sending, deleting, sharing, unlocking, and private looks.</p>
      {!phone && <div className="id-end"><span className="ls-muted">{a.preset}</span>{decide}</div>}
    </div>
  </Frame>;
}

/* What the terminal prints. Lines of text, with a mark for each color. */
const PAINT = [[/^\$ /, "prompt"], [/^ {2}(ok|done) /, "good"], [/^ {2}note /, "note"], [/^ {2}no {2,}/, "bad"]];
function Line({ text }) {
  const hit = PAINT.find(([test]) => test.test(text));
  const linked = text.split(/(https:\/\/\S+)/).map((part, i) => part.startsWith("https://") ? <span className="link" key={i}>{part}</span> : part);
  if (!hit) return <div>{linked.length > 1 ? linked : text || "\u00a0"}</div>;
  const [, word, rest] = text.match(/^(\s*\S+)(.*)$/);
  return <div><span className={hit[1]}>{word}</span>{rest}</div>;
}
const Terminal = () => <pre className="id-term">{(TERMINALS[which] ?? "").split("\n").map((text, i) => <Line key={i} text={text} />)}</pre>;

const PAGES = { machines: Machines, machine: Machine, add: Add, terminal: Terminal };
createRoot(document.getElementById("root")).render(React.createElement(PAGES[page] ?? Machines));
