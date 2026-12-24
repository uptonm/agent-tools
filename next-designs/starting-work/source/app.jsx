import * as Kit from "../../../packages/design-kit/built/kit.js";
import { createRoot } from "react-dom/client";
const { AccountMenu, AppShell, Avatar, Badge, BottomSheet, BottomTabBar, Breadcrumb, Button, Card, CopyField, DescriptionList, EmptyState, Field, Icon, InlineAlert, ListRow, PageHeader, SectionHeader, Select, Sidebar, StatusIcon, StatusIndicator, Switch, Tabs, TextArea } = Kit;

const page = new URLSearchParams(location.search).get("p");
const phone = innerWidth < 768;
const size = phone ? "lg" : "md";

/* The frame: one sidebar for all six parts, and the five places Mike chose for the phone. */
const NAV = [
  { items: [{ id: "approvals", label: "Approvals", icon: "inbox", count: 1 }, { id: "messages", label: "Messages", icon: "message" }, { id: "activity", label: "Activity", icon: "activity" }] },
  { title: "Workspace", items: [{ id: "tasks", label: "Tasks", icon: "checklist" }, { id: "specs", label: "Specs", icon: "file" }, { id: "artifacts", label: "Artifacts", icon: "package" }, { id: "memory", label: "Memory", icon: "database" }, { id: "skills", label: "Skills", icon: "compass" }, { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }] },
  { title: "Infrastructure", items: [{ id: "home", label: "Home Connection", icon: "home" }, { id: "machines", label: "Machines", icon: "laptop" }] },
];
const TABS = [{ id: "approvals", label: "Approvals", icon: "inbox", count: 1 }, { id: "tasks", label: "Tasks", icon: "checklist" }, { id: "agents", label: "Agents", icon: "bot" }, { id: "activity", label: "Activity", icon: "activity" }, { id: "more", label: "More", icon: "more" }];
function Frame({ active, bar, sheet, children, ...shell }) {
  return <div className="sw-app">
    <div className="sw-body"><AppShell height="100%" {...shell} sidebar={<Sidebar active={active} sections={NAV} account={<AccountMenu workspace="Agent Tools" />} />}>{children}</AppShell></div>
    {phone && bar && <div className="sw-bar">{bar}</div>}
    {phone && !bar && !sheet && <BottomTabBar items={TABS} active={active} />}
    {sheet}
  </div>;
}
const Crumbs = ({ to, icon, here }) => <PageHeader breadcrumb={<Breadcrumb items={[{ label: to, icon, href: "#" }, { label: here }]} />} />;
const Logo = ({ s }) => <span className="sw-tile"><i style={{ "--logo": `url(logos/${s}.svg)` }} /></span>;
const Mark = ({ icon }) => <span className="sw-tile"><Icon name={icon} size={16} /></span>;
const Row = ({ lead, title, sub, mid, children, off }) => <div className="sw-row">{lead}<div className="t"><b className={off ? "off" : undefined}>{title}</b>{[].concat(sub).filter(Boolean).map((line) => <span key={line}>{line}</span>)}</div>{mid}{children}</div>;
const Bot = ({ px = 32 }) => <Avatar name="Agent" bot size={px} />;

/* ---------- Dispatch ---------- */
const MENU = "Make the menu readable on phones";
const TaskHead = ({ title = MENU, by = "From you, just now", repo = "harbor-coffee" }) => <div className="sw-head"><h1 className="ls-h1">{title}</h1><div className="by"><span>{by}</span>{repo && <span className="sw-repo"><Icon name="folder" size={14} />{repo}</span>}</div></div>;
const MENU_TEXT = "On a phone the price column is cut off. Show each drink with its price, without scrolling sideways.";
const Task = ({ sheet }) => <Frame active="tasks" header={<Crumbs to="Tasks" icon="checklist" here="HAR-42" />} sheet={sheet} bar={!sheet && <Button size="touch" variant="primary" icon="play" block>Start with Opus</Button>}>
  <div className="ls-page"><TaskHead /><p className="sw-text">{MENU_TEXT}</p>
    <Card flush title="Who does it"><Row lead={<Bot />} title="Opus in T3 Code" sub="Does your code tasks"><Button size={size}>Change</Button></Row></Card>
    <p className="sw-note">It works in its own copy of the repo, and the result comes back to this page.</p>
  </div>
</Frame>;
const Start = () => <Task />;
const OutOfCredits = () => <Task sheet={<BottomSheet contained open title="Start with" onClose={() => {}}
  items={[
    { label: "Opus in T3 Code", description: "Out of credits, back at 3:00 PM", onSelect() {} },
    { label: "Sonnet in T3 Code", description: "Same credits as Opus, 3:00 PM", onSelect() {} },
    { label: "Codex in T3 Code", description: "Starts right away", checked: true, onSelect() {} },
    { label: "Claude on Boris", description: "Same credits as Opus, 3:00 PM", onSelect() {} },
    { label: "Muse", description: "Takes it when it looks, about every 15 minutes", onSelect() {} },
  ]}
  footer={<Button size="touch" variant="primary" icon="play" block>Start with Codex</Button>} />} />;

const Working = () => <Frame active="tasks" header={<Crumbs to="Tasks" icon="checklist" here="HAR-42" />}>
  <div className="ls-page"><TaskHead by="From you, 2:06 PM" />
    <Card><div className="sw-stack">
      <div className="sw-state"><StatusIndicator busy>Working</StatusIndicator><span className="end">12 min</span></div>
      <div className="ls-row"><Bot px={24} /><span className="ls-strong">Opus in T3 Code</span></div>
      <div className="sw-said small">Checking the menu at 390 px wide</div>
      <div className="sw-acts"><Button size={size} iconEnd="external">Open in T3 Code</Button><Button size={size} variant="danger">Stop</Button></div>
    </div></Card>
    <p className="sw-note">You can close this page. If it needs you, it asks, and that waits in Approvals.</p>
    <p className="sw-text" style={{ marginTop: 32 }}>{MENU_TEXT}</p>
  </div>
</Frame>;

const Out = () => <Card flush title="What came out">
  <Row lead={<Logo s="github" />} title="Pull request 18" sub="Checks passed, not merged"><Button size={size} iconEnd="external">Open</Button></Row>
  <Row lead={<Logo s="vercel" />} title="Preview" sub="pr-18.example.com"><Button size={size} iconEnd="external">Open</Button></Row>
</Card>;
const Tries = () => <Card flush title="Runs">
  <Row lead={<StatusIcon status="done" />} title="Opus in T3 Code" sub="Done in 24 min" />
  <Row lead={<StatusIcon status="canceled" />} title="Sonnet in T3 Code" sub="Didn’t work: the checks failed after 9 min" />
</Card>;
const How = () => <div className="sw-acts"><Button size={size} iconEnd="external">Open in T3 Code</Button><Button size={size} icon="activity">Activity</Button></div>;
const Done = () => <Frame active="tasks" header={<Crumbs to="Tasks" icon="checklist" here="HAR-42" />}
  rail={phone ? undefined : <><Card title="This run"><DescriptionList labelWidth={84} items={[{ label: "State", value: <><StatusIcon status="done" />Done</> }, { label: "By", value: "Opus in T3 Code" }, { label: "Started", value: "By you, 2:06 PM" }, { label: "Took", value: "24 min" }]} /></Card><Tries /><Card title="How it got there"><How /></Card></>}>
  <div className="ls-page"><TaskHead by="From you, 2:06 PM" />
    <div className="sw-stack" style={{ gap: 16 }}>
      {phone && <div className="sw-state"><StatusIcon status="done" />Done<span className="end">Opus, 24 min</span></div>}
      <div className="sw-shots" style={phone ? undefined : { maxWidth: 520 }}>
        <figure><div className="frame"><img src="site-before.png" alt="The menu before: prices are cut off" /></div><figcaption>Before</figcaption></figure>
        <figure><div className="frame"><img src="site-after.png" alt="The menu after: each drink with its price" /></div><figcaption>After</figcaption></figure>
      </div>
      <div className="sw-said">The menu is one column on phones, with the price beside each drink. Nothing scrolls sideways from 320 px up, and the desktop page looks as before.</div>
      <Out />
      <div className="sw-acts"><Button size={size} icon="message">Something’s not right</Button></div>
      {phone && <><Tries /><How /></>}
    </div>
  </div>
</Frame>;

const AgentTabs = () => <div className="ls-toolbar"><Tabs label="Agents" value="who" items={[{ id: "all", label: "Agents", count: 4 }, { id: "who", label: "Who does what" }]} /></div>;
const Pick = ({ children }) => <Button size={size} iconEnd="chevron-down">{children}</Button>;
const Who = () => <Frame active="agents" header={<PageHeader title="Agents" />} toolbar={<AgentTabs />}>
  <div className="ls-page">
    <SectionHeader title="Who does what" description="Start uses this. You can pick another one each time." />
    <Card flush>
      <Row lead={<Mark icon="code" />} title="Code" sub="Needs GitHub"><Pick>Opus in T3 Code</Pick></Row>
      <Row lead={<Mark icon="home" />} title="Home" sub="Needs something at home"><Pick>Claude on Boris</Pick></Row>
      <Row lead={<Mark icon="inbox" />} title="Everything else" sub="Mail, plans, research"><Pick>Muse</Pick></Row>
    </Card>
    <div className="sw-section"><SectionHeader title="What starts by itself" description="By a schedule, by a trigger, or because an agent took the task. What you start yourself doesn’t count." />
      <Card flush>
        <div style={{ padding: "10px 8px" }}><Switch end defaultChecked label="Let agents start by themselves" help="Turn it off, and every task waits for you." /></div>
        {/* Draws the line under the switch. */}<div className="sw-row" style={{ display: "none" }} />
        <Row lead={<Bot />} title="T3 Code" sub={["None in the last 24 hours", "Signed in until Jan 22"]}><Pick>5 a day</Pick></Row>
        <Row lead={<Bot />} title="Claude on Boris" sub={["1 of 5 in the last 24 hours", "Online"]}><Pick>5 a day</Pick></Row>
        <Row lead={<Bot />} title="Muse" sub={["1 of 5 in the last 24 hours", "Looked for work 6 min ago"]}><Pick>5 a day</Pick></Row>
      </Card>
      <p className="sw-note">Each agent does one task at a time, for about an hour. Then it’s stopped.</p>
    </div>
  </div>
</Frame>;
const Nobody = () => <Frame active="agents" header={<PageHeader title="Agents" />} toolbar={<AgentTabs />}>
  <div className="ls-page">
    <EmptyState icon="play" title="No agent can be started yet" actions={<Button size={size} variant="primary">Connect T3 Code</Button>}>Connect T3 Code, and one press on a task starts a thread there, with the model you pick.</EmptyState>
    <div className="sw-section"><SectionHeader title="Others" />
      <Card flush>
        <Row lead={<Bot />} title="Claude on Boris" sub="For work at home"><Button size={size}>Set up</Button></Row>
        <Row lead={<Bot />} title="Muse" sub="Nobody can start it. It can look for work by itself"><Button size={size}>Show how</Button></Row>
      </Card></div>
  </div>
</Frame>;

/* ---------- Schedules and triggers ---------- */
const TaskTabs = ({ count }) => <div className="ls-toolbar"><Tabs label="Tasks" value="auto" items={[{ id: "work", label: "Work" }, { id: "auto", label: "Schedules and triggers", count }]} /></div>;
/* Nobody can start Muse, so it can't start right away. */
const how = (who, right) => !right ? "waits for you" : who === "Muse" ? "takes it when it looks" : "starts right away";
const Auto = ({ lead, title, when, who, right, last, on = true }) => <Row lead={lead} title={title} off={!on}
  sub={phone ? [when, on ? `${who}, ${how(who, right)}` : "Off"] : when}
  mid={!phone && <><div className="mid"><b>{who}</b>{on ? <span className="cap">{how(who, right)}</span> : "Off"}</div><div className="mid" style={{ width: 170 }}>{last}</div></>}><Switch aria-label={title} defaultChecked={on} /></Row>;
const List = () => <Frame active="tasks" header={<PageHeader title="Tasks" actions={<Button size={phone ? "md" : "sm"} icon="plus">New</Button>} />} toolbar={<TaskTabs count={8} />}>
  <div className={phone ? "ls-page" : "ls-page wide"}>
    <SectionHeader title="Schedules" description="Each one makes a task when its time comes, up to 15 minutes late." />
    <Card flush>
      <Auto lead={<Mark icon="clock" />} title="Morning brief" when="Weekdays, 6:30 AM" who="Muse" right last="Today, 6:41 AM" />
      <Auto lead={<Mark icon="clock" />} title="Update packages in every repo" when="Mondays, 5:00 AM" who="Codex in T3 Code" right last="Monday, 9 pull requests" />
      <Auto lead={<Mark icon="clock" />} title="Check the backups" when="First of the month, 4:00 AM" who="Claude on Boris" last="Dec 1, worked" />
    </Card>
    <div className="sw-section"><SectionHeader title="Triggers" description="Agent Tools looks every 15 minutes. If it finds something, it makes one task." />
      <Card flush>
        <Auto lead={<Logo s="vercel" />} title="A site doesn’t deploy" when="Vercel, production only" who="Opus in T3 Code" right last="Tuesday, fixed in 14 min" />
        <Auto lead={<Logo s="github" />} title="Checks fail on main" when="GitHub, all repos" who="Opus in T3 Code" right last="Dec 15, fixed in 31 min" />
        <Auto lead={<Logo s="uptime-kuma" />} title="Something is offline" when="Uptime Kuma, for two looks" who="Claude on Boris" right last="Dec 19, came back by itself" />
        <Auto lead={<Logo s="beszel" />} title="A machine is in trouble" when="Beszel, any alert" who="Claude on Boris" right last="Today, needs you" />
        <Auto lead={<Logo s="uptime-kuma" />} title="A certificate runs out" when="Uptime Kuma, 14 days before" who="Claude on Boris" last="Never" on={false} />
      </Card></div>
  </div>
</Frame>;
const Edit = () => <Frame active="tasks" header={<Crumbs to="Schedules and triggers" icon="checklist" here="Trigger" />} bar={<Button size="touch" variant="primary" block>Save changes</Button>}>
  <div className="ls-page"><div className="sw-title"><Logo s="uptime-kuma" /><h1 className="ls-h1" style={{ fontSize: 20, lineHeight: "28px" }}>Something is offline</h1><span className="end"><Switch aria-label="On" defaultChecked /></span></div>
    <div className="sw-form">
      <Field label="When" help="Still offline 15 minutes later, so a restart doesn’t count."><Select defaultValue="all" options={[{ value: "all", label: "Anything in Uptime Kuma" }]} /></Field>
      <Field label="What to do"><TextArea rows={4} defaultValue="Find out why it’s offline. If a restart would fix it, ask me first." /></Field>
      <Field label="Who"><Select defaultValue="b" options={[{ value: "b", label: "Claude on Boris" }]} /></Field>
      <Switch end defaultChecked label="Start right away" help="Off: the task waits until you press Start." />
    </div>
    <div className="sw-section"><SectionHeader title="Last times" />
      <Card flush>
        <Row lead={<StatusIcon status="canceled" />} title="Garage camera" sub="Dec 19, came back by itself. The task closed" />
        <Row lead={<StatusIcon status="done" />} title="Office access point" sub="Dec 11, restarted after you approved it" />
      </Card></div>
  </div>
</Frame>;
const Nothing = () => <Frame active="tasks" header={<PageHeader title="Tasks" actions={<Button size={phone ? "md" : "sm"} icon="plus">New</Button>} />} toolbar={<TaskTabs />}>
  <div className="ls-page">
    <SectionHeader title="Nothing makes tasks yet" description="Turn one of these on. They use connectors you already have, and each task waits for you until you say otherwise." />
    <Card flush>
      {[["vercel", "A site doesn’t deploy", "Vercel"], ["github", "Checks fail on main", "GitHub"], ["uptime-kuma", "Something is offline", "Uptime Kuma"], ["beszel", "A machine is in trouble", "Beszel"], ["uptime-kuma", "A certificate runs out", "Uptime Kuma"]].map(([s, t, d]) => <Row key={t} lead={<Logo s={s} />} title={t} sub={d}><Button size={size}>Turn on</Button></Row>)}
    </Card>
    <div className="sw-section"><SectionHeader title="Or at a set time" />
      <Card flush><Row lead={<Mark icon="clock" />} title="A schedule" sub="Such as weekdays, 6:30 AM"><Button size={size}>Add</Button></Row></Card></div>
  </div>
</Frame>;
const Storm = () => <Frame active="tasks" header={<Crumbs to="Tasks" icon="checklist" here="HAR-51" />} bar={<><Button size="touch" block>Close task</Button><Button size="touch" variant="primary" icon="play" block>Start again</Button></>}>
  <div className="ls-page"><TaskHead title="harbor-coffee doesn’t deploy" by="From a trigger, 1:10 AM" />
    <div className="sw-stack" style={{ gap: 16 }}>
      <InlineAlert tone="warning" title="It’s yours now">Two runs were stopped after about an hour each. It isn’t tried a third time by itself.</InlineAlert>
      <Card title="What happened"><div className="sw-stack">
        <div className="ls-row"><Logo s="vercel" /><div><div className="ls-strong" style={{ fontWeight: 500 }}>37 failed deploys since 1:10 AM</div><div className="ls-muted">All in this one task</div></div></div>
        <div className="sw-said small">Module not found: can’t resolve “./menu.json”</div>
        <p className="ls-muted">The last one, 6:52 AM. What stands in a box comes from a service or an agent.</p>
      </div></Card>
      <Card title="The last it said"><div className="sw-said small">Another job writes menu.json and pushes to main every ten minutes. Each push deletes the fix. Turn that job off first.</div></Card>
      <Card flush title="Runs"><Row lead={<StatusIcon status="canceled" />} title="Opus in T3 Code" sub="2:35 AM, stopped after 61 min" /><Row lead={<StatusIcon status="canceled" />} title="Opus in T3 Code" sub="1:20 AM, stopped after 68 min" /></Card>
    </div>
  </div>
</Frame>;

/* ---------- Claude on Boris ---------- */
const Can = () => <Card title="On Boris"><ul className="sw-made">
  {[["user", "Its own user", "Can’t open your files"], ["lock", "No sudo and no Docker", "Can’t install, restart or change the system"], ["folder", "Its own folder", "Where it keeps the repos it works on"], ["key", "Its own levels", "The CLI isn’t signed in there, so it never counts as you"]].map(([i, t, d]) => <li key={t}><Icon name={i} size={16} /><div><b>{t}</b><span>{d}</span></div></li>)}
</ul></Card>;
const Starting = () => <Card flush title="Starting">
  <Row lead={<Mark icon="play" />} title="By itself" sub="1 of 5 in the last 24 hours"><Pick>5 a day</Pick></Row>
  <Row lead={<Mark icon="card" />} title="Credits" sub="Your Claude plan, shared with T3 Code" />
</Card>;
const Levels = () => <div className="sw-section"><SectionHeader title="What it may do" description="Through Agent Tools, as for every agent." />
  <Card flush>
    <Row lead={<Logo s="beszel" />} title="Beszel" sub="Looks only"><Pick>Read</Pick></Row>
    <Row lead={<Logo s="uptime-kuma" />} title="Uptime Kuma" sub="Looks only"><Pick>Read</Pick></Row>
    <Row lead={<Logo s="unifi" />} title="UniFi" sub="Asks before any change"><Pick>Ask me</Pick></Row>
    <Row lead={<Logo s="assistant" />} title="Home Assistant" sub="Asks before any change"><Pick>Ask me</Pick></Row>
    <Row lead={<Logo s="github" />} title="GitHub" sub="Looks only"><Pick>Read</Pick></Row>
  </Card></div>;
const Boris = () => <Frame active="agents" header={<Crumbs to="Agents" icon="bot" here="Claude on Boris" />}
  rail={phone ? undefined : <><Can /><Card title="This week"><DescriptionList labelWidth={84} items={[{ label: "Runs", value: "6" }, { label: "Asked you", value: "2" }, { label: "Stopped", value: "0" }]} /></Card></>}>
  <div className="ls-page"><div className="sw-title"><Bot px={phone ? 40 : 48} /><div><h1 className="ls-h1">Claude on Boris</h1><StatusIndicator tone="success">Online, nothing to do</StatusIndicator></div></div>
    <div className="sw-stack"><Starting />{phone && <Can />}</div><Levels />
  </div>
</Frame>;
const Setup = () => <Frame active="agents" header={<Crumbs to="Agents" icon="bot" here="Set up" />}>
  <div className="ls-page"><div className="sw-head"><h1 className="ls-h1">Set up Claude on Boris</h1><div className="by">Agent Tools can then start it, over your Home Connection.</div></div>
    <div className="sw-stack" style={{ gap: 16 }}>
      <Card title="Run this on Boris"><div className="sw-stack"><CopyField mono label="Command" value="agent-tools claude set-up" /><p className="ls-muted">It asks for your password once, to make the user. Then it opens a page to sign in to Claude.</p></div></Card>
      <Card title="What it makes"><ul className="sw-made">
        {[["user", "A user without sudo", "Named claude-agent, with its own folder"], ["bot", "Claude Code", "With your Claude plan. The sign-in lasts a year"], ["key", "An agent here", "It waits on Agents until you allow it"]].map(([i, t, d]) => <li key={t}><Icon name={i} size={16} /><div><b>{t}</b><span>{d}</span></div></li>)}
      </ul></Card>
      <Card><StatusIndicator busy>Waiting for Boris</StatusIndicator></Card>
      <p className="ls-muted">To undo it, run the same command with <span className="ls-strong">remove</span>. The user and its folder go too.</p>
    </div>
  </div>
</Frame>;
const Sudo = () => <Frame active="tasks" header={<Crumbs to="Tasks" icon="checklist" here="HOME-12" />} bar={<><Button size="touch" block>Leave it</Button><Button size="touch" variant="primary" block>I ran it, check</Button></>}>
  <div className="ls-page"><TaskHead title="Boris’s disk is 91% full" by="From a trigger, 3:15 AM" repo={null} />
    <div className="sw-stack" style={{ gap: 16 }}>
      <InlineAlert tone="warning" title="Needs you">Claude on Boris may not do this itself, because it has no sudo.</InlineAlert>
      <Card title="What it found"><div className="sw-said small">System logs take 38 GB, and the oldest are from March. Cut to 2 GB, the disk is 64% full.</div></Card>
      <Card title="What you can run on Boris"><div className="sw-stack"><div className="sw-said small" style={{ fontFamily: "var(--font-mono)" }}>sudo journalctl --vacuum-size=2G</div><div className="sw-acts"><Button size={size} icon="copy">Copy command</Button></div><p className="ls-muted">An agent wrote this. Read it before you run it.</p></div></Card>
      <Card flush title="Runs"><Row lead={<StatusIcon status="done" />} title="Claude on Boris" sub="3:20 AM, 6 min" /></Card>
    </div>
  </div>
</Frame>;

const PAGES = { start: Start, credits: OutOfCredits, working: Working, done: Done, who: Who, nobody: Nobody, list: List, edit: Edit, nothing: Nothing, storm: Storm, boris: Boris, setup: Setup, sudo: Sudo };
const Page = PAGES[page] ?? Start;
createRoot(document.getElementById("root")).render(<Page />);
