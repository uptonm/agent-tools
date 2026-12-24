/* The pictures for Specs and Artifacts. All names, repos and files are made up. */
const L = window.LS;
const { AppShell, Sidebar, PageHeader, BottomTabBar, AccountMenu, GroupedList, ListRow, Avatar, Button, IconButton, SearchField, Tabs, Breadcrumb, Card, DescriptionList, SegmentedControl, Badge, InlineAlert, BottomSheet, SheetGroup, Icon, Checkbox, ProgressBar, EmptyState, Select, TextLink } = L;
const page = new URLSearchParams(location.search).get("p"), phone = innerWidth <= 768;
const S = window.SAMPLES;

/* One sidebar for all six parts, and the five places Mike chose for the phone. Specs and Artifacts are under More there. */
const NAV = [
  { items: [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "messages", label: "Messages", icon: "message" }, { id: "activity", label: "Activity", icon: "activity" }] },
  { title: "Workspace", items: [{ id: "tasks", label: "Tasks", icon: "checklist" }, { id: "specs", label: "Specs", icon: "file" }, { id: "artifacts", label: "Artifacts", icon: "package" }, { id: "memory", label: "Memory", icon: "database" }, { id: "skills", label: "Skills", icon: "compass" }, { id: "connectors", label: "Connectors", icon: "grid" }, { id: "agents", label: "Agents", icon: "bot" }] },
  { title: "Infrastructure", items: [{ id: "home", label: "Home Connection", icon: "home" }, { id: "machines", label: "Machines", icon: "laptop" }] },
];
const TABS = [{ id: "approvals", label: "Approvals", icon: "inbox", count: 2 }, { id: "tasks", label: "Tasks", icon: "checklist" }, { id: "agents", label: "Agents", icon: "bot" }, { id: "activity", label: "Activity", icon: "activity" }, { id: "more", label: "More", icon: "more" }];

function Frame({ active, bar, sheet, children, ...shell }) {
  return <div className="f-app">
    <AppShell height="100%" {...shell} sidebar={<Sidebar active={active} sections={NAV} account={<AccountMenu workspace="Agent Tools" />} />}>{children}</AppShell>
    {phone && (bar ? <div className="f-bar">{bar}</div> : <BottomTabBar items={TABS} active={active === "approvals" ? active : "more"} />)}
    {sheet}
  </div>;
}
/* The box is for what an agent wrote or wants to do. Names, titles and addresses are plain text. */
const Box = ({ children, line }) => <span className={"f-box" + (line ? " line" : "")}>{children}</span>;
const End = ({ icon, soon, children }) => <span className={"f-end" + (soon ? " soon" : "")}>{icon && <Icon name={icon} size={14} />}{children}</span>;
const Crumbs = ({ of, icon, name }) => <Breadcrumb items={[{ label: of, icon, href: "#" }, { label: name }]} />;
const nothing = () => {};

/* ---------- Specs ---------- */
const SPECS = [
  ["Backups", "basement", "22 min ago", "waits"], ["Who gets alerts", "basement", "Dec 22", "changed"], ["Watering the garden", "garden", "2h ago"],
  ["Sharing recipes", "recipes", "1d ago"], ["Weather station", "garden", "2d ago"], ["Guest Wi-Fi", "basement", "3d ago"], ["Photo library", "basement", "6d ago"],
  ["Shopping list", "recipes", "Dec 15"], ["Soil sensors", "garden", "Dec 12"], ["Door and window sensors", "basement", "Dec 9"], ["Search in recipes", "recipes", "Dec 2"], ["Quiet hours", "basement", "Nov 28"], ["Seed calendar", "garden", "Nov 21"],
];
const Mark = ({ is }) => is === "waits" ? <Badge tone="accent">1 suggestion</Badge> : is === "changed" ? <Badge tone="warning">Changed in the repo</Badge> : null;
function Specs() {
  if (page === "specs-empty") return <Frame active="specs" header={<PageHeader title="Specs" />}>
    <EmptyState icon="file" title="No specs yet" actions={<Button size="touch" iconEnd="external">Choose repos on GitHub</Button>}>A spec is a markdown file in the folder docs/specs of a repo. Put one there, or ask an agent to suggest one, and it shows up here by itself. GitHub is connected to 3 repos, and none has that folder.</EmptyState>
  </Frame>;
  const find = (q) => <div className="f-find"><SearchField placeholder="Search 52 specs" value={q} onChange={nothing} />{phone ? <IconButton icon="filter" label="Choose a repo" variant="secondary" size="lg" /> : <div style={{ width: 160 }}><Select options={["All repos"]} value="All repos" /></div>}</div>;
  if (phone) return <Frame active="specs" header={<PageHeader title="Specs" />} toolbar={find("")}>
    <div className="f-list">{SPECS.map(([title, repo, at, is]) => <ListRow key={title} onClick={nothing} title={title} subtitle={repo} trail={is ? <Mark is={is} /> : <End>{at}</End>} />)}</div>
  </Frame>;
  const M = ({ children }) => <mark>{children}</mark>;
  const Hit = ({ at, children }) => <div className="f-hit"><b>{at}</b><p>{children}</p></div>;
  return <Frame active="specs" header={<PageHeader title="Specs" />}>
    <div className="ls-page">{find("copies")}<div className="f-gap" />
      <p className="f-note" style={{ marginBottom: 12 }}>5 places in 3 of 52 specs</p>
      <div className="f-stack">
        <Card flush icon="file" title="Backups" actions={<span className="ls-muted">basement</span>}>
          <Hit at={<>Where the <M>copies</M> are</>}>The first copy is on the basement server, on two disks that hold the same.</Hit>
          <Hit at={<>How long <M>copies</M> are kept</>}>The nightly copy starts at 2:00 AM and is kept for 7 days. After that, the oldest one makes room for the newest.</Hit>
          <Hit at={<>Who may see the <M>copies</M></>}>Everyone sees their own. Dana sees how much there is, and not what’s in it.</Hit>
        </Card>
        <Card flush icon="file" title="Photo library" actions={<span className="ls-muted">basement</span>}>
          <Hit at="Deleting a photo">It goes from both phones at once. <M>Copies</M> of it stay for as long as the backups say.</Hit>
        </Card>
        <Card flush icon="file" title="Sharing recipes" actions={<span className="ls-muted">recipes</span>}>
          <Hit at="Printing">Pick how many <M>copies</M>, and the amounts are worked out for that many plates.</Hit>
        </Card>
      </div>
    </div>
  </Frame>;
}

function read(file) {
  const [before, ...rest] = S[file].replace(/^---[\s\S]*?---\n/, "").split(/^## /m);
  const [title, ...intro] = before.trim().split("\n");
  return { title: title.slice(2), intro: intro.join("\n"), names: rest.map((r) => r.split("\n")[0]), parts: rest.map((r) => "## " + r) };
}
const BACKUPS = read("backups.md"), ALERTS = read("alerts.md");
const Md = ({ text }) => <div className="f-md" dangerouslySetInnerHTML={{ __html: marked.parse(text) }} />;
const Contents = ({ names, at }) => <div><button type="button" className="f-where"><Icon name="menu" size={16} color="var(--text-muted)" /><b>{names[at] || "Contents"}</b><span className="n">{at === undefined ? `${names.length} sections` : `${at + 1} of ${names.length}`}</span><Icon name="chevron-down" size={14} color="var(--text-muted)" /></button></div>;
const Meta = () => <div className="f-meta"><span>basement</span><span>docs/specs/backups.md</span><span>You approved it Dec 20</span><TextLink href="#">Claude suggests a change</TextLink></div>;
function Spec() {
  return <Frame active="specs" header={<PageHeader breadcrumb={<Crumbs of="Specs" icon="file" name="Backups" />} actions={<><IconButton icon="search" label="Search in this spec" /><IconButton icon="more" label="More" /></>} />}
    toolbar={phone ? <Contents names={BACKUPS.names} /> : undefined}
    rail={phone ? undefined : <><Card title="Contents" flush>{BACKUPS.names.map((s, i) => <ListRow key={s} title={s} selected={i === 0} onClick={nothing} />)}</Card></>}>
    <div className="ls-page"><div className="f-md"><h1>{BACKUPS.title}</h1></div><Meta /><Md text={BACKUPS.intro + "\n\n" + BACKUPS.parts.join("\n")} /></div>
  </Frame>;
}

const Asks = ({ what, who }) => <span className="f-asks"><span>{what}</span><i>{who}</i></span>;
const Diff = ({ kind, children }) => <div className={"f-diff " + kind}><i>{kind === "add" ? "+" : "−"}</i><div>{children}</div></div>;
const Then = "After that, the oldest one makes room for the newest.";
const Goes = () => <Diff kind="del">The nightly copy starts at <mark>2:00 AM</mark> and is kept for <mark>7 days</mark>. {Then}</Diff>;
const Comes = () => <Diff kind="add">The nightly copy starts at <mark>3:30 AM</mark> and is kept for <mark>30 days</mark>. {Then}</Diff>;
const Hand = "A copy that was made by hand stays until somebody deletes it.";

function Suggestion() {
  const body = <>
    <div className="f-who"><Avatar name="Claude" bot size={24} /><b>Claude</b><span className="ls-muted">22 min ago</span><End>Waits until you decide</End></div>
    <div><h1 className="ls-h1">Change Backups</h1><p className="f-lead">Why it asks <Box>The 2:00 copy runs into the photo import and was late on 9 nights this month. Dana also asked for a file from two weeks ago, and it was gone.</Box></p></div>
    <Card flush title="How long copies are kept">
      <div className="f-view"><SegmentedControl label="How much to show" options={[{ value: "a", label: "The change" }, { value: "b", label: "In the whole spec" }]} defaultValue="a" /></div>
      <div className="f-say"><p className="dim">The key is printed on paper, in the folder with the passports.</p><h3>How long copies are kept</h3></div>
      <div className="f-diffs"><Goes /><Comes /></div>
      <div className="f-say"><p className="dim">{Hand} It has a name that says why it was made.</p></div>
    </Card>
    <Card title="When you approve"><DescriptionList labelWidth={84} items={[{ label: "Saved in", value: "basement, on main" }, { label: "File", value: "docs/specs/backups.md" }, { label: "Changes", value: "This paragraph, nothing else" }]} /></Card>
  </>;
  const answer = (size, block) => <><Button size={size} block={block}>Deny</Button><Button size={size} block={block} variant="primary">Approve</Button></>;
  const header = <PageHeader breadcrumb={<Crumbs of="Approvals" icon="inbox" name="Request" />} />;
  if (phone) return <Frame active="approvals" header={header} bar={answer("touch", true)}><div className="ls-page"><div className="f-stack">{body}</div></div></Frame>;
  const T = ({ icon }) => <span className="f-thumb"><Icon name={icon} size={16} /></span>;
  return <Frame active="approvals" header={header}><div className="ls-split">
    <div><GroupedList groups={[
      { title: "Approvals", count: 2, children: <><ListRow selected onClick={nothing} lead={<T icon="file" />} title={<Asks what="Change Backups" who="Claude" />} subtitle="How long copies are kept" /><ListRow onClick={nothing} lead={<T icon="calendar" />} title={<Asks what="Create event" who="Muse" />} subtitle={<Box line>dinner with Sam</Box>} trail={<End icon="clock">22h 54m</End>} /></> },
      { title: "Decided", count: 2, children: <><ListRow onClick={nothing} lead={<T icon="file" />} title={<Asks what="Change Quiet hours" who="Muse" />} subtitle="You approved, Nov 28" /><ListRow onClick={nothing} lead={<T icon="file" />} title={<Asks what="New spec: Guest Wi-Fi" who="Claude" />} subtitle="You approved, 3d ago" /></> },
    ]} /></div>
    <div><div className="f-stack" style={{ maxWidth: 640 }}>{body}<div className="ls-row" style={{ justifyContent: "flex-end" }}>{answer("lg")}</div></div></div>
  </div></Frame>;
}

function Two() {
  const Pick = ({ on, who, at, why, children }) => <div className={"f-pick" + (on ? " on" : "")} role="radio" aria-checked={!!on}><div className="h"><span className="r" /><b>{who}</b><span className="ls-muted">{at}</span></div><div className="why"><Box>{why}</Box></div>{children}</div>;
  return <Frame active="approvals" header={<PageHeader breadcrumb={<Crumbs of="Approvals" icon="inbox" name="2 suggestions" />} />} bar={<><Button size="touch" block>Deny both</Button><Button size="touch" block variant="primary">Approve Claude’s</Button></>}>
    <div className="ls-page"><div className="f-stack">
      <div><h1 className="ls-h1">Change Backups</h1><p className="f-lead">Two agents want to change the same paragraph in “How long copies are kept”. Pick one.</p></div>
      <Card title="Now" flush><div className="f-say"><p>The nightly copy starts at 2:00 AM and is kept for 7 days. {Then}</p></div></Card>
      <Pick on who="Claude" at="22 min ago" why="The 2:00 copy runs into the photo import."><Comes /></Pick>
      <Pick who="Muse" at="3h ago" why="Dana asked for a file from two weeks ago."><Diff kind="add">The nightly copy starts at 2:00 AM and is kept for <mark>14 days</mark>. <mark>The one from Sunday is kept for 3 months.</mark></Diff></Pick>
      <p className="f-note">The other agent hears that the text has changed, and can suggest again.</p>
    </div></div>
  </Frame>;
}

function Changed() {
  const at = 2, { title, names, parts } = ALERTS;
  return <Frame active="specs" header={<PageHeader breadcrumb={<Crumbs of="Specs" icon="file" name={title} />} actions={<><IconButton icon="search" label="Search in this spec" /><IconButton icon="more" label="More" /></>} />} toolbar={<Contents names={names} at={at} />}
    bar={<><Button size="touch" block>Put it back</Button><Button size="touch" block variant="primary">Accept it</Button></>}>
    <div className="ls-page" style={{ paddingTop: 12 }}>
      <InlineAlert tone="warning" title="Changed in the repo, not here">dana-dev pushed this to main on Dec 22. One paragraph differs from what you last approved.</InlineAlert><div style={{ height: 24 }} />
      <div className="f-md"><h2 style={{ marginTop: 0 }}>{names[at]}</h2></div>
      <div className="f-diffs"><Diff kind="del">Between <mark>10 PM</mark> and 7 AM, only water, <mark>smoke and an open door</mark> make a sound. Everything else waits until 7.</Diff><Diff kind="add">Between <mark>9 PM</mark> and 7 AM, only water <mark>and smoke</mark> make a sound. Everything else waits until 7.</Diff></div>
      <Md text={parts.slice(at + 1).join("\n")} />
    </div>
  </Frame>;
}

/* ---------- Artifacts ---------- */
const KIND = { page: "globe", picture: "image", report: "file", table: "columns", video: "play" };
const FILES = {
  Today: [["Shelf plan for the basement", "picture", "Claude", "20 min ago", "410 KB", 30], ["Dryers that fit a 24-inch closet", "page", "Muse", "2h ago", "86 KB", 30], ["Garden, one week in 20 seconds", "video", "Claude", "6h ago", "18 MB", 30]],
  Earlier: [["Why the garden sensor stops at night", "report", "Claude", "2d ago", "61 KB", 28], ["New recipe page, walked through", "video", "Claude", "4d ago", "31 MB", 26], ["Water use, November", "table", "Muse", "5d ago", "24 KB", 25], ["House manual for guests", "page", "Muse", "Dec 11", "1.2 MB"], ["Paint colors, living room", "paint", "Muse", "Dec 3", "2.8 MB", 9], ["Which seeds are left", "table", "Muse", "Dec 1", "12 KB", 7], ["Backup test, November", "report", "Claude", "Nov 26", "18 KB", 2], ["Router settings, before and after", "report", "Claude", "Nov 25", "9 KB", 1], ["Floor plan with all sensors", "page", "Claude", "Nov 8", "640 KB"]],
};
const PICTURES = { picture: "/sample/shelf-plan.svg", paint: "/sample/paint.svg" };
const Thumb = ({ kind }) => <span className="f-thumb">{PICTURES[kind] ? <img alt="" src={PICTURES[kind]} /> : <Icon name={KIND[kind]} size={16} />}</span>;
const Left = ({ days }) => days === undefined ? <End icon="star">Kept</End> : <End soon={days < 3}>{days} {days === 1 ? "day" : "days"} left</End>;
const FileRow = ([title, kind, who, at, size, days]) => <ListRow key={title} onClick={nothing} lead={<Thumb kind={kind} />} title={title} subtitle={`${who}, ${at}${phone ? "" : `, ${size}`}`} trail={<Left days={days} />} />;
const Views = () => <Tabs label="Which" items={[{ id: "all", label: "All" }, { id: "kept", label: "Kept" }]} />;
function Artifacts() {
  if (page === "artifacts-empty") return <Frame active="artifacts" header={<PageHeader title="Artifacts" />}>
    <EmptyState icon="package" title="No artifacts yet">When an agent makes a report, a picture or a page for you, it lands here, and you get a link. Everything goes away after 30 days unless you keep it.</EmptyState>
  </Frame>;
  const list = <GroupedList groups={Object.entries(FILES).map(([title, files]) => ({ title, count: title === "Earlier" ? 38 : files.length, children: files.map(FileRow) }))} />;
  if (phone) return <Frame active="artifacts" header={<PageHeader title="Artifacts" />} toolbar={<div className="f-find"><SearchField placeholder="Search" value="" onChange={nothing} /><Views /></div>}><div className="f-list" style={{ paddingTop: 0 }}>{list}</div></Frame>;
  return <Frame active="artifacts" header={<PageHeader title="Artifacts" />} toolbar={<div className="ls-toolbar"><Views /><div className="a" style={{ width: 260 }}><SearchField placeholder="Search" kbd="/" /></div></div>}
    rail={<Card title="Room"><div className="f-stack"><ProgressBar value={7} label="Kept" detail="0.2 of 3 GB" /><ProgressBar value={9} label="Added today" detail="18 of 200 MB" /><p className="f-note">What isn’t kept goes away after 30 days. With these two limits, it stays inside what your Vercel plan already includes.</p></div></Card>}>
    <div className="f-list">{list}</div></Frame>;
}

const Stage = ({ html, title }) => <div className="f-stage"><iframe title={title} sandbox="allow-scripts" srcDoc={S[html]} /></div>;
const By = ({ name, who, at, box = true }) => <div className="f-by"><div className="n"><span className="ls-trunc">{name}</span></div><div className="m"><span>Made by {who}</span><span>{at}</span>{box && <span className="lock"><Icon name="lock" size={14} />Closed box</span>}</div></div>;
const FileHead = ({ kind }) => <PageHeader breadcrumb={<Crumbs of="Artifacts" icon="package" name={kind} />} actions={<><IconButton icon="link" label="Copy link" /><IconButton icon="more" label="More" /></>} />;
const Keep = ({ size = "touch" }) => <Button size={size} variant="primary" icon="star">Keep</Button>;
const Goes30 = ({ on = "Jan 23" }) => <span className="ls-muted" style={{ flex: 1 }}>Goes away {on}</span>;
function Artifact() {
  const name = "Dryers that fit a 24-inch closet";
  return <Frame active="artifacts" header={<FileHead kind="Page" />} bar={<><Goes30 /><Keep /></>}
    rail={phone ? undefined : <>
      <Card title="About" footer={<Keep size="md" />}><DescriptionList labelWidth={84} items={[{ label: "Made by", value: "Muse" }, { label: "Made", value: "2h ago" }, { label: "Kind", value: "Page, 86 KB" }, { label: "Can reach", value: "Nothing outside itself" }, { label: "Goes away", value: "Jan 23" }]} /></Card>
      <Card title="Versions" flush><ListRow selected title="Version 2" subtitle="Muse, 2h ago" trail={<End>Newest</End>} /><ListRow onClick={nothing} title="Version 1" subtitle="Muse, 3h ago" /></Card>
      <Card title="Opened by" flush><ListRow title="Claude" trail={<End>1h ago</End>} /></Card></>}>
    <div className="f-open"><By name={name} who="Muse" at="2h ago" /><Stage html="dryer.html" title={name} /></div>
  </Frame>;
}
function Versions() {
  const rows = [["Version 3", "Claude, 20 min ago", "Goes away Jan 23", true], ["Version 2", "Claude, 3h ago", "Goes away Jan 23"], ["Version 1", "Claude, 9d ago", "Kept", false]];
  return <Frame active="artifacts" header={<FileHead kind="Picture" />} bar={<><Goes30 /><Keep /></>}
    sheet={<BottomSheet contained open title="Versions" description="The link opens the newest one" onClose={nothing} items={rows.map(([label, by, end, checked]) => ({ label, description: `${by}. ${end}`, checked: !!checked, onSelect: nothing }))} footer={<Button size="touch" block icon="link">Copy link to version 3 only</Button>} />}>
    <div className="f-open"><By name="Shelf plan for the basement" who="Claude" at="20 min ago" box={false} /><div className="f-stage"><img alt="Shelf plan" src="/sample/shelf-plan.svg" /></div></div>
  </Frame>;
}
function Full() {
  const files = [["Garden, one year in 60 seconds", "48 MB", "Kept Aug 2, never opened since", true], ["Kitchen walk-through", "44 MB", "Kept Sep 14, opened Nov 3"], ["All recipes as one PDF", "39 MB", "Kept Oct 20, opened 5d ago"]];
  return <Frame active="artifacts" header={<FileHead kind="Video" />} bar={<><Goes30 on="Jan 19" /><Keep /></>}
    sheet={<BottomSheet contained open title="No room to keep this" onClose={nothing} footer={<Button size="touch" block variant="primary">Delete 1 and keep this</Button>}>
      <p>It needs 31 MB, and 12 MB are left. Pick what can go, or leave it, and this one goes away Jan 19.</p>
      <SheetGroup><div className="f-room"><ProgressBar value={99.6} label="Kept" detail="2.99 of 3 GB" /></div></SheetGroup>
      <SheetGroup>{files.map(([title, size, note, on]) => <div className="f-choose" key={title}><Checkbox checked={!!on} onChange={nothing} /><div className="t"><b className="ls-trunc">{title}</b><span>{note}</span></div><span className="s">{size}</span></div>)}</SheetGroup>
    </BottomSheet>}>
    <div className="f-open"><By name="New recipe page, walked through" who="Claude" at="4d ago" box={false} /><div className="f-stage film"><Icon name="play" size={24} /></div></div>
  </Frame>;
}
function Hostile() {
  return <Frame active="artifacts" header={<FileHead kind="Page" />} bar={<><Button size="touch" block variant="danger" icon="trash">Delete</Button><Button size="touch" block>Open Muse’s page</Button></>}>
    <div className="f-open"><div><By name="Garden report" who="Muse" at="12 min ago" /><div className="f-warn"><InlineAlert tone="warning" title="This page tried to reach example.net">It was stopped, and nothing got out. Whatever it asks for, don’t type it in: Agent Tools has no passwords.</InlineAlert></div></div><Stage html="fake-sign-in.html" title="Garden report" /></div>
  </Frame>;
}

const PAGES = { specs: Specs, "specs-empty": Specs, spec: Spec, suggestion: Suggestion, two: Two, changed: Changed, artifacts: Artifacts, "artifacts-empty": Artifacts, artifact: Artifact, versions: Versions, full: Full, hostile: Hostile };
/* The machine that takes the pictures has no fonts of its own, and Chrome sometimes fails to read the kit's. Then the page loads again. */
const draw = () => ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(PAGES[page]));
Promise.all(['450 13px "Inter Variable"', '500 13px "Inter Variable"', '600 13px "Inter Variable"', '13px "JetBrains Mono Variable"'].map((font) => document.fonts.load(font))).then(draw, () => {
  const address = new URL(location.href);
  const tries = Number(address.searchParams.get("try") ?? 0);
  if (tries >= 8) return draw();
  address.searchParams.set("try", String(tries + 1));
  location.replace(address);
});
