/* Pictures only: nothing here works, and all the data is made up. */
const LS = window.LS;
const {
  AppIconTile, AppShell, Avatar, BottomSheet, BottomTabBar, Breadcrumb, Button, Card, CountdownLabel,
  DescriptionList, EmptyState, ExternalLinkButton, Field, GroupedList, Icon, IconButton, InlineAlert, InlineCode,
  ListRow, PageHeader, SearchField, SectionHeader, SegmentedControl, SheetGroup, Sidebar, StatusIndicator,
  Tag, TextArea, TextLink,
} = LS;
const query = new URLSearchParams(location.search);
const state = query.get("s");
const phone = innerWidth < 768;
const nothing = () => {};

/* ---- The frame, as it is today, with Memory and Skills in it ---- */

const SMALL = "M4 0h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4ZM4 3h2v5H4ZM10 3h2v4h-2ZM6 10h4v1a2 2 0 0 1-4 0Z";
const Account = () => <button type="button" className="ls-reset ls-ws">
  <svg className="mark" viewBox="0 0 16 16" fill="currentColor" fillRule="evenodd" aria-hidden><path d={SMALL} /></svg>
  <span className="ls-trunc">Agent Tools</span><Icon name="chevron-down" size={12} color="text-muted" />
</button>;
/* One sidebar for all six parts, and the five places Mike chose for the phone. Memory and Skills are under More there. */
const NAV = [
  { items: [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "messages", label: "Messages", icon: "message" }, { id: "activity", label: "Activity", icon: "activity" }] },
  { title: "Workspace", items: [
    { id: "tasks", label: "Tasks", icon: "checklist" }, { id: "specs", label: "Specs", icon: "file" }, { id: "artifacts", label: "Artifacts", icon: "package" },
    { id: "memory", label: "Memory", icon: "database" }, { id: "skills", label: "Skills", icon: "compass" },
    { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }] },
  { title: "Infrastructure", items: [{ id: "home", label: "Home Connection", icon: "home" }, { id: "machines", label: "Machines", icon: "laptop" }] },
];
const TABS = [
  { id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "tasks", label: "Tasks", icon: "checklist" },
  { id: "agents", label: "Agents", icon: "bot" }, { id: "activity", label: "Activity", icon: "activity" }, { id: "more", label: "More", icon: "more" },
];
const Frame = ({ active, title, parent, actions, bar, sheet, children }) => <div className="app">
  <div className="body">
    <AppShell height="100%" sidebar={<Sidebar active={active} sections={NAV} account={<Account />} />}
      header={<PageHeader title={title} actions={actions}
        breadcrumb={parent && <Breadcrumb items={[{ ...parent, href: "#" }, { label: title }]} />} />}>
      {children}
    </AppShell>
  </div>
  {phone && (bar ? <div className="bar">{bar}</div> : <BottomTabBar items={TABS} active={active === "approvals" ? active : "more"} />)}
  {sheet}
</div>;
const MEMORY = { label: "Memory", icon: "database" };

/* ---- Shared parts ---- */

/** What an agent wrote, in the box that the app already uses for it. */
const Said = ({ children, large }) => <div className={large ? "say large" : "say"}><div className="untrusted">{children}</div></div>;
const Wants = ({ children }) => <span className="untrusted line">{children}</span>;
const Logo = ({ service, size = 32 }) => <span aria-hidden style={{ display: "inline-flex" }}><AppIconTile name={service} src={`/logos/${service}.svg`} size={size} /></span>;
const Facts = ({ items, width = 104 }) => <DescriptionList labelWidth={width} items={items.map(([label, value]) => ({ label, value }))} />;
const size = phone ? "lg" : "md";

/* ---- Rules ---- */

const MOST = 1500;
const RULES = [
  "Ask me before you merge, publish or delete anything.",
  "Lead with the result, and keep it short.",
  "Say what you couldn't check. Don't guess.",
  "Give times in my time zone, not in UTC.",
  "Show me pictures in the chat, not links.",
];
const used = RULES.join("").length;
const number = (n) => n.toLocaleString("en");

const More = ({ count }) => <button type="button" className="ls-reset rule"><span className="muted">{count} more</span><Icon name="chevron-down" size={14} /></button>;
const RuleList = ({ total = used, rules = RULES, more = 0 }) => <div className="stack">
  <Card flush>
    {rules.map((rule) => <button type="button" className="ls-reset rule" key={rule}><span>{rule}</span><Icon name="pencil" size={14} /></button>)}
    {more > 0 && <More count={more} />}
  </Card>
  <p className="note">{rules.length + more} rules, {number(total)} of {number(MOST)} characters.</p>
</div>;
const WhoLink = () => <Card flush><ListRow two onClick={nothing} lead={<Icon name="bot" size={16} />} title="Who has them"
  subtitle="Claude needs a line from you" trail={<span className="pair"><StatusIndicator tone="warning">3 of 5</StatusIndicator><Icon name="chevron-right" size={14} color="text-muted" /></span>} /></Card>;
const RULES_ARE = "Every agent reads these each time it starts. The first ones count most.";
const RulesEmpty = () => <EmptyState icon="database" title="No rules yet" actions={<Button variant="primary" size={size} icon="plus">Add a rule</Button>}>
  A rule is one sentence that every agent reads each time it starts, such as “Give times in my time zone”. Only you can change them.
</EmptyState>;

/* ---- Notes ---- */

const LINE = "At the start of each chat, read my rules with Agent Tools and follow them. Before you guess something about me or my systems, look in the notes there. When you learn something that will still matter in a week, save it as a note.";
const NOTES = [
  { title: "New this week", count: 4, notes: [
    { text: "The staging site deploys from the release branch.", by: "studio", when: "1d ago", tag: "GitHub", disagree: true },
    { text: "The backup monitor turns red for a minute at 3 AM. That's no outage.", by: "ChatGPT", when: "3d ago", tag: "Uptime Kuma" },
    { text: "The calendar called Home is shared. Private things go in Personal.", by: "Muse", when: "4d ago", tag: "Calendar" },
    { text: "The build of trail-map needs openssl on a new machine.", by: "studio", when: "5d ago", tag: "GitHub" },
  ] },
  { title: "Earlier", count: 33, more: 30, notes: [
    { text: "Sonos drops its group when a room loses Wi-Fi. Group again once it's back.", by: "Muse", when: "3d ago", tag: "Sonos" },
    { text: "In Home Assistant, the lamp on the desk is called Left bank.", by: "Claude", when: "Dec 2", tag: "Home Assistant", kept: true },
    { text: "Print shop invoices go in Drive, in the folder of the year.", by: "Claude", when: "Nov 18", tag: "Drive" },
  ] },
];
const Noted = ({ text, by, when, tag, disagree, kept }) => <button type="button" className="ls-reset noted">
  <Said>{text}</Said>
  <span className="from">
    <b>{by}</b><span>checked {when}</span>
    {disagree && <StatusIndicator tone="warning">Agents disagree</StatusIndicator>}
    {kept && <span className="pair"><Icon name="lock" size={12} />Kept</span>}
    <span className="end">{tag}</span>
  </span>
</button>;
const NoteGroups = () => <div className="sections">{NOTES.map(({ title, count, notes, more }) => <div key={title} className="stack">
  <div className="head"><span className="ls-label">{title}</span><span className="muted">{count}</span></div>
  <Card flush>{notes.map((note) => <Noted key={note.text} {...note} />)}{more && <More count={more} />}</Card>
</div>)}</div>;
const NOTES_ARE = "Agents write these and look them up. A note goes after 90 days, unless an agent checks it again.";
const NotesEmpty = () => <EmptyState icon="database" title="No notes yet" actions={<Button size={size}>See who has your line</Button>}>
  Agents save what they learn here, so the next one doesn't start from zero. They do it once they have your line.
</EmptyState>;

/** Rules and notes are one page: two columns, or a switch on a phone. */
function Memory({ part, sheet }) {
  const empty = state === "empty";
  const add = <Button size={phone ? "lg" : "sm"} icon="plus">Add a rule</Button>;
  if (!phone) return <Frame active="memory" title="Memory" sheet={sheet}><div className="ls-page wide halves">
    <div className="stack"><SectionHeader title="Rules" description={RULES_ARE} actions={add} /><RuleList /><WhoLink /></div>
    <div className="stack"><SectionHeader title="Notes" count={37} description={NOTES_ARE} /><SearchField placeholder="Search notes" /><NoteGroups /></div>
  </div></Frame>;
  const full = state === "full";
  return <Frame active="memory" title="Memory" sheet={sheet}>
    <div className="switch"><SegmentedControl label="Part of memory" options={[{ value: "rules", label: "Rules" }, { value: "notes", label: "Notes" }]} defaultValue={part} /></div>
    {part === "rules"
      ? empty ? <div style={{ padding: "120px 16px 0" }}><RulesEmpty /></div>
        : <div className="ls-page stack"><p className="muted">{RULES_ARE}</p><RuleList total={full ? 1462 : used} more={full ? 14 : 0} />{add}<WhoLink /></div>
      : empty ? <div style={{ padding: "120px 16px 0" }}><NotesEmpty /></div>
        : <div className="ls-page stack"><p className="muted">{NOTES_ARE}</p><SearchField placeholder="Search notes" /><NoteGroups /></div>}
  </Frame>;
}

const TOO_LONG = "Before you change a page's design, show me a picture of how it looks now and how it would look.";
const AddRule = () => <BottomSheet contained onClose={nothing} title="Add a rule" description="One sentence that every agent reads"
  footer={<><Button size="touch" block>Cancel</Button><Button size="touch" block variant="primary" disabled>Add rule</Button></>}>
  <Field label="Rule" error={`${TOO_LONG.length - (MOST - 1462)} characters too many. Shorten it, or take out another rule.`}><TextArea rows={4} value={TOO_LONG} onChange={nothing} /></Field>
  <p className="note">All rules together may have {number(MOST)} characters. Some apps cut off what comes after that.</p>
</BottomSheet>;

/* ---- Who has the rules ---- */

const Who = ({ icon = "bot", name, children, trail }) => <div className="who"><Avatar name={name} bot icon={icon} size={32} /><div className="t"><b>{name}</b><span>{children}</span></div>{trail}</div>;
const WhoHasThem = () => <Frame active="memory" title="Who has the rules" parent={MEMORY}><div className="ls-page sections">
  <div><h1 className="ls-h1">Who has the rules</h1><p className="ls-lead" style={{ marginBottom: 0 }}>You last changed them on Dec 22.</p></div>
  <Card title="Claude needs a line from you">
    <div className="stack">
      <p>Claude's chats ignore what Agent Tools sends when they connect. Paste this into Claude once. From then on each chat asks for the rules itself, and always gets the newest.</p>
      <p className="paste">{LINE}</p>
      <div className="acts"><Button variant="primary" size={size} icon="copy">Copy the line</Button></div>
      <ul className="where"><li><b>Claude:</b> Settings, Your Claude, Instructions</li><li><b>ChatGPT:</b> Settings, Personalization, Custom instructions</li><li><b>Muse:</b> tell it in a chat to remember this</li></ul>
    </div>
  </Card>
  <div className="stack"><SectionHeader title="Have them" /><Card flush>
    <Who name="Muse" trail={<span className="ls-time">2h ago</span>}>Asked for them</Who>
    <Who name="ChatGPT" trail={<span className="ls-time">Yesterday</span>}>Asked for them</Who>
    <Who name="studio" icon="laptop" trail={<span className="ls-time">Dec 22</span>}>In a file, for Claude Code and Codex</Who>
  </Card></div>
  <div className="stack"><SectionHeader title="Don't have them" /><Card flush>
    <Who name="Claude" trail={<StatusIndicator tone="warning">Never</StatusIndicator>}>Hasn't asked for them yet</Who>
    <Who name="attic" icon="laptop" trail={<StatusIndicator tone="warning">Old ones</StatusIndicator>}>From Dec 9. The CLI brings the new ones when it next runs there.</Who>
  </Card></div>
  <InlineAlert tone="neutral" title="A rule is a request.">An agent can forget it. For what must never happen, set the agent's level to Ask me or Off. <TextLink inline href="#">Open Agents</TextLink></InlineAlert>
</div></Frame>;

/* ---- Requests, on the Approvals page as it is ---- */

const APPROVALS = { label: "Approvals", icon: "inbox" };
const MemoryTile = ({ size = 32 }) => <AppIconTile name="Memory" icon="database" size={size} />;
const Request = ({ agent, address, ago, left, title, wants, why, children }) => <article className="request">
  <div className="by"><Avatar name="Agent" bot size={24} /><div className="agent"><b>{agent}</b><span>{ago}</span><div className="address">{address}</div></div><div className="end">{left ? <CountdownLabel paused prefix="Expires in" seconds={left} /> : <span className="waits">Waits until you decide</span>}</div></div>
  <h1 className="ls-h1" style={{ marginBottom: 8 }}>{title}</h1>
  {wants && <p className="ls-lead" style={{ marginBottom: 20 }}>{wants}</p>}
  {why && <div className="why"><span>Why it asks</span><Said>{why}</Said></div>}
  <div className="stack">{children}</div>
  {!phone && <div className="buttons"><Button size="lg">Deny</Button><Button size="lg" variant="primary">Approve</Button></div>}
</article>;
const DECIDE = <><Button size="touch" block>Deny</Button><Button size="touch" block variant="primary">Approve</Button></>;
const BOX = <p className="ls-help" style={{ marginTop: 8 }}>What stands in a box was written by an agent or comes from a service. Nothing in there is from this app, whatever it says.</p>;

function Approval({ request, selected }) {
  const page = phone ? <div className="ls-page">{request}</div> : <div className="ls-split">
    <div className="list"><GroupedList groups={[
      { title: "Approvals", count: 2, children: <>
        <ListRow two selected={selected === "rule"} onClick={nothing} lead={<MemoryTile />} title={<span className="asks"><span>New rule</span><i>ChatGPT</i></span>} subtitle={<Wants>Keep every pull request under 400 lines.</Wants>} />
        <ListRow two selected={selected === "person"} onClick={nothing} lead={<MemoryTile />} title={<span className="asks"><span>Save a note</span><i>Muse</i></span>} subtitle={<Wants>Dana can't do Tuesdays in January.</Wants>} trail={<CountdownLabel paused seconds={79_300} />} />
      </> },
      { title: "Decided", count: 2, children: <>
        <ListRow two onClick={nothing} lead={<Logo service="linear" />} title={<span className="asks"><span>Comment on issue</span><i>Muse</i></span>} subtitle="You approved, 3h ago" />
        <ListRow two onClick={nothing} lead={<Logo service="cloudflare" />} title={<span className="asks"><span>Update DNS record</span><i>Claude</i></span>} subtitle="You denied, 6h ago" />
      </> },
    ]} /></div><div>{request}</div></div>;
  return <Frame active="approvals" title="Request" parent={APPROVALS} bar={DECIDE}>{page}</Frame>;
}

const SUGGESTED = "Keep every pull request under 400 lines.";
/* The same form as a suggestion for a spec: no clock, why it asks, what comes, and what your yes does. */
const Suggested = () => <Approval selected="rule" request={<Request agent="ChatGPT" address="https://chatgpt.com" ago="12 min ago" title="New rule" why="You asked for smaller pull requests in trail-map on Dec 11, Dec 17 and today.">
  <Card flush title="Your rules">
    <p className="context">{RULES[RULES.length - 1]}</p>
    <div className="diff add"><i>+</i><div>{SUGGESTED}</div></div>
  </Card>
  <Card title="When you approve"><Facts items={[
    ["Goes to", "Every agent, each time it starts"],
    ["Where", "After your 5 rules"],
    ["Room", `It takes ${SUGGESTED.length} characters, and ${number(MOST - used)} are free`],
  ]} /></Card>
  <InlineAlert tone="neutral">Is it only true for one repo? Then deny it, and say so. The agent reads your sentence.</InlineAlert>
</Request>} />;

const AboutPerson = () => <Approval selected="person" request={<Request agent="Muse" address="https://agent.meta.ai" ago="2h ago" left={79_300} title="Save a note" wants="It's about somebody else, so nothing is saved without you.">
  <Card title="The note"><Said large>Dana can't do Tuesdays in January. Suggest Thursdays.</Said>{BOX}</Card>
  <Card title="When you approve"><Facts items={[
    ["About", "Dana"],
    ["How it knows", "It saw it, in Calendar on Dec 20"],
    ["Who gets it", "Agents that may read Calendar: Muse and Claude"],
    ["Goes away", "After 90 days, unless an agent checks it again"],
  ]} /></Card>
  <InlineAlert tone="neutral">Would Dana mind? Then deny it. If you don't answer, it isn't saved.</InlineAlert>
</Request>} />;

/* ---- One note ---- */

const NOTE_ACTIONS = <><IconButton icon="pencil" label="Edit" /><IconButton icon="trash" label="Delete" /></>;
const NoteFacts = () => <>
  <Card title="Can you trust it?"><Facts items={[
    ["Written by", "Muse, Nov 28"],
    ["How it knows", <>It saw it, in <TextLink inline href="#">3 calls to Sonos</TextLink></>],
    ["Last checked", "Claude, 3d ago"],
    ["Goes away", "Mar 21, unless an agent checks it again"],
  ]} /></Card>
  <Card title="Who gets it"><Facts items={[
    ["Belongs to", <><Logo service="sonos" size={20} />Sonos</>],
    ["Agents", "Muse, Claude and ChatGPT, because they may read Sonos"],
    ["Read so far", "Claude 4 times, ChatGPT once"],
  ]} /></Card>
</>;
const NoteText = () => <div className="stack">
  <Said large>Sonos drops its group when a room loses Wi-Fi. Group again once it's back.</Said>
  <div className="acts wide"><Button size={size} icon="lock">Keep</Button><Button size={size} icon="arrow-up">Make it a rule</Button></div>
  <p className="note">A note you keep doesn't go away. Agents can disagree with it, but not change it.</p>
</div>;
const Note = ({ sheet }) => <Frame active="memory" title="Note" parent={MEMORY} actions={NOTE_ACTIONS} sheet={sheet}>
  {phone ? <div className="ls-page stack"><NoteText /><NoteFacts /></div>
    : <div className="columns"><div className="ls-page" style={{ width: "100%" }}><NoteText /></div><aside className="rail"><NoteFacts /></aside></div>}
</Frame>;

const Side = ({ title, text, facts }) => <Card title={title} footer={<Button size={size} block>This one is right</Button>}><div className="stack"><Said>{text}</Said><Facts items={facts} /></div></Card>;
const Disagree = () => <Frame active="memory" title="Note" parent={MEMORY}><div className="ls-page">
  <h1 className="ls-h1">Two agents disagree</h1>
  <p className="ls-lead" style={{ marginBottom: 20 }}>Agents get both, and are told to check. You don't have to do anything: the older one goes on Jan 6, unless an agent finds that it's still right.</p>
  <div className="stack">
    <Side title="Newer" text="The staging site deploys from the release branch." facts={[
      ["Written by", "studio, yesterday"],
      ["How it knows", "It saw it, in deploy.yml of trail-map"],
      ["Last checked", "Yesterday"],
    ]} />
    <Side title="Older" text="The staging site deploys from the main branch." facts={[
      ["Written by", "ChatGPT, Oct 30"],
      ["How it knows", "It says that you told it"],
      ["Last checked", "Nov 12"],
    ]} />
  </div>
</div></Frame>;

const Delete = () => <Note sheet={<BottomSheet contained onClose={nothing} title="Delete this note for good?" description="You can't bring it back"
  footer={<><Button size="touch" block>Cancel</Button><Button size="touch" block variant="danger-solid">Delete for good</Button></>}>
  <p>It's gone from Agent Tools at once, and later from its backups.</p>
  <SheetGroup label="These have read it, and may remember it themselves"><DescriptionList items={[{ label: "Claude", value: "4 times, last 3d ago" }, { label: "ChatGPT", value: "Once, on Dec 8" }, { label: "Muse", value: "Wrote it" }]} /></SheetGroup>
  <p>Agent Tools can't delete it there. If it had a password or a key in it, replace that too.</p>
</BottomSheet>} />;

/* ---- Skills ---- */

const SKILLS_ARE = <>Instructions for one kind of job. They're files in your repo called skills, and every agent gets the same ones.</>;
const SKILLS = [
  ["release-notes", "Write release notes from merged pull requests", "Yesterday"],
  ["code-review", "Review a pull request the way I like it", "Dec 12"],
  ["trip-plan", "Plan a weekend trip around my calendar", "Dec 4"],
  ["new-connector", "Add a service to Agent Tools, step by step", "Nov 27"],
];
const OPEN_REPO = <ExternalLinkButton href="#">Open the repo</ExternalLinkButton>;
const SkillRow = ({ name, about, trail }) => <ListRow two onClick={nothing} lead={<AppIconTile name={name} icon="compass" size={32} />} title={name} subtitle={about} trail={trail} />;
function Skills() {
  if (state === "empty") return <Frame active="skills" title="Skills"><div style={{ padding: "160px 16px 0" }}>
    <EmptyState icon="compass" title="No skills yet" actions={<Button variant="primary" size={size}>Choose a repo</Button>}>
      A skill tells agents how you want one kind of job done, such as a code review. It's a folder in a repo of yours, with a file called SKILL.md. Choose the repo, and every agent gets what's in it.
    </EmptyState>
  </div></Frame>;
  return <Frame active="skills" title="Skills"><div className="ls-page sections">
    <div className="stack"><p className="muted">{SKILLS_ARE}</p><div className="acts">{OPEN_REPO}</div></div>
    <Card flush>{SKILLS.map(([name, about, when]) => <SkillRow key={name} name={name} about={about} trail={<span className="ls-time">{when}</span>} />)}</Card>
    <div className="stack"><SectionHeader title="No agent gets this one" /><Card flush><SkillRow name="photo-sort" about="Its file doesn't say what it's for" trail={<StatusIndicator tone="danger">Broken</StatusIndicator>} /></Card></div>
  </div></Frame>;
}
const Skill = () => <Frame active="skills" title="release-notes" parent={{ label: "Skills", icon: "compass" }}><div className="ls-page sections">
  <div><h1 className="ls-h1">release-notes</h1><p className="ls-lead" style={{ marginBottom: 12 }}>Write release notes from merged pull requests</p><ExternalLinkButton href="#">Edit on GitHub</ExternalLinkButton></div>
  <Card title="SKILL.md"><div className="md">
    <h2>When</h2><p>When I ask what's new, or before a release.</p>
    <h2>Steps</h2><ol><li>Take the pull requests merged since the last release.</li><li>Group them: new, better, fixed.</li><li>Write one short sentence each, for somebody who uses the app.</li><li>Leave out what nobody can see.</li></ol>
  </div></Card>
  <Card flush title="How it reaches your agents">
    <Who name="studio, attic" icon="laptop">In the skill folders of Claude Code and Codex</Who>
    <Who name="Claude">Takes it from Agent Tools, and may ask you before it opens a new version</Who>
    <Who name="ChatGPT">Finds it when it asks Agent Tools about the job</Who>
    <Who name="Muse">Finds it when it asks Agent Tools about the job</Who>
  </Card>
</div></Frame>;

const PAGES = {
  rules: () => <Memory part="rules" sheet={state === "full" && <AddRule />} />,
  notes: () => <Memory part="notes" />,
  who: WhoHasThem, suggested: Suggested, person: AboutPerson, note: Note, disagree: Disagree, delete: Delete, skills: Skills, skill: Skill,
};
const Page = PAGES[query.get("p")];
ReactDOM.createRoot(document.getElementById("root")).render(<Page />);
