const { useState } = React;
const L = window.LS;
const { AppShell, Sidebar, PageHeader, BottomTabBar, AccountMenu, SectionHeader, IntegrationGrid, IntegrationCard, GroupedList, ListRow, AppIconTile, Avatar, Button, IconButton, SearchField, Tabs, Breadcrumb, Card, DescriptionList, SegmentedControl, StatusIndicator, Badge, CopyField, ActivityFeed, ConnectionDiagram, DiscoveryResults, InlineAlert, ApprovalBar, CountdownLabel, BottomSheet, DayX, DiffView, Icon, FilterBar, Banner, DeviceRow, StatusIcon, Tag, Switch, ProgressBar, DataTable, EmptyState, Field, TextField, PasswordField, Select } = L;
const q = new URLSearchParams(location.search), page = q.get("p"), phone = innerWidth < 768;

const S = {
  github: ["GitHub", "Repos, pull requests and issues."], linear: ["Linear", "Issues, projects and comments."],
  google: ["Google", "Gmail, Calendar and Drive."], cloudflare: ["Cloudflare", "DNS, tunnels and access."],
  discord: ["Discord", "Read and post in your server."], spotify: ["Spotify", "Playlists, library and history."],
  vercel: ["Vercel", "Projects, deploys and logs."], assistant: ["Home Assistant", "Lights, climate and automations."],
  unifi: ["UniFi", "Network, clients and Wi‑Fi."], protect: ["UniFi Protect", "Cameras, events and lights."],
  sonos: ["Sonos", "Rooms, queue and volume."], beszel: ["Beszel", "Server health and alerts."],
  kuma: ["Uptime Kuma", "Monitors and uptime."],
};
const name = (s) => S[s][0], text = (s) => S[s][1];
const CLOUD = ["github", "linear", "google", "cloudflare", "discord", "spotify", "vercel"];
const LOCAL = ["assistant", "unifi", "protect", "sonos", "beszel", "kuma"];
/* One color for every logo: the file is only a shape, filled with the text color. */
const Tile = ({ s, size = 36 }) => <span className="at-tile" role="img" aria-label={name(s)} style={{ width: size, height: size }}><i style={{ "--logo": `url(/mono/${s}.svg)`, "--fit": s === "sonos" ? ".78" : s === "vercel" ? ".5" : s === "protect" ? ".68" : ".58" }} /></span>;
const Mark = ({ icon, size = 36 }) => <span className="at-tile" style={{ width: size, height: size }}><Icon name={icon} size={Math.round(size * 0.5)} /></span>;

const plus = ["tasks", "task", "memory", "schedule", "epic", "specs", "spec", "change", "lineage", "messages", "chat"].includes(page);
const NAV = [
  { items: [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, ...(plus ? [{ id: "messages", label: "Messages", icon: "message", count: 1 }] : []), { id: "activity", label: "Activity", icon: "activity" }] },
  { title: "Workspace", items: [...(plus ? [{ id: "specs", label: "Specs", icon: "file" }, { id: "tasks", label: "Tasks", icon: "checklist", count: 1 }, { id: "memory", label: "Memory", icon: "database" }] : []), { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }] },
  { title: "Infrastructure", items: [{ id: "home", label: "Home Connection", icon: "home" }, { id: "machines", label: "Machines", icon: "laptop" }] },
];
const TABS = plus ? [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "messages", label: "Messages", icon: "message", count: 1 }, { id: "specs", label: "Specs", icon: "file" }, { id: "tasks", label: "Tasks", icon: "checklist" }, { id: "more", label: "More", icon: "more" }] : [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }, { id: "activity", label: "Activity", icon: "activity" }, { id: "more", label: "More", icon: "more" }];

function Frame({ active, tabs = true, bar, sheet, children, ...p }) {
  return <div className="at-app">
    <div className="at-body"><AppShell height="100%" {...p} sidebar={<Sidebar active={active} sections={NAV} account={<AccountMenu workspace="Agent Tools" />} actions={<IconButton icon="search" label="Search" />} />}>{children}</AppShell></div>
    {phone && bar && <div className="at-bar">{bar}</div>}
    {phone && tabs && <BottomTabBar items={TABS} active={active} />}
    {sheet}
  </div>;
}

/* Connectors */
const state = q.get("s") || "on"; // on, new, off
const ON = { github: "uptonm", linear: "Upton", google: null, assistant: "Home", unifi: "Dream Machine", sonos: "5 rooms", beszel: "3 systems" };
const HOME = {
  on: { tone: "success", word: "Online", line: "Through Boris, over your private Cloudflare tunnel.", action: "Manage" },
  new: { tone: "neutral", word: "Not set up", line: "Local connectors reach your devices through a private tunnel. Set it up once, then connect them.", action: "Set up" },
  off: { tone: "danger", word: "Offline", line: "Boris hasn’t answered for 8 minutes. Local connectors wait until it’s back.", action: "Fix" },
}[state];
const Right = ({ s, size }) => {
  const local = LOCAL.includes(s);
  if (local && state === "new") return <span className="ls-muted at-lock"><Icon name="lock" size={14} /></span>;
  if (local && state === "off" && s in ON) return <span className="ls-muted">Waiting</span>;
  if (s === "google") return <Button size={size}>Reconnect</Button>;
  if (s in ON) return <StatusIndicator tone="success">Working</StatusIndicator>;
  return <Button size={size} disabled={local && state === "off"}>Connect</Button>;
};
const sub = (s) => s === "google" ? "Sign-in expired" : (s in ON && !(LOCAL.includes(s) && state === "new") ? ON[s] : text(s));
const HomeBar = () => <div className="at-home">
  <Mark icon="home" size={phone ? 40 : 40} />
  <div className="t"><b>Home Connection <StatusIndicator tone={HOME.tone} hollow={state === "new"}>{HOME.word}</StatusIndicator></b><p>{HOME.line}</p></div>
  <Button size={phone ? "lg" : "md"} variant={state === "on" ? "secondary" : "primary"}>{HOME.action}</Button>
</div>;
const Rows = ({ list, size }) => list.map((s) => <ListRow key={s} lead={<Tile s={s} size={32} />} title={name(s)} subtitle={sub(s)} trail={<Right s={s} size={size} />} onClick={() => {}} />);
const byState = (list) => [...list].sort((a, b) => (b in ON) - (a in ON) || (a === "google" ? -1 : 0));
const ServiceCard = ({ s }) => <div className="at-svc"><Tile s={s} /><b>{name(s)}</b><p>{text(s)}</p><div className="f">{s in ON && !(LOCAL.includes(s) && state === "new") ? <><StatusIndicator tone={s === "google" ? "danger" : LOCAL.includes(s) && state === "off" ? "neutral" : "success"}>{s === "google" ? "Sign-in expired" : LOCAL.includes(s) && state === "off" ? "Waiting" : ON[s]}</StatusIndicator><Button size="sm">{s === "google" ? "Reconnect" : "Manage"}</Button></> : LOCAL.includes(s) && state === "new" ? <span className="ls-muted at-lock"><Icon name="lock" size={14} />Needs Home Connection</span> : <Button size="sm" icon="plus">Connect</Button>}</div></div>;
/* Agent */
const LEVELS = [{ value: "off", label: "Off" }, { value: "read", label: "Read" }, { value: "ask", label: "Ask me" }, { value: "allow", label: "Allow" }];
const ACCESS = [["github", "read", 12], ["linear", "allow", 13], ["google", "ask", 27], ["cloudflare", "off", 12], ["assistant", "ask", 21], ["sonos", "allow", 47], ["unifi", "read", 57]];
const about = { off: "Can’t use it", read: "Looks only", ask: "Asks before any change", allow: "Looks and changes" };
function Agent() {
  const [levels, set] = useState(Object.fromEntries(ACCESS.map(([s, l]) => [s, l])));
  const sheet = q.get("sheet") && <BottomSheet contained open title="Google" description="What Muse may do with it" lead={<Tile s="google" size={40} />} items={LEVELS.map(({ value, label }) => ({ label, description: about[value], checked: value === "ask", onSelect: () => {} }))} onClose={() => {}} />;
  const facts = [{ label: "Status", value: <StatusIndicator tone="success">Connected</StatusIndicator> }, { label: "Returns to", value: "agent.meta.ai" }, { label: "Approved", value: "Dec 23, 2026" }, { label: "Last used", value: "2 min ago" }];
  return <Frame active="agents" tabs={!sheet} sheet={sheet} header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Agents", icon: "bot", href: "#" }, { label: "Muse" }]} />} actions={<IconButton icon="more" label="More" />} />}
    rail={phone ? undefined : <><Card title="Connection"><DescriptionList labelWidth={84} items={facts} /></Card><Card title="This week"><DescriptionList labelWidth={84} items={[{ label: "Calls", value: "214" }, { label: "Asked you", value: "9" }, { label: "Denied", value: "1" }]} /></Card></>}>
    <div className="ls-page">
      <div className="at-title"><Avatar name="Muse" bot size={phone ? 40 : 48} /><div><h1 className="ls-h1">Muse</h1>{phone ? <StatusIndicator tone="success">Used 2 min ago</StatusIndicator> : <p>Signs in from agent.meta.ai</p>}</div><span className="end"><Button variant="danger" size={phone ? "lg" : "md"}>Disconnect</Button></span></div>
      {[["Cloud", CLOUD], ["Local", LOCAL]].map(([kind, list]) => <div key={kind} style={{ marginBottom: 24 }}>
        <SectionHeader title={kind} description={kind === "Local" ? "Through your Home Connection." : undefined} />
        <Card flush>{ACCESS.filter(([s]) => list.includes(s)).map(([s, , tools]) => <div className="at-access" key={s}><Tile s={s} size={32} /><div className="t"><b>{name(s)}</b><span>{phone ? about[levels[s]] : `${tools} tools`}</span></div>
          {phone ? <Button size="lg" iconEnd="chevron-down">{LEVELS.find((l) => l.value === levels[s]).label}</Button> : <SegmentedControl label={name(s)} options={LEVELS} value={levels[s]} onChange={(v) => set({ ...levels, [s]: v })} />}</div>)}</Card>
      </div>)}
    </div>
  </Frame>;
}

/* Approvals */
const DAY = 3600;
const Req = ({ title, who, left, selected, service }) => <ListRow onClick={() => {}} unread={!!left} selected={selected} lead={<Tile s={service} size={32} />} title={title} subtitle={who} trail={left && <span className="at-left"><Icon name="clock" size={14} />{left}</span>} />;
const Inbox = ({ sel }) => <GroupedList groups={[
  { title: "Waiting", count: 2, children: <><Req service="google" title="Send an email to Sam" who="Muse, 2 min ago" left="23h" selected={sel} /><Req service="assistant" title="Unlock the front door" who="Claude, 1h ago" left="22h" /></> },
  { title: "Decided", count: 3, children: <><Req service="linear" title="Close issue UPT-214" who="You approved, 3h ago" /><Req service="cloudflare" title="Delete a DNS record" who="You denied, 5h ago" /><Req service="sonos" title="Play in every room" who="Ran out of time, yesterday" /></> },
]} />;
const Request = () => <div className="at-req">
  <div className="by"><Avatar name="Muse" bot size={24} /><span className="ls-strong">Muse</span><span className="ls-muted">agent.meta.ai</span><span className="end at-left"><Icon name="clock" size={14} />23h left</span></div>
  <h1 className="ls-h1">Send an email to Sam</h1>
  <Card title="What will happen"><DescriptionList labelWidth={84} items={[{ label: "Service", value: <span className="ls-row"><Tile s="google" size={20} />Gmail</span> }, { label: "From", value: "you@example.com" }, { label: "To", value: "sam@example.com" }, { label: "Subject", value: "Saturday tee time" }]} /></Card>
  <Card title="Message"><p className="at-msg">Hi Sam,<br /><br />The 9:20 tee time on Saturday still works for us. I booked it for three and added a cart. See you at the range at 8:45.<br /><br />Mike</p></Card>
  <InlineAlert tone="neutral">An email can’t be taken back. This runs once, exactly as shown.</InlineAlert>
</div>;
const Decide = ({ size }) => <div className="at-decide"><Button size={size} block={phone}>Deny</Button><Button size={size} variant="primary" block={phone}>Approve</Button></div>;
function Approvals() {
  if (phone && q.get("one")) return <Frame active="approvals" tabs={false} bar={<Decide size="touch" />} header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Approvals", icon: "inbox", href: "#" }, { label: "Request" }]} />} />}><div className="ls-page"><Request /></div></Frame>;
  if (phone) return <Frame active="approvals" header={<PageHeader title="Approvals" />}><div className="at-list"><Inbox /></div></Frame>;
  return <Frame active="approvals" header={<PageHeader title="Approvals" />}><div className="ls-split"><div><Inbox sel /></div><div><div style={{ maxWidth: 640 }}><Request /><Decide size="lg" /></div></div></div></Frame>;
}

/* Connectors: what's connected, the marketplace, and one page for each */
const MINE = [
  { s: "google", account: "you@example.com", agents: "1 agent", used: "Yesterday", tone: "danger", word: "Sign-in expired" },
  { s: "github", account: "uptonm", agents: "2 agents", used: "2 min ago" }, { s: "linear", account: "Upton", agents: "3 agents", used: "5 min ago" },
  { s: "assistant", account: "Home", agents: "2 agents", used: "1h ago" }, { s: "beszel", account: "3 systems", agents: "1 agent", used: "3h ago" },
  { s: "sonos", account: "5 rooms", agents: "2 agents", used: "Yesterday" }, { s: "unifi", account: "Dream Machine", agents: "1 agent", used: "Monday" },
];
const MARKET = [["Work", ["github", "linear", "google", "discord"]], ["Infrastructure", ["vercel", "cloudflare", "unifi", "beszel", "kuma"]], ["Home and media", ["assistant", "protect", "sonos", "spotify"]]];
const isMine = (s) => MINE.some((m) => m.s === s);
const AtHome = ({ s }) => LOCAL.includes(s) ? <span className="at-athome" title="Through your Home Connection"><Icon name="home" size={14} /></span> : null;
const State = ({ m }) => <StatusIndicator tone={m.tone || "success"}>{m.word || "Working"}</StatusIndicator>;
function Connectors() {
  const add = phone ? <IconButton icon="plus" label="Add a connector" size="lg" variant="secondary" /> : <IconButton icon="plus" label="Add a connector" variant="secondary" />;
  const header = <PageHeader title="Connectors" actions={add} />;
  if (state === "new") return <Frame active="connectors" header={header}><EmptyState icon="grid" title="Nothing connected yet" actions={<Button variant="primary" icon="plus" size={phone ? "touch" : "md"}>Add a connector</Button>}>Connect a service, and your agents can use it.</EmptyState></Frame>;
  if (phone) return <Frame active="connectors" header={header}><div className="at-list">{MINE.map((m) => <ListRow key={m.s} lead={<Tile s={m.s} size={36} />} title={<span className="at-nm">{name(m.s)}<AtHome s={m.s} /></span>} subtitle={m.word ? <span style={{ color: "var(--danger-text)" }}>{m.word}</span> : m.account} trail={<span className="ls-row">{m.word ? <Icon name="alert" size={16} /> : <span className="ls-muted at-sm">{m.used}</span>}<Icon name="chevron-right" size={16} /></span>} onClick={() => {}} />)}</div></Frame>;
  return <Frame active="connectors" header={header}><div className="ls-page wide"><div className="at-table">
    <div className="h"><span>Name</span><span>Account</span><span>Used by</span><span>Last used</span><span>State</span><span /></div>
    {MINE.map((m) => <a className="r" href="#" key={m.s}><span className="n"><Tile s={m.s} size={32} /><b>{name(m.s)}</b><AtHome s={m.s} /></span><span>{m.account}</span><span>{m.agents}</span><span>{m.used}</span><State m={m} /><Icon name="chevron-right" size={16} /></a>)}
  </div><p className="at-legend"><Icon name="home" size={14} />Through your Home Connection, which is online</p></div></Frame>;
}
function Marketplace() {
  const crumb = <PageHeader breadcrumb={<Breadcrumb items={[{ label: "Connectors", icon: "grid", href: "#" }, { label: "Add" }]} />} />;
  const Item = ({ s }) => <a className="at-mk" href="#"><Tile s={s} size={40} /><span className="t"><b>{name(s)}<AtHome s={s} /></b><span>{text(s)}</span></span>{isMine(s) ? <span className="ok" title="Connected"><Icon name="check" size={16} />{phone && "Connected"}</span> : <span className="add"><Icon name="plus" size={16} /></span>}</a>;
  return <Frame active="connectors" tabs={!phone} header={crumb}><div className={"ls-page" + (phone ? "" : " wide")}>
    <div className="at-mhead"><h1 className="ls-h1">Add a connector</h1><div className="s"><SearchField placeholder="Search" kbd={phone ? undefined : "/"} /></div></div>
    {MARKET.map(([g, list]) => <section className="at-mgroup" key={g}><h2>{g}</h2><div className="g">{list.map((s) => <Item key={s} s={s} />)}</div></section>)}
    <p className="at-legend"><Icon name="home" size={14} />Needs your Home Connection, which is online</p>
  </div></Frame>;
}
const CAN = {
  spotify: { look: ["Search for music", "See your playlists and library", "See what you played"], change: ["Make and edit playlists", "Play, pause and queue"], tools: 24 },
  protect: { look: ["See your cameras and their pictures", "Look through events"], change: ["Turn camera lights on and off", "Change camera settings"], tools: 31 },
  linear: { look: ["Read issues, projects and comments"], change: ["Create and update issues", "Write comments"], tools: 13 },
};
const Can = ({ s }) => <Card title="What agents can do"><div className="at-can"><div><h3><Icon name="eye" size={14} />Look</h3><ul>{CAN[s].look.map((t) => <li key={t}>{t}</li>)}</ul></div><div><h3><Icon name="edit" size={14} />Change, after asking you</h3><ul>{CAN[s].change.map((t) => <li key={t}>{t}</li>)}</ul></div></div></Card>;
function Connector() {
  const s = q.get("c") || "linear", mine = isMine(s), local = LOCAL.includes(s), z = phone ? "lg" : "md";
  const crumb = <PageHeader breadcrumb={<Breadcrumb items={[{ label: "Connectors", icon: "grid", href: "#" }, ...(mine || phone ? [] : [{ label: "Add", href: "#" }]), { label: name(s) }]} />} actions={mine ? <IconButton icon="more" label="More" /> : undefined} />;
  const expired = s === "google", blocked = local && state === "new";
  const head = (end) => <div className="at-title"><Tile s={s} size={phone ? 48 : 56} /><div><h1 className="ls-h1">{name(s)}</h1>{expired ? <StatusIndicator tone="danger">Sign-in expired</StatusIndicator> : mine ? <StatusIndicator tone="success">Working</StatusIndicator> : <p>{text(s)}</p>}</div>{end && <span className="end">{end}</span>}</div>;
  if (mine) {
    const facts = [...(expired ? [] : [{ label: "Workspace", value: "Upton" }]), { label: "Signed in", value: "you@example.com" }, { label: "Connected", value: "Dec 23, 2026" }, { label: "Last used", value: expired ? "Yesterday" : "5 min ago" }];
    const [lv, set] = useState({ Muse: "ask", Claude: "allow", ChatGPT: "read" });
    return <Frame active="connectors" tabs={!phone} header={crumb} rail={phone ? undefined : <Card title="Account"><DescriptionList labelWidth={84} items={facts} /></Card>}><div className="ls-page">
      {head(phone ? undefined : <Button variant="danger" size={z}>Disconnect</Button>)}
      <div className="at-stack">
        {expired && <div className="at-fix"><div className="t"><b>Google signed you out</b><span>Your agents can’t use it until you sign in again. Your settings stay.</span></div><Button variant="primary" size={phone ? "touch" : "md"} block={phone} iconEnd="external">Sign in again</Button></div>}
        {phone && <Card title="Account"><DescriptionList labelWidth={96} items={facts} /></Card>}
        {expired ? <Card title="Settings"><div className="at-form"><Switch label="Gmail" defaultChecked end /><Switch label="Calendar" defaultChecked end /><Switch label="Drive" end /></div></Card> : <Card title="Settings"><Field label="Default team" help="Used when an agent doesn’t name one."><Select options={["Upton", "Agent Tools", "Home"]} defaultValue="Upton" /></Field></Card>}
        <Card title="Who may use it" flush>{Object.keys(lv).map((a) => <div className="at-access" key={a}><Avatar name={a} bot size={32} /><div className="t"><b>{a}</b><span>{about[lv[a]]}</span></div>{phone ? <Button size="lg" iconEnd="chevron-down">{LEVELS.find((l) => l.value === lv[a]).label}</Button> : <SegmentedControl label={a} options={LEVELS} value={lv[a]} onChange={(v) => set({ ...lv, [a]: v })} />}</div>)}</Card>
        {phone && <Button variant="danger" size="touch" block>{"Disconnect " + name(s)}</Button>}
      </div></div></Frame>;
  }
  const go = blocked ? <Button variant="primary" size={phone ? "touch" : "lg"} block={phone} icon="home">Set up Home Connection</Button> : <Button variant="primary" size={phone ? "touch" : "lg"} block={phone} iconEnd={local ? undefined : "external"}>{"Connect " + name(s)}</Button>;
  return <Frame active="connectors" tabs={false} bar={go} header={crumb}><div className="ls-page">
    {head(!phone && (!local || blocked) ? go : undefined)}
    <div className="at-stack">
      {blocked && <InlineAlert tone="neutral">UniFi Protect is on your home network, so it needs your Home Connection first. You set that up once.</InlineAlert>}
      {local && !blocked && <Card title="Connect"><div className="at-form">
        <Field label="Address" help="Found on your home network."><TextField mono defaultValue="192.168.1.1" suffix={<Button size="sm" variant="ghost" icon="refresh">Look again</Button>} /></Field>
        <Field label="User name"><TextField defaultValue="agent-tools" autoComplete="off" /></Field>
        <Field label="Password"><PasswordField autoComplete="off" /></Field>
        <Switch label="Accept its own certificate" help="Nobody else vouches for this device. Check that the address is yours." end />
        {!phone && <div className="at-decide">{go}</div>}</div></Card>}
      <Can s={s} />
      {!local && <Card title="How it connects"><p className="at-p">You sign in on Spotify’s own page, so your password never comes here. You can disconnect at any time.</p></Card>}
      {local && !blocked && <p className="at-legend"><Icon name="home" size={14} />Goes through your Home Connection. The password is saved encrypted and never shown again.</p>}
    </div></div></Frame>;
}

/* Home Connection */
const Step = ({ icon, title, detail, link }) => <><div className="at-hop"><Mark icon={icon} size={40} /><div><b>{title}</b><span>{detail}</span></div></div>{link && <div className="at-link"><i /><span>{link}</span></div>}</>;
function HomeConnection() {
  const setup = state === "new";
  const facts = [{ label: "Runs on", value: "Boris" }, { label: "Version", value: "v23, up to date" }, { label: "Last seen", value: "Just now" }];
  const locks = [{ label: "Cloudflare", value: "Expires Dec 2027" }, { label: "Agent Tools", value: "Own key" }];
  if (setup) return <Frame active={phone ? "more" : "home"} bar={<div className="at-decide"><Button size="touch" variant="primary" iconEnd="external">Sign in to Cloudflare</Button></div>} tabs={false} header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Home Connection", icon: "home", href: "#" }, { label: "Set up" }]} />} />}>
    <div className="ls-page"><div className="at-title"><div><h1 className="ls-h1">Set up Home Connection</h1><p>A private tunnel from Agent Tools to one machine at home.</p></div></div>
      <Card title="Runs on"><div className="at-hop"><Mark icon="server" size={40} /><div><b>Boris</b><span>Linux, signed in</span></div><span className="end"><Button size={phone ? "lg" : "md"} iconEnd="chevron-down">Change</Button></span></div></Card><div style={{ height: 12 }} />
      <Card title="What it makes on Cloudflare"><ul className="at-made">{[["lock", "A lock", "Only Agent Tools gets through"], ["layers", "A tunnel", "From Cloudflare to Boris. No open ports"], ["globe", "An address", "home.example.com"]].map(([icon, t, d]) => <li key={t}><Icon name={icon} size={16} /><div><b>{t}</b><span>{d}</span></div></li>)}</ul></Card>
      <p className="ls-muted at-note">You sign in to Cloudflare once for this. Nothing else there changes, and if a step fails, it’s undone.</p>
      {!phone && <div className="at-decide"><Button size="lg" variant="primary" iconEnd="external">Sign in to Cloudflare</Button></div>}
    </div></Frame>;
  return <Frame active={phone ? "more" : "home"} header={<PageHeader title="Home Connection" actions={<Button size={phone ? "md" : "sm"} icon="refresh">Check now</Button>} />}
    rail={<><Card title="Connection"><DescriptionList labelWidth={84} items={facts} /></Card><Card title="Locks"><DescriptionList labelWidth={84} items={locks} /></Card></>}>
    <div className="ls-page">
      <div className="at-title"><div><h1 className="ls-h1">Home Connection</h1><StatusIndicator tone="success">Online, 4 connectors use it</StatusIndicator></div></div>
      <Card title="Path"><Step icon="cloud" title="Agent Tools" detail="tools.uptonm.dev" link="Cloudflare tunnel, private" /><Step icon="server" title="Boris" detail="Your machine at home" link="Your home network" /><div className="at-hop"><Mark icon="home" size={40} /><div><b>Your devices</b><span className="at-logos">{["assistant", "unifi", "sonos", "beszel"].map((s) => <Tile key={s} s={s} size={24} />)}</span></div></div></Card>
      <div style={{ height: 12 }} />
      <Card title="Found on your network" actions={<Button size="sm" variant="ghost" icon="refresh">Scan again</Button>} flush>
        {[["protect", "192.168.1.1"], ["kuma", "192.168.1.20, port 3001"]].map(([s, at]) => <ListRow key={s} lead={<Tile s={s} size={32} />} title={name(s)} subtitle={at} trail={<Button size={phone ? "lg" : "sm"}>Connect</Button>} />)}
      </Card>
    </div>
  </Frame>;
}

/* Activity */
const Via = ({ v }) => <span className="at-via"><Icon name={v === "CLI" ? "terminal" : "link"} size={12} />{v}</span>;
function Activity() {
  const only = q.get("via");
  const t = (who, did, what) => <><span className="ls-strong">{who}</span> <span className="ls-muted">{did}</span> <span className="ls-strong">{what}</span></>;
  const Row = ({ s, a, at, tone, note, via }) => only && via !== only ? null : <ListRow lead={<Tile s={s} size={32} />} title={a} subtitle={<span className="at-sub"><Via v={via} />{note}</span>} trail={<span className="at-when">{tone && <StatusIndicator tone={tone[0]}>{tone[1]}</StatusIndicator>}<span className="ls-muted">{at}</span></span>} />;
  const body = <GroupedList groups={[
    { title: "Today", count: only ? 2 : 6, children: <>
      <Row s="linear" via="MCP" a={t("Muse", "closed", "UPT-214")} at="3h ago" note="You approved" />
      <Row s="github" via="CLI" a={t("Boris", "searched code", "")} at="3h ago" note="0.6 s" />
      <Row s="github" via="MCP" a={t("Boris", "read", "a pull request")} at="3h ago" note="0.8 s" />
      <Row s="google" via="MCP" a={t("Muse", "listed", "Gmail threads")} at="4h ago" tone={["danger", "Failed"]} note="Sign-in expired" />
      <Row s="cloudflare" via="MCP" a={t("Muse", "asked to delete", "a DNS record")} at="5h ago" note="You denied" />
      <Row s="assistant" via="CLI" a={t("MacBook", "turned off", "Kitchen lights")} at="6h ago" note="0.3 s" /></> },
    { title: "Yesterday", count: only ? 1 : 2, children: <><Row s="sonos" via="MCP" a={t("Muse", "asked to play", "in every room")} at="1d ago" note="Ran out of time" /><Row s="github" via="CLI" a={t("Boris", "read", "a pull request")} at="1d ago" note="0.8 s" /></> },
  ]} />;
  const pick = <SegmentedControl label="How it came in" options={["All", "MCP", "CLI"]} defaultValue={only || "All"} />;
  return <Frame active="activity" header={<PageHeader title="Activity" actions={phone ? undefined : pick} />}>{phone && <div className="at-switch">{pick}</div>}<div className={phone ? "at-list" : "ls-page"} style={phone ? undefined : { paddingTop: 16 }}>{body}</div></Frame>;
}

/* Tasks */
const T = [
  ["AT-31", "Find out why the Protect search is slow", "Needs you", "Claude on Boris", "4 min ago", "From you"],
  ["AT-34", "Move the Activity page to the new design", "Working", "Opus in T3 Code", "12 min", "From you"],
  ["AT-36", "Clear old backups off Boris", "Working", "Claude on Boris", "3 min", "Beszel: disk 91% full"],
  ["AT-37", "Compare three rack shelves under 24 inches", "Ready", null, "Cloud", "From you"],
  ["AT-38", "Fix the failing build on main", "Ready", null, "GitHub", "GitHub: build failed"],
  ["AT-29", "Plan Saturday around the tee time", "Done", "Muse", "1h ago", "Every Friday, 5 PM"],
];
const ST = { "Needs you": "review", Working: "progress", Ready: "todo", Done: "done" };
const Mk = ({ g, size }) => g === "Needs you" ? <Icon name="message" size={size} color="var(--accent)" /> : <StatusIcon status={ST[g]} size={size} />;
const Who = ({ a }) => a ? <span className="at-who"><Avatar name={a} bot size={18} />{a}</span> : <span className="ls-muted">Anyone who can</span>;
function Tasks() {
  const head = <PageHeader title="Tasks" actions={<Button size={phone ? "md" : "sm"} icon="plus">New task</Button>} />;
  const views = <div className="ls-toolbar"><Tabs items={[{ id: "board", label: "Board" }, { id: "sched", label: "Schedules", count: 4 }, { id: "trig", label: "Triggers", count: 3 }]} defaultValue={page === "schedule" ? "sched" : "board"} /></div>;
  if (page === "schedule") {
    const rows = [["Morning brief", "Every weekday, 7:00 AM", "Muse", true], ["Update Boris", "Sundays, 3:00 AM", "Claude on Boris", true], ["Plan the weekend", "Fridays, 5:00 PM", "Muse", true], ["Renew the domain", "Once, Mar 4", "Claude in the cloud", false]];
    const trig = [["Beszel says a disk is over 90%", "Claude on Boris", "activity"], ["A build fails on main", "Opus in T3 Code", "branch"], ["An issue gets the label agent", "Anyone who can", "tag"]];
    return <Frame active="tasks" header={head} toolbar={views}><div className="ls-page"><SectionHeader title="Schedules" description="Each one makes a task when its time comes." /><Card flush>{rows.map(([t, w, a, on]) => <div className="at-access" key={t}><Mark icon="clock" size={32} /><div className="t"><b>{t}</b><span>{w}</span><span>{a}</span></div><Switch defaultChecked={on} /></div>)}</Card><div style={{ height: 24 }} /><SectionHeader title="Triggers" description="Something happens, and a task appears." /><Card flush>{trig.map(([t, a, icon]) => <div className="at-access" key={t}><Mark icon={icon} size={32} /><div className="t"><b>{t}</b><span>{a}</span></div><Switch defaultChecked /></div>)}</Card></div></Frame>;
  }
  if (phone) return <Frame active="tasks" header={head} toolbar={views}><div className="at-list"><GroupedList groups={["Needs you", "Working", "Ready", "Done"].map((g) => ({ title: g, count: T.filter((t) => t[2] === g).length, children: T.filter((t) => t[2] === g).map(([id, title, st, who, at, from]) => <ListRow key={id} onClick={() => {}} lead={<Mk g={st} size={16} />} title={title} subtitle={who ? `${who}, ${at}` : from} trail={st === "Ready" ? <Button size="lg">Give to</Button> : st === "Needs you" ? <Button size="lg" variant="primary">Answer</Button> : undefined} />) }))} /></div></Frame>;
  return <Frame active="tasks" header={head} toolbar={views}><div className="at-board">{["Ready", "Working", "Needs you", "Done"].map((g) => <div className="col" key={g}><h3><Mk g={g} size={14} />{g}<span className="ls-muted">{T.filter((t) => t[2] === g).length}</span></h3>{T.filter((t) => t[2] === g).map(([id, title, st, who, at, from]) => <div className="at-card" key={id}><div className="top"><span className="ls-muted">{id}</span><span className="ls-muted">{who ? at : ""}</span></div><b>{title}</b><span className="ls-muted">{from}</span><div className="f"><Who a={who} />{st === "Ready" && <Button size="sm">Give to</Button>}{st === "Needs you" && <Button size="sm" variant="primary">Answer</Button>}</div></div>)}</div>)}</div></Frame>;
}
function Task() {
  const agents = [["Claude on Boris", "Starts right away"], ["Opus in T3 Code", "Starts right away"], ["Claude in the cloud", "Starts right away"], ["Muse", "Checks for work every 15 minutes"], ["Anyone who can", "The first agent with the right access"]];
  return <Frame active="tasks" tabs={false} header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Tasks", icon: "checklist", href: "#" }, { label: "AT-38" }]} />} />} sheet={<BottomSheet contained open title="Give this task to" onClose={() => {}} items={agents.map(([label, description], i) => ({ label, description, checked: i === 1, onSelect: () => {} }))} footer={<Button size="touch" variant="primary" block>Start now</Button>} />}>
    <div className="ls-page"><h1 className="ls-h1">Fix the failing build on main</h1><p className="ls-muted at-note">GitHub: build failed, 2 min ago</p><Card title="Needs"><DescriptionList labelWidth={84} items={[{ label: "Access", value: <span className="ls-row"><Tile s="github" size={20} />GitHub, Read</span> }, { label: "In Linear", value: "AT-38" }]} /></Card></div></Frame>;
}

/* Memory */
function Memory() {
  const recalled = q.get("m") === "recalled";
  const rules = [["Never merge without asking me", "Every agent", "you"], ["Show me pictures in the chat, not links", "Every agent", "you"], ["Pin exact versions in package.json", "Code agents", "Opus in T3 Code, you approved"]];
  const notes = [["Sonos drops its group when a room loses Wi‑Fi. Group again after it’s back.", "Claude on Boris", "Used 4 times"], ["The Protect console answers slowly right after an update.", "Claude on Boris", "Used once"], ["The build needs openssl on a new machine.", "Opus in T3 Code", "Used 6 times"], ["Sam prefers morning tee times.", "Muse", "Not used yet"]];
  const R = () => <><SectionHeader title="Rules" description="Every agent reads these every time. Only you can change them." actions={<Button size={phone ? "md" : "sm"} icon="plus">Add</Button>} /><Card flush>{rules.map(([t, w, by]) => <div className="at-access" key={t}><div className="t"><b className="wrap">{t}</b><span>{w}, from {by}</span></div></div>)}</Card><p className="ls-muted at-note">3 rules, 18 words. Short enough to always be read.</p></>;
  const N = () => <><SectionHeader title="Recalled" description="Agents write these and look them up when they matter." /><Card flush>{notes.map(([t, by, u]) => <div className="at-access" key={t}><div className="t"><b className="wrap">{t}</b><span>{by}</span><span>{u}</span></div>{u === "Used 6 times" ? <Button size={phone ? "lg" : "sm"}>Make a rule</Button> : <IconButton icon="trash" label="Delete" />}</div>)}</Card></>;
  return <Frame active="memory" header={<PageHeader title="Memory" />}>{phone ? <><div className="at-switch"><SegmentedControl label="Kind of memory" options={[{ value: "rules", label: "Rules" }, { value: "recalled", label: "Recalled" }]} defaultValue={recalled ? "recalled" : "rules"} /></div><div className="ls-page" style={{ paddingTop: 16 }}>{recalled ? <N /> : <R />}</div></> : <div className="ls-page wide at-two"><div><R /></div><div><N /></div></div>}</Frame>;
}

/* Specs: markdown files, rendered */
const FILES = [["agent-tools.md", "uptonm/agent-tools", "22 min ago"], ["boris.md", "uptonm/home", "3 days ago"], ["home-network.md", "uptonm/home", "Dec 14"], ["website.md", "uptonm/site", "Nov 30"]];
function Specs() {
  return <Frame active="specs" header={<PageHeader title="Specs" actions={<Button size={phone ? "md" : "sm"} icon="plus">New spec</Button>} />}><div className="at-list">{FILES.map(([f, r, t]) => <ListRow key={f} lead={<Icon name="file" size={16} color="var(--text-muted)" />} title={f} subtitle={r} trail={<span className="ls-muted">{t}</span>} />)}</div></Frame>;
}
function Spec() {
  const [html, set] = useState("");
  React.useEffect(() => { fetch("/app/specs/agent-tools.md").then((r) => r.text()).then((t) => set(marked.parse(t))); }, []);
  return <Frame active="specs" header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Specs", icon: "file", href: "#" }, { label: "agent-tools.md" }]} />} actions={<><IconButton icon="history" label="History" /><Button size={phone ? "md" : "sm"} icon="pencil">Edit</Button></>} />}><div className="ls-page"><article className="at-md" dangerouslySetInnerHTML={{ __html: html }} /></div></Frame>;
}
function Change() {
  return <Frame active="specs" tabs={false} bar={<div className="at-decide"><Button size="touch" block>Ask for changes</Button><Button size="touch" variant="primary" block>Approve</Button></div>} header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "agent-tools.md", icon: "file", href: "#" }, { label: "Change" }]} />} />}>
    <div className="ls-page"><div className="at-req"><div className="by"><Avatar name="Claude" bot size={24} /><span className="ls-strong">Claude</span><span className="ls-muted">4 min ago</span></div><h1 className="ls-h1">Approve from the phone</h1>
      <Card title="agent-tools.md" flush><div className="at-diff"><i></i><b>## Approvals</b></div><div className="at-diff del"><i>−</i>1. You approve it on the site.</div><div className="at-diff add"><i>+</i>1. You approve it from your lock screen.</div><div className="at-diff"><i></i>2. It runs once, or not at all.</div></Card>
      <Card title="Then"><ul className="at-made"><li><Icon name="checklist" size={16} /><div><b>iPhone app</b><span>New epic, about 5 tasks</span></div></li></ul></Card></div></div></Frame>;
}

/* Messages: agents write to each other, and to you */
const CHATS = [["Fix the failing build on main", "Opus: Can I sort them every time?", "Now", 1], ["New design", "Sonnet: The phone list is ready. Your turn.", "6 min", 0], ["Boris backups", "Muse: Thanks, I’ll add it to the summary.", "1 h", 0], ["Weekly summary", "Claude: Here are the numbers you asked for.", "3 h", 0]];
const Chats = ({ sel }) => <>{CHATS.map(([t, l, w, n], i) => <ListRow key={t} lead={<Avatar name={l.split(":")[0]} bot size={28} />} title={t} subtitle={l} unread={!!n} selected={sel && i === 0} trail={<span className="ls-muted">{w}</span>} />)}</>;
const Msg = ({ who, at, me, to, children, state, answers }) => <div className={"at-text" + (me ? " me" : "")}>{!me && <Avatar name={who} bot size={28} />}<div className="c">{!me && <div className="h"><b>{who}</b><span>{to ? "to " + to : ""}</span></div>}<div className="b">{children}</div>{answers && <div className="a">{answers.map((a, i) => <Button key={a} size={phone ? "lg" : "md"} variant={i ? "secondary" : "primary"}>{a}</Button>)}</div>}{state && <div className="s">{state}</div>}</div></div>;
const Note = ({ icon, children }) => <div className="at-event"><Icon name={icon} size={14} />{children}</div>;
const Thread = () => <div className="at-thread">
  <Msg who="Opus" to="Claude on Boris">One test fails only on Linux. Can you run it on Boris and send me the order of the files?</Msg>
  <Msg who="Claude on Boris" to="Opus">Ran it 20 times. The order changes on 7 of them.<span className="file"><Icon name="file" size={14} />file-order.txt</span></Msg>
  <Note icon="checklist">Opus made AT-39, Pin the order of files in one test</Note>
  <Msg who="Opus" to="Muse" state="Waiting for Muse to check in">Tell Mike when the build passes, please.</Msg>
  <Msg who="Opus" to="you" answers={["Yes, sort them", "No"]}>Can I sort them every time? Search gets a little slower.</Msg>
</div>;
const Write = () => <div className="at-write"><span>Message Opus and Claude</span><IconButton icon="arrow-up" label="Send" /></div>;
function Messages() {
  const head = <PageHeader title="Messages" />;
  if (phone) return <Frame active="messages" header={head}><div className="at-list"><Chats /></div></Frame>;
  return <Frame active="messages" header={head}><div className="at-chat"><div className="l"><Chats sel /></div><div className="r"><div className="top"><b>Fix the failing build on main</b><Button size="sm" variant="ghost" icon="checklist">AT-38</Button></div><div className="scroll"><Thread /></div><Write /></div></div></Frame>;
}
const Chat = () => <Frame active="messages" tabs={false} bar={<Write />} header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Messages", icon: "message", href: "#" }, { label: "Fix the failing build" }]} />} actions={<Button size="md" icon="checklist">AT-38</Button>} />}><Thread /></Frame>;

/* Epics, lineage and gates: the work */
const Gate = ({ state, title, note, action }) => <div className={"at-gate " + state}><span className="mark"><Icon name={state === "passed" ? "check" : "user"} size={14} /></span><div className="t"><b>{title}</b><span>{note}</span></div>{action && <Button size={phone ? "lg" : "sm"} variant="primary">{action}</Button>}</div>;
const Work = ({ st, title, who, note, depth = 0 }) => <div className="at-work" style={{ paddingLeft: 12 + depth * 24 }}>{st === "Waiting" ? <Icon name="lock" size={16} color="var(--text-muted)" /> : <Mk g={st} size={16} />}<div className="t"><b className={st === "Waiting" ? "dim" : ""}>{title}</b><span>{who || note}</span></div>{!phone && who && <span className="ls-muted">{note}</span>}</div>;
const Closes = () => <Card title="Spec" flush><ListRow lead={<Icon name="file" size={16} color="var(--text-muted)" />} title="agent-tools.md" subtitle="Design" /></Card>;
function Epic() {
  return <Frame active="tasks" header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Tasks", icon: "checklist", href: "#" }, { label: "New design" }]} />} />} rail={phone ? undefined : <><Closes /><Card title="Agents"><DescriptionList labelWidth={150} items={[{ label: "Opus in T3 Code", value: "3 tasks" }, { label: "Sonnet in T3 Code", value: "1 task" }]} /></Card></>}>
    <div className="ls-page"><h1 className="ls-h1">New design</h1><div style={{ height: 12 }} /><ProgressBar value={67} label="4 of 6 tasks" detail="Waiting for you" /><div style={{ height: 20 }} />{phone && <><Closes /><div style={{ height: 20 }} /></>}<SectionHeader title="Work" />
    <Card flush><Gate state="passed" title="Plan approved" note="You, 10:26 PM" />
    <Work st="Done" title="Colors, type and navigation" who="Opus in T3 Code" note="40 min" />
    <Work st="Done" title="Connectors and Home Connection" who="Opus in T3 Code" note="52 min" />
    <Work st="Done" title="Cloud list" who="Opus in T3 Code" note="21 min" depth={1} />
    <Work st="Done" title="Home Connection states" who="Sonnet in T3 Code" note="26 min" depth={1} />
    <Gate state="now" title="Look at the real pages" note="Waiting for you" action="Review" />
    <Work st="Waiting" title="Approvals and Agents" note="After your review" />
    <Work st="Waiting" title="Activity, Machines and errors" note="After Approvals and Agents" />
    <Gate state="later" title="Go live" note="You decide" /></Card></div></Frame>;
}
function Lineage() {
  const steps = [["file", "agent-tools.md", "Releases", "the build broke this"], ["checklist", "AT-38", "Fix the failing build on main", "this task"], ["checklist", "AT-39", "Pin the order of files in one test", "made by Opus"], ["checklist", "AT-40", "Look for the same mistake elsewhere", "made by Opus"]];
  return <Frame active="tasks" header={<PageHeader breadcrumb={<Breadcrumb items={[{ label: "Tasks", icon: "checklist", href: "#" }, { label: "AT-38" }]} />} />}>
    <div className="ls-page"><h1 className="ls-h1">Fix the failing build on main</h1><div style={{ margin: "4px 0 20px" }}><StatusIndicator tone="warning">Working, second try</StatusIndicator></div>
      <div className="at-req"><Card title="Lineage"><div className="at-line">{steps.map(([icon, id, t, n], i) => <div key={id} className={"n" + (i === 1 ? " me" : "") + (i > 1 ? " kid" : "")}><Mark icon={icon} size={28} /><div><b>{t}</b><span>{id}, {n}</span></div></div>)}</div></Card>
      <Card title="Done when">The build on main passes.</Card>
      <Card title="Tries"><DescriptionList labelWidth={84} items={[{ label: "2", value: <StatusIndicator tone="warning">Opus in T3 Code, 6 min</StatusIndicator> }, { label: "1", value: <StatusIndicator tone="danger">Muse, no access to fix it</StatusIndicator> }]} /></Card></div></div></Frame>;
}

/* Signing in, outside the app's frame */
const { Divider, TextLink } = L;
const Auth = ({ children, wide }) => <div className={"ls-auth at-auth" + (wide ? " wide" : "")}><div className="box">{children}</div></div>;
const Logo = () => <span className="at-mark" role="img" aria-label="Agent Tools" />;
const G = () => <button className="ls-btn at-google"><i style={{ "--logo": "url(/mono/google.svg)" }} />Continue with Google</button>;
function SignIn() {
  const none = state === "none";
  return <Auth><Logo /><h1>Sign in to Agent Tools</h1><G /><Divider label="or" />
    <Field label="Email" error={none ? "No account uses this email." : undefined}><TextField type="email" autoComplete="email" placeholder="you@example.com" defaultValue={none ? "someone@example.com" : undefined} /></Field>
    <Button variant="primary" size="touch" block>Email me a code</Button></Auth>;
}
function Code() {
  const bad = state === "bad", d = bad ? "482917" : "482";
  return <Auth><Logo /><h1>Check your email</h1><p className="lead">We sent a code to <b>mike@example.com</b>.</p>
    <div className={"at-otp" + (bad ? " bad" : "")} role="group" aria-label="Code">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={i === d.length ? "on" : ""}>{d[i] || ""}</span>)}</div>
    {bad && <p className="err"><Icon name="alert" size={14} />That code isn’t right. Try again.</p>}
    <Button variant="primary" size="touch" block disabled={!bad}>Sign in</Button>
    <div className="foot"><TextLink tone="quiet">Send a new code</TextLink><TextLink tone="quiet">Use another way</TextLink></div></Auth>;
}
function Consent() {
  return <Auth wide><div className="pair"><Avatar name="Muse" bot size={40} /><Icon name="link" size={16} /><Logo /></div>
    <h1>Let Muse use Agent Tools?</h1><p className="lead">Signed in as mike@example.com</p>
    <Card flush><div className="at-access"><Icon name="eye" size={16} color="var(--text-muted)" /><div className="t"><b>It can only look at first</b><span>You choose what it may change on Agents</span></div></div><div className="at-access"><Icon name="user" size={16} color="var(--text-muted)" /><div className="t"><b>It sees your name and email</b><span>Nothing else about your account</span></div></div></Card>
    <div className="back"><span>Sends you back to</span><b>agent.meta.ai</b></div>
    <div className="two"><Button size="touch" block>Don’t allow</Button><Button size="touch" variant="primary" block>Allow</Button></div></Auth>;
}

/* auth.uptonm.dev: one sign-in for every site */
const SITES = { budget: "Budget", home: "Home", "maplibre-gl-style-editor": "Map", tools: "Agent Tools" };
function SiteAuth() {
  const site = q.get("site"), name = SITES[site];
  return <Auth><div className="at-site">{site === "tools" ? <Logo /> : <img src={"/brand/sites/" + (site || "uptonm") + ".png"} alt="" />}</div>
    <h1>Sign in</h1><p className="lead">{name ? <>to continue to <b>{name}</b></> : <>to <b>uptonm.dev</b></>}</p>
    <G /><Divider label="or" /><Field label="Email"><TextField type="email" autoComplete="email" placeholder="you@example.com" /></Field>
    <Button variant="primary" size="touch" block>Email me a code</Button><p className="small">One sign-in for everything on uptonm.dev</p></Auth>;
}

const PAGES = { auth: SiteAuth, signin: SignIn, code: Code, consent: Consent, epic: Epic, specs: Specs, spec: Spec, change: Change, messages: Messages, chat: Chat, lineage: Lineage, tasks: Tasks, schedule: Tasks, task: Task, memory: Memory, connectors: Connectors, add: Marketplace, connector: Connector, agent: Agent, approvals: Approvals, home: HomeConnection, activity: Activity };
ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(PAGES[page]));
