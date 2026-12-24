/* Tasks, epics, lineage and gates, drawn with the design kit and sample data. ?p= picks the page, ?s= its state. */
const L = window.LS;
const { AppShell, Sidebar, PageHeader, BottomTabBar, AccountMenu, SectionHeader, GroupedList, ListRow, Avatar, Button, IconButton, Breadcrumb, Card, DescriptionList, StatusIndicator, StatusIcon, Badge, Tag, InlineAlert, BottomSheet, SheetGroup, ProgressBar, EmptyState, Field, TextField, TextArea, TextLink, Icon, Tabs } = L;
const q = new URLSearchParams(location.search), page = q.get("p") || "tasks", state = q.get("s") || "", phone = innerWidth < 768;

/* The frame: one sidebar for all six parts, and the five places Mike chose for the phone. */
/* The number on Approvals: everything that waits for Mike. On a quiet day there is none. */
const waiting = page === "approvals" || page === "gate" ? 5 : { "tasks:needs": 2, "tasks:stuck": 2, "epic:proposed": 1, "epic:grown": 2, "task:failed": 1 }[`${page}:${state}`];
const stuck = state === "stuck" ? 3 : undefined;
const NAV = [
  { items: [{ id: "approvals", label: "Approvals", icon: "inbox", count: waiting }, { id: "messages", label: "Messages", icon: "message" }, { id: "activity", label: "Activity", icon: "activity" }] },
  { title: "Workspace", items: [{ id: "tasks", label: "Tasks", icon: "checklist", count: stuck }, { id: "specs", label: "Specs", icon: "file" }, { id: "artifacts", label: "Artifacts", icon: "package" }, { id: "memory", label: "Memory", icon: "database" }, { id: "skills", label: "Skills", icon: "compass" }, { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }] },
  { title: "Infrastructure", items: [{ id: "home", label: "Home Connection", icon: "home" }, { id: "machines", label: "Machines", icon: "laptop" }] },
];
const TABS = [{ id: "approvals", label: "Approvals", icon: "inbox", count: waiting }, { id: "tasks", label: "Tasks", icon: "checklist", count: stuck }, { id: "agents", label: "Agents", icon: "bot" }, { id: "activity", label: "Activity", icon: "activity" }, { id: "more", label: "More", icon: "more" }];
function Frame({ active, tabs = true, bar, sheet, children, ...p }) {
  return <div className="at-app">
    <div className="at-body"><AppShell height="100%" {...p} sidebar={<Sidebar active={active} sections={NAV} account={<AccountMenu workspace="Agent Tools" />} actions={<IconButton icon="search" label="Search" />} />}>{children}</AppShell></div>
    {phone && bar && <div className="at-bar">{bar}</div>}
    {phone && tabs && !sheet && <BottomTabBar items={TABS} active={TABS.some((t) => t.id === active) ? active : "more"} />}
    {sheet}
  </div>;
}
const crumb = (...items) => <Breadcrumb items={items.map((label, i) => i < items.length - 1 ? { label, href: "#", icon: i ? undefined : label === "Approvals" ? "inbox" : "checklist" } : { label })} />;

/* Small parts */
const FIT = { github: ".58", google: ".58", cloudflare: ".58", vercel: ".5", "uptime-kuma": ".58" };
const Tile = ({ s, size = 32 }) => <span className="at-tile" style={{ width: size, height: size }}><i style={{ "--logo": `url(/logos/${s}.svg)`, "--fit": FIT[s] }} /></span>;
const Mark = ({ icon, size = 32 }) => <span className="at-tile" style={{ width: size, height: size }}><Icon name={icon} size={Math.round(size * 0.5)} /></span>;
const Bot = ({ a, size = 18 }) => <span className="at-who"><Avatar name={a} bot size={size} />{a}</span>;
const ST = { Ready: "todo", Working: "progress", Done: "done", Suggested: "backlog", Dropped: "canceled" };
const St = ({ g, size = 16 }) => g === "Waiting" ? <Icon name="lock" size={size} color="var(--text-muted)" /> : g === "Stuck" ? <Icon name="alert" size={size} color="var(--warning)" /> : g === "Failed" ? <Icon name="error" size={size} color="var(--danger)" /> : <StatusIcon status={ST[g]} size={size} />;
const Rows = ({ items }) => items.map(([icon, title, sub, end]) => <div className="at-access" key={title}>{typeof icon === "string" ? <Icon name={icon} size={16} color="var(--text-muted)" /> : icon}<div className="t"><b>{title}</b>{sub && <span>{sub}</span>}</div>{end && <span className="at-end">{end}</span>}</div>);
const Chip = ({ icon, children }) => <span className="at-chip"><Icon name={icon} size={12} />{children}</span>;

/* Tasks: the whole of the work, one line for each epic. */
const AGENTS = [["T3 Code", "AT-38"], ["Claude on Boris", "AT-45"], ["Claude Code on MacBook", "AT-62"], ["Muse", "AT-48"], ["ChatGPT", "AT-67"], ["Claude", "AT-31"]];
const LIST = {
  "": {
    sum: ["success", "check", "Nothing waits for you", "6 working, 5 ready, 9 done today"],
    epics: [["New design", 5, 6, "1 working", "success", "Moving"], ["iPhone app", 3, 11, "1 working", "success", "Moving"], ["Backups for Boris", 2, 6, "2 working", "success", "Moving"], ["Specs page", 1, 7, "1 working", "success", "Moving"]],
    own: [["AT-38", "Fix the failing build on main", "Working", "T3 Code, second try"], ["AT-52", "Renew the domain before Mar 4", "Ready", "2 agents can take it"], ["AT-57", "Compare three rack shelves under 24 inches", "Ready", "4 agents can take it"], ["AT-58", "Find a plumber for Thursday", "Ready", "For Muse, which looks every 15 min"]],
  },
  needs: {
    sum: ["accent", "user", "2 gates wait for you", "In New design and Backups for Boris"],
    epics: [["New design", 4, 6, "nothing can start", "accent", "Waits for you"], ["Backups for Boris", 2, 6, "1 working", "accent", "Waits for you"], ["iPhone app", 3, 11, "1 working", "success", "Moving"], ["Specs page", 1, 7, "1 working", "success", "Moving"]],
    own: [["AT-38", "Fix the failing build on main", "Working", "T3 Code, second try"], ["AT-59", "Sort the photos from the trip", "Working", "Claude, 9 min"], ["AT-52", "Renew the domain before Mar 4", "Ready", "2 agents can take it"], ["AT-57", "Compare three rack shelves under 24 inches", "Ready", "4 agents can take it"]],
  },
  stuck: {
    sum: ["warning", "alert", "3 tasks can’t move on their own", "And 2 things wait for you in Approvals"],
    cant: [["AT-55", "Answer the landlord about the lease", "Nobody can take it. It needs Gmail at Ask"], ["AT-71", "Sort search results the same way everywhere", "Waits for AT-78, which waits for this"], ["AT-80", "Order the rack shelf", "Only for Muse, which is disconnected"]],
    epics: [["iPhone app", 6, 19, "grew from 11", "accent", "Waits for you"], ["Backups for Boris", 2, 6, "1 working", "success", "Moving"], ["Specs page", 1, 7, "nothing starts", "neutral", "Stopped by you"], ["New design", 6, 6, "Dec 23", "done", "Done"]],
    own: [["AT-38", "Fix the failing build on main", "Working", <span className="at-warn">T3 Code, second and last try</span>], ["AT-58", "Find a plumber for Thursday", "Ready", "Muse went quiet. One try left, for another agent"], ["AT-52", "Renew the domain before Mar 4", "Ready", "2 agents can take it"]],
  },
};
const Sum = ({ tone, icon, title, sub, action }) => <div className="at-sum"><span className={"mark " + tone}><Icon name={icon} size={16} /></span><div className="t"><b>{title}</b><span>{sub}</span></div>{action}</div>;
const Epic1 = ([name, done, all, note, tone, word]) => <ListRow key={name} onClick={() => {}} lead={<Icon name="layers" size={16} color="var(--text-muted)" />} title={name}
  subtitle={<><span className={"at-mini" + (tone === "done" ? " done" : "")}><i style={{ width: `${(100 * done) / all}%` }} /></span>{done} of {all} done, {note}</>}
  trail={tone === "done" ? <StatusIndicator tone="success">{word}</StatusIndicator> : <StatusIndicator tone={tone} hollow={tone === "neutral"}>{word}</StatusIndicator>} />;
const Own1 = ([id, title, st, note]) => <ListRow key={id} onClick={() => {}} lead={<St g={st} />} id={phone ? undefined : id} title={title} subtitle={note} />;
function Tasks() {
  const head = <PageHeader title="Tasks" actions={<Button size={phone ? "md" : "sm"} icon="plus">New task</Button>} />;
  const tabs = <div className="ls-toolbar"><Tabs label="Tasks" value="work" items={[{ id: "work", label: "Work" }, { id: "auto", label: "Schedules and triggers", count: state === "empty" ? undefined : 8 }]} /></div>;
  if (state === "empty") return <Frame active="tasks" header={head} toolbar={tabs}><div className="ls-page">
    <EmptyState icon="checklist" title="No work yet" actions={<Button variant="primary" size={phone ? "lg" : "md"} icon="plus">New task</Button>}>Give your agents something to do. What’s ready shows up here. You press Start, or an agent that may take it does.</EmptyState>
    <div className="at-gap l" />
    <SectionHeader title="Who could work" description="Three agents could take a new task." />
    <Card flush><Rows items={[[<Avatar name="T3 Code" bot size={24} />, "T3 Code", "Starts when you press Start"], [<Avatar name="Claude on Boris" bot size={24} />, "Claude on Boris", "Starts when you press Start"], [<Avatar name="Muse" bot size={24} />, "Muse", "Looked 4 min ago, looks every 15 min"]]} /></Card>
  </div></Frame>;
  if (state === "away") return <Frame active="tasks" header={head} toolbar={tabs}><div className="ls-page">
    <InlineAlert tone="danger" title="Linear signed you out" actions={<Button size={phone ? "lg" : "md"} variant="primary">Reconnect Linear</Button>}>The work is kept there, so this page can’t show it. Agents go on with what they hold. Nobody can take, finish or add a task until you reconnect.</InlineAlert>
    <div className="at-gap l" />
    <SectionHeader title="Held right now" description="6 tasks, as of 4 min ago." />
    <Card flush><Rows items={AGENTS.map(([a, id]) => [<Avatar name={a} bot size={24} />, a, undefined, id])} /></Card>
    <p className="at-note">Agent Tools only keeps who holds which task. The words are in Linear.</p>
  </div></Frame>;
  const d = LIST[state];
  const [tone, icon, title, sub] = d.sum;
  const groups = [
    ...(d.cant ? [{ title: "Can’t move", count: d.cant.length, children: d.cant.map(([id, t, why]) => <ListRow key={id} onClick={() => {}} lead={<St g="Stuck" />} id={phone ? undefined : id} title={t} subtitle={why} />) }] : []),
    { title: "Epics", count: d.epics.length, children: d.epics.map(Epic1) },
    { title: "On their own", count: d.own.length, children: d.own.map(Own1) },
    { title: "Suggested by agents", count: 3, defaultOpen: false, children: null },
    { title: "Done today", count: state === "stuck" ? 4 : 9, defaultOpen: false, children: null },
  ];
  const sum = <Sum tone={tone} icon={icon} title={title} sub={sub} action={state === "needs" ? <Button size={phone ? "lg" : "md"} variant="primary">Open Approvals</Button> : undefined} />;
  if (phone) return <Frame active="tasks" header={head} toolbar={tabs}>{sum}<div className="at-list"><GroupedList groups={groups} /></div></Frame>;
  return <Frame active="tasks" header={head} toolbar={tabs} rail={<>
    <Card title="Agents" flush><Rows items={(state === "stuck" ? [["T3 Code", "AT-38"], ["Claude on Boris", "AT-45"], ["Claude Code on MacBook", "AT-62"], ["ChatGPT", "Looked 40 min ago"], ["Claude", "Looked 3h ago"], ["Muse", "Disconnected"]] : AGENTS).map(([a, n]) => [<Avatar name={a} bot size={24} />, a, undefined, n])} /></Card>
    <Card title="Today"><DescriptionList labelWidth={150} items={[{ label: "Done", value: state === "stuck" ? "4" : "9" }, { label: "Tries that failed", value: state === "stuck" ? "3" : "1" }, { label: "Gates you passed", value: "1" }]} /></Card></>}>
    <div className="at-main">{sum}<GroupedList groups={groups} /></div>
  </Frame>;
}

/* New task: the fewest things a task has to say. */
function NewTask() {
  const pick = [["Needs", "Cloudflare, Ask"], ["For", "Anyone who can"], ["Epic", "None"]];
  return <Frame active="tasks" header={<PageHeader title="Tasks" actions={<Button size="md" icon="plus">New task</Button>} />} sheet={<BottomSheet contained open title="New task" onClose={() => {}} footer={<Button size="touch" variant="primary" block>Add task</Button>}>
    <div className="at-sheet">
      <Field label="What"><TextField size="touch" defaultValue="Renew the domain before Mar 4" /></Field>
      <Field label="Done when" optional><TextArea rows={2} defaultValue="The domain runs until 2028." /></Field>
      <SheetGroup>{pick.map(([k, v]) => <div className="at-pick" key={k}><b>{k}</b><span>{v}</span><Icon name="chevron-right" size={14} color="var(--text-muted)" /></div>)}</SheetGroup>
      <StatusIndicator tone="success">2 agents can take it</StatusIndicator>
    </div>
  </BottomSheet>}>
    <Sum tone="success" icon="check" title="Nothing waits for you" sub="6 working, 5 ready, 9 done today" /><div className="at-list"><GroupedList groups={[{ title: "Epics", count: 4, children: LIST[""].epics.map(Epic1) }]} /></div>
  </Frame>;
}

/* An epic: its work in order, with the gates in it. */
const Gate = ({ at, title, note, action }) => <div className={"at-gate " + at}><span className="mark"><Icon name={at === "passed" ? "check" : "user"} size={14} /></span><div className="t"><b>{title}</b><span>{note}</span></div>{action && <Button size={phone ? "lg" : "sm"} variant="primary">{action}</Button>}</div>;
const Work = ({ st, id, title, note, tone, end, depth = 0 }) => <div className="at-work" style={{ paddingLeft: 12 + depth * 24 }}><St g={st} /><div className="t"><b className={st === "Waiting" ? "dim" : ""}>{title}</b><span className={tone ? "at-" + tone : ""}>{phone && end ? note.replace(/^[^:,]+/, `$&, ${end}`) : note}</span></div>{!phone && <span className="ls-muted">{end || id}</span>}</div>;
const Spec = ({ part }) => <Card title="Spec" flush><ListRow onClick={() => {}} lead={<Icon name="file" size={16} color="var(--text-muted)" />} title={part} subtitle="agent-tools.md" /></Card>;
const EPIC = {
  "": {
    name: "Backups for Boris", bar: [33, "2 of 6 tasks", "2 working"], part: "Backups", from: "Plan by Claude on Boris, Dec 22",
    work: <>
      <Gate at="passed" title="Approve the plan" note="You, Dec 22" />
      <Work st="Done" id="AT-43" title="List what’s on the disks" note="Claude on Boris, 18 min" />
      <Work st="Done" id="AT-44" title="Pick where the copies go" note="Claude, 9 min" />
      <Work st="Working" id="AT-45" title="Write the nightly copy job" note="Claude on Boris: runs by hand, timer is left" end="12 min" />
      <Work st="Ready" id="AT-46" title="Bring one folder back from a copy" note="Claude on Boris gave it back. One try left, for another agent" />
      <Work st="Working" id="AT-48" title="Add a check to Uptime Kuma" note="Muse" end="2 min" />
      <Gate at="later" title="Before anything is deleted" note="Added by Claude on Boris" />
      <Work st="Waiting" id="AT-49" title="Clear old backups off Boris" note="After the gate" />
      <Gate at="later" title="Is it true now?" note="At the end of every epic" />
    </>,
    agents: [["Claude on Boris", "AT-45"], ["Muse", "AT-48"]],
  },
  proposed: {
    name: "Move the docs to one site", bar: [0, "0 of 4 tasks", "Waits for you"], part: "Docs", from: "Plan by T3 Code, 20 min ago",
    work: <>
      <Gate at="now" title="Approve the plan" note="Nothing starts before your yes" action="Open" />
      <Work st="Waiting" id="AT-90" title="List every page and where it lives" note="After your yes" />
      <Work st="Waiting" id="AT-91" title="Set up the new site" note="After AT-90" />
      <Work st="Waiting" id="AT-92" title="Move the pages over" note="After AT-91" />
      <Work st="Waiting" id="AT-93" title="Send the old addresses to the new ones" note="After AT-92" />
      <Gate at="later" title="Is it true now?" note="At the end of every epic" />
    </>,
  },
  grown: {
    name: "iPhone app", bar: [32, "6 of 19 tasks", "Waits for you"], part: "Approve from the phone", from: "Your plan, Dec 20",
    work: <>
      <Gate at="passed" title="Approve the plan" note="You, Dec 20, with 11 tasks" />
      <div className="at-fold"><StatusIcon status="done" size={16} />6 tasks done<Icon name="chevron-down" size={14} /></div>
      <Work st="Working" id="AT-62" title="Sign in with the emailed code" note="Claude Code on MacBook" end="22 min" />
      <Work st="Failed" id="AT-63" title="Show an approval on the lock screen" note="Failed twice. Waits for you" tone="bad" />
      <Work st="Ready" id="AT-65" title="Deny from the notification" note="ChatGPT went quiet. One try left, for another agent" />
      <Gate at="now" title="It grew from 11 to 19 tasks" note="Nothing new starts" action="Open" />
      <Work st="Waiting" id="AT-71" title="Sort search results the same way everywhere" note="Waits for AT-78, which waits for this" tone="warn" />
      <Work st="Waiting" id="AT-78" title="Share one list between phone and site" note="Waits for AT-71, which waits for this" tone="warn" />
      <Work st="Waiting" id="AT-79" title="A widget with what’s waiting" note="From AT-62, by Claude Code on MacBook" />
      <Work st="Waiting" id="AT-81" title="A watch app" note="From AT-79, by Claude Code on MacBook" />
      <div className="at-fold"><Icon name="lock" size={16} />4 more that agents added, and 2 from the plan<Icon name="chevron-down" size={14} /></div>
      <Gate at="later" title="Is it true now?" note="At the end of every epic" />
    </>,
  },
};
function Epic() {
  const e = EPIC[state];
  const rail = <><Spec part={e.part} />{e.agents && <Card title="Agents" flush><Rows items={e.agents.map(([a, n]) => [<Avatar name={a} bot size={24} />, a, undefined, n])} /></Card>}<Card title="Needs"><DescriptionList labelWidth={150} items={[{ label: "Every task", value: "Nothing" }, { label: "AT-48", value: "Uptime Kuma, Allow" }]} /></Card></>;
  return <Frame active="tasks" header={<PageHeader breadcrumb={crumb("Tasks", e.name)} actions={<IconButton icon="more" label="More" />} />} rail={phone ? undefined : rail}>
    <div className="ls-page">
      <div className="at-title"><h1 className="ls-h1">{e.name}</h1><div className="under">{e.from}</div></div>
      <ProgressBar value={e.bar[0]} label={e.bar[1]} detail={e.bar[2]} /><div className="at-gap l" />
      {state === "grown" && <><InlineAlert tone="warning" title="Stopped at a gate">Agents added 8 tasks to the 11 you approved. An epic that grows by more than half waits for you.</InlineAlert><div className="at-gap l" /></>}
      {state === "proposed" && <><Card title="Plan"><p className="at-says">The docs are in three places. Put them on one site, keep every old address working, and take the other two down.</p></Card><div className="at-gap l" /></>}
      {phone && <><Spec part={e.part} /><div className="at-gap l" /></>}
      <SectionHeader title="Work" /><Card flush>{e.work}</Card>
    </div>
  </Frame>;
}

/* A task: who holds it, when it's done, what it needs, and its lineage. */
const Line = ({ steps }) => <div className="at-line">{steps.map(([icon, t, n, kind]) => <div key={t} className={"n " + (kind || "")}><Mark icon={icon} size={28} /><div><b>{t}</b><span>{n}</span></div></div>)}</div>;
const Need = ({ s, name, level, note }) => <div className="at-access"><Tile s={s} /><div className="t"><b>{name}</b><span>{note}</span></div><span className="at-end">{level} or more</span></div>;
const Try = ({ n, who, how, tone }) => <div className="at-access"><span className="n">{n}</span><div className="t"><b>{who}</b><span>{how}</span></div>{tone && <StatusIndicator tone={tone[0]}>{tone[1]}</StatusIndicator>}</div>;
const TASK = {
  "": {
    id: "AT-38", name: "Fix the failing build on main", status: <StatusIndicator tone="warning">Working, second try</StatusIndicator>,
    top: <Card title="Held by" flush><Rows items={[[<Avatar name="T3 Code" bot size={32} />, "T3 Code", <span className="at-box">Found it. The files come in another order on Linux.</span>, "6 min"]]} /></Card>,
    when: "The build on main passes.",
    needs: <><Need s="github" name="GitHub" level="Ask" note="Added after the first try" /><Need s="vercel" name="Vercel" level="Look" /></>, who: <StatusIndicator tone="success">3 of 6 agents can take it</StatusIndicator>,
    line: [["zap", "A build failed on main", "Trigger, 31 min ago"], ["checklist", "Fix the failing build on main", "AT-38, this task", "me"], ["checklist", "Pin the order of files in one test", "AT-39, a part, made by T3 Code", "kid"], ["pr", "Sort the files before the test runs", "Pull request, open", "kid"]],
    tries: <><Try n="2" who="Opus in T3 Code" how="6 min so far" tone={["warning", "Working"]} /><Try n="1" who="Muse" how={<>3 min. <span className="at-box line">I may only look at GitHub.</span></>} tone={["danger", "No access"]} /></>,
  },
  nobody: {
    id: "AT-55", name: "Answer the landlord about the lease", status: <StatusIndicator tone="neutral" hollow>Ready for 2h</StatusIndicator>,
    top: <InlineAlert tone="warning" title="Nobody can take it" actions={<Button size={phone ? "lg" : "md"}>Open Agents</Button>}>It needs Gmail at Ask, and no agent has that. Muse comes closest, with Look.</InlineAlert>,
    when: "The landlord has an answer, and you saw it before it went out.",
    needs: <Need s="google" name="Gmail" level="Ask" note="No agent has it" />, who: <StatusIndicator tone="warning">0 of 6 agents can take it</StatusIndicator>,
    line: [["user", "You", "2h ago, from your phone"], ["checklist", "Answer the landlord about the lease", "AT-55, this task", "me"]],
    tries: <div className="at-access"><div className="t"><span>None yet.</span></div></div>,
  },
  failed: {
    id: "AT-63", name: "Show an approval on the lock screen", status: <StatusIndicator tone="danger">Failed twice</StatusIndicator>,
    top: <InlineAlert tone="danger" title="It’s yours now" actions={<Button size={phone ? "lg" : "md"} variant="primary">Open in Approvals</Button>}>No agent is offered it again until you say so.</InlineAlert>,
    when: "A request shows on the locked phone within ten seconds, with Approve and Deny.",
    needs: <Need s="github" name="GitHub" level="Ask" />, who: <StatusIndicator tone="success">3 of 6 agents can take it</StatusIndicator>,
    line: [["layers", "iPhone app", "Epic, from your plan of Dec 20"], ["checklist", "Show an approval on the lock screen", "AT-63, this task", "me"], ["pr", "Send a notification for each request", "Pull request, closed", "kid"]],
    tries: <><Try n="2" who="Claude Code on MacBook" how={<>41 min. <span className="at-box">The test phone never gets the notification.</span></>} tone={["danger", "Failed"]} /><Try n="1" who="Opus in T3 Code" how="35 min. Said done. ChatGPT, on AT-65, found that no notification arrives." tone={["danger", "Wasn’t done"]} /></>,
  },
};
function Task() {
  const t = TASK[state];
  const needs = <Card title="Needs" flush footer={t.who}>{t.needs}</Card>;
  return <Frame active="tasks" header={<PageHeader breadcrumb={crumb("Tasks", t.id)} actions={<IconButton icon="more" label="More" />} />} rail={phone ? undefined : <>{needs}<Card title="In Linear"><TextLink external href="#">Open {t.id}</TextLink></Card></>}>
    <div className="ls-page">
      <div className="at-title"><h1 className="ls-h1">{t.name}</h1><div className="under">{t.status}</div></div>
      <div className="at-stack">
        {t.top}
        <Card title="Done when"><p className="at-says">{t.when}</p></Card>
        {phone && needs}
        <Card title="Lineage"><Line steps={t.line} /></Card>
        <Card title="Tries" flush>{t.tries}</Card>
        {phone && <p className="at-note" style={{ margin: 0 }}><TextLink external href="#">Open {t.id} in Linear</TextLink></p>}
      </div>
    </div>
  </Frame>;
}

/* Gates on Approvals: the one place where Mike says yes or no. */
const Req = ({ lead, title, who, sub, left, selected, unread = true }) => <ListRow onClick={() => {}} unread={unread} selected={selected} lead={lead} title={<span className="at-asks"><span>{title}</span>{who && <i>{who}</i>}</span>} subtitle={sub} trail={left && <span className="at-left"><Icon name="clock" size={14} />{left}</span>} />;
/* Everything that waits for Mike, in one order: approvals, gates, questions, tasks that failed twice. */
const Inbox = ({ sel }) => <GroupedList groups={[
  { title: "Approvals", count: 2, children: <>
    <Req lead={<Tile s="github" />} title="Merge pull request" who="T3 Code" sub={<span className="at-box line">merge #48, Sort the files before the test runs</span>} left="23h 12m" />
    <Req lead={<Tile s="google" />} title="Send an email" who="Muse" sub={<span className="at-box line">send to the plumber, about Thursday</span>} left="22h 40m" /></> },
  { title: "Gates", count: 1, children: <Req lead={<Mark icon="user" />} title="Look at the real pages" sub="Gate in New design" selected={sel === 0} /> },
  { title: "Questions", count: 1, children: <Req lead={<Avatar name="Claude" bot size={32} />} title="Sort the photos from the trip" who="Claude" sub={<span className="at-box line">By year, or by place?</span>} /> },
  { title: "Failed twice", count: 1, children: <Req lead={<Mark icon="alert" />} title="Show an approval on the lock screen" sub="AT-63 in iPhone app. Try again or drop" selected={sel === 1} /> },
  { title: "Decided", count: 2, defaultOpen: !phone, children: <>
    <Req unread={false} lead={<Mark icon="user" />} title="Approve the plan" sub="Backups for Boris. You passed it, Dec 22" />
    <Req unread={false} lead={<Tile s="cloudflare" />} title="Delete DNS record" who="Muse" sub="You denied, 5h ago" /></> },
]} />;
const Made = ({ items }) => items.map(([t, who, chips]) => <div className="at-access" key={t}><StatusIcon status="done" size={16} /><div className="t"><b>{t}</b><span>{who}</span><div>{chips.map(([i, c]) => <Chip key={c} icon={i}>{c}</Chip>)}</div></div></div>);
function GateBody() {
  if (state === "failed") return <div className="at-req">
    <div className="at-title" style={{ margin: 0 }}><div className="over"><Mark icon="user" size={24} />Failed twice, in iPhone app<span className="end at-left">Doesn’t run out</span></div><h1 className="ls-h1">Show an approval on the lock screen</h1></div>
    <Card title="Done when"><p className="at-says">A request shows on the locked phone within ten seconds, with Approve and Deny.</p></Card>
    <Card title="Tries" flush>{TASK.failed.tries}</Card>
    <Card title="What your answer does"><DescriptionList labelWidth={84} items={[{ label: "Try again", value: "Two more tries. An agent that hasn’t tried it comes first." }, { label: "Drop task", value: "It’s closed. The tasks after it in iPhone app wait for you to change the plan." }]} /></Card>
  </div>;
  return <div className="at-req">
    <div className="at-title" style={{ margin: 0 }}><div className="over"><Mark icon="user" size={24} />Gate in New design, from your plan<span className="end at-left">Doesn’t run out</span></div><h1 className="ls-h1">Look at the real pages</h1></div>
    <Card title="Done before this gate" flush><Made items={[
      ["Colors, type and navigation", "T3 Code, 40 min", [["pr", "Pull request, merged"], ["image", "6 pictures"]]],
      ["Connectors and Home Connection", "T3 Code, 52 min, with 2 parts", [["pr", "Pull request, merged"], ["image", "14 pictures"]]],
      ["Approvals and Activity", "Claude Code on MacBook, 31 min, second try", [["pr", "Pull request, merged"], ["image", "9 pictures"]]],
      ["Put it on the test address", "Claude, 4 min", [["external", "design.example.com"]]],
    ]} /></Card>
    <Card title="Starts when you pass" flush><Rows items={[[<StatusIcon status="todo" size={16} />, "Agents and Machines", "3 agents can take it"], [<StatusIcon status="todo" size={16} />, "Errors and the empty pages", "3 agents can take it"]]} /></Card>
    <Card title="Makes this true" flush><ListRow onClick={() => {}} lead={<Icon name="file" size={16} color="var(--text-muted)" />} title="Design" subtitle="agent-tools.md" /></Card>
    <InlineAlert tone="neutral">Passing lets the next tasks start. It gives no agent more access.</InlineAlert>
  </div>;
}
const GateBar = ({ size }) => <div className="at-decide">{state === "failed" ? <><Button size={size} block={phone}>Drop task</Button><Button size={size} variant="primary" block={phone}>Try again</Button></> : <><Button size={size} block={phone}>Not yet</Button><Button size={size} variant="primary" block={phone}>Pass gate</Button></>}</div>;
function GatePage() {
  const head = <PageHeader breadcrumb={crumb("Approvals", "Gate")} />;
  if (!phone) return <Frame active="approvals" header={<PageHeader title="Approvals" />}><div className="ls-split"><div><Inbox sel={state === "failed" ? 1 : 0} /></div><div><div style={{ maxWidth: 640 }}><GateBody /><GateBar size="lg" /></div></div></div></Frame>;
  const sheet = state === "notyet" && <BottomSheet contained open title="What’s missing?" description="The task opens again, and the next agent reads this first." onClose={() => {}} footer={<Button size="touch" variant="primary" block>Send back</Button>}>
    <div className="at-sheet">
      <Field label="In your words"><TextArea rows={3} defaultValue="Long names are cut off in the phone list. Check every list at 390 wide." /></Field>
      <SheetGroup label="Open again">{[["Approvals and Activity", true], ["Connectors and Home Connection", false], ["Colors, type and navigation", false]].map(([t, on]) => <div className="at-pick" key={t}><b>{t}</b>{on && <Icon name="check" size={16} color="var(--accent)" />}</div>)}</SheetGroup>
    </div>
  </BottomSheet>;
  return <Frame active="approvals" tabs={false} sheet={sheet} bar={!sheet && <GateBar size="touch" />} header={head}><div className="ls-page"><GateBody /></div></Frame>;
}
const Approvals = () => <Frame active="approvals" header={<PageHeader title="Approvals" />}><div className="at-list"><Inbox /></div></Frame>;

const PAGES = { tasks: Tasks, new: NewTask, epic: Epic, task: Task, approvals: Approvals, gate: GatePage };
/* The machine that takes the pictures has no fonts of its own, so wait for the kit's. */
Promise.all(["450", "500", "600"].map((w) => document.fonts.load(`${w} 13px "Inter Variable"`))).then(() => ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(PAGES[page])));
