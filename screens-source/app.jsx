const { useState } = React;
const L = window.LS;
const { AppShell, Sidebar, PageHeader, BottomTabBar, AccountMenu, SectionHeader, IntegrationGrid, IntegrationCard, GroupedList, ListRow, AppIconTile, Avatar, Button, IconButton, SearchField, Tabs, Breadcrumb, Card, DescriptionList, SegmentedControl, StatusIndicator, Badge, CopyField, ActivityFeed, ConnectionDiagram, DiscoveryResults, InlineAlert, ApprovalBar, CountdownLabel, BottomSheet, DayX, DiffView, Icon, FilterBar, Banner, DeviceRow } = L;
const q = new URLSearchParams(location.search), page = q.get("p"), phone = innerWidth < 768;

const S = {
  github: ["GitHub", "Repos, pull requests and issues."], linear: ["Linear", "Issues, projects and comments."],
  google: ["Google", "Gmail, Calendar and Drive."], cloudflare: ["Cloudflare", "DNS, tunnels and access."],
  discord: ["Discord", "Read and post in your server."], spotify: ["Spotify", "Playlists, library and history."],
  vercel: ["Vercel", "Projects, deploys and logs."], assistant: ["Home Assistant", "Lights, climate and automations."],
  unifi: ["UniFi", "Network, clients and Wi-Fi."], protect: ["UniFi Protect", "Cameras, events and lights."],
  sonos: ["Sonos", "Rooms, queue and volume."], beszel: ["Beszel", "Server health and alerts."],
  kuma: ["Uptime Kuma", "Monitors and uptime."],
};
const name = (s) => S[s][0], text = (s) => S[s][1];
const CLOUD = ["github", "linear", "google", "cloudflare", "discord", "spotify", "vercel"];
const LOCAL = ["assistant", "unifi", "protect", "sonos", "beszel", "kuma"];
/* One color for every logo: the file is only a shape, filled with the text color. */
const Tile = ({ s, size = 36 }) => <span className="at-tile" role="img" aria-label={name(s)} style={{ width: size, height: size }}><i style={{ "--logo": `url(/mono/${s}.svg)`, "--fit": s === "sonos" ? ".78" : s === "vercel" ? ".5" : s === "protect" ? ".68" : ".58" }} /></span>;
const Mark = ({ icon, size = 36 }) => <span className="at-tile" style={{ width: size, height: size }}><Icon name={icon} size={Math.round(size * 0.5)} /></span>;

const NAV = [
  { items: [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "activity", label: "Activity", icon: "activity" }] },
  { title: "Workspace", items: [{ id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }] },
  { title: "Infrastructure", items: [{ id: "home", label: "Home Connection", icon: "home" }, { id: "machines", label: "Machines", icon: "laptop" }] },
];
const TABS = [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }, { id: "activity", label: "Activity", icon: "activity" }, { id: "more", label: "More", icon: "more" }];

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
function Connectors() {
  const local = q.get("tab") === "local";
  if (phone) return <Frame active="connectors" header={<PageHeader title="Connectors" actions={<IconButton icon="search" label="Search" />} />}>
    <div className="at-switch"><SegmentedControl label="Kind of connector" options={[{ value: "cloud", label: "Cloud", icon: "cloud" }, { value: "local", label: "Local", icon: "home" }]} defaultValue={local ? "local" : "cloud"} /></div>
    {local ? <div className="at-local"><HomeBar /><div className="in"><Rows list={byState(LOCAL)} size="lg" /></div></div>
      : <div className="at-list"><Rows list={byState(CLOUD)} size="lg" /></div>}
  </Frame>;
  return <Frame active="connectors" header={<PageHeader title="Connectors" />} toolbar={<div className="ls-toolbar"><Tabs items={[{ id: "all", label: "All" }, { id: "cloud", label: "Cloud", icon: "cloud", count: 7 }, { id: "local", label: "Local", icon: "home", count: 6 }]} /><div className="a" style={{ width: 240 }}><SearchField placeholder="Search connectors" kbd="/" /></div></div>}>
    <div className="ls-page wide">
      <SectionHeader title="Cloud" description="You sign in on the service’s own page. Agent Tools calls it directly." />
      <div className="at-cards">{byState(CLOUD).map((s) => <ServiceCard key={s} s={s} />)}</div>
      <div style={{ height: 40 }} />
      <SectionHeader title="Local" description="Devices and servers in your home. They need your Home Connection." />
      <div className="at-local"><HomeBar /><div className="in at-cards">{byState(LOCAL).map((s) => <ServiceCard key={s} s={s} />)}</div></div>
    </div>
  </Frame>;
}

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
function Activity() {
  const t = (who, did, what) => <><span className="ls-strong">{who}</span> <span className="ls-muted">{did}</span> <span className="ls-strong">{what}</span></>;
  const Row = ({ s, a, at, tone, note }) => <ListRow lead={<Tile s={s} size={32} />} title={a} subtitle={note} trail={<span className="at-when">{tone && <StatusIndicator tone={tone[0]}>{tone[1]}</StatusIndicator>}<span className="ls-muted">{at}</span></span>} />;
  const body = <GroupedList groups={[
    { title: "Today", count: 5, children: <>
      <Row s="linear" a={t("Muse", "closed", "UPT-214")} at="3h ago" note="You approved" />
      <Row s="github" a={t("Claude on Boris", "searched code", "")} at="3h ago" note="0.6 s" />
      <Row s="google" a={t("Muse", "listed", "Gmail threads")} at="4h ago" tone={["danger", "Failed"]} note="Sign-in expired" />
      <Row s="cloudflare" a={t("Muse", "asked to delete", "a DNS record")} at="5h ago" note="You denied" />
      <Row s="assistant" a={t("Claude on MacBook", "turned off", "Kitchen lights")} at="6h ago" note="0.3 s" /></> },
    { title: "Yesterday", count: 2, children: <><Row s="sonos" a={t("Muse", "asked to play", "in every room")} at="1d ago" note="Ran out of time" /><Row s="github" a={t("Claude on Boris", "read", "a pull request")} at="1d ago" note="0.8 s" /></> },
  ]} />;
  return <Frame active="activity" header={<PageHeader title="Activity" actions={<IconButton icon="filter" label="Filter" />} />}><div className={phone ? "at-list" : "ls-page"} style={phone ? undefined : { paddingTop: 16 }}>{body}</div></Frame>;
}

const PAGES = { connectors: Connectors, agent: Agent, approvals: Approvals, home: HomeConnection, activity: Activity };
ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(PAGES[page]));
