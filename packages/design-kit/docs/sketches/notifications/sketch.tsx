import {
  AppShell,
  BackLink,
  Badge,
  BottomTabBar,
  Button,
  Card,
  CountBadge,
  Dialog,
  EmptyState,
  Icon,
  InlineAlert,
  PageHeader,
  Sidebar,
  Spinner,
  Switch,
  TextLink,
} from "@agent-tools/design-kit";
import { useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";

interface Device {
  id: string;
  name: string;
  isOn: boolean;
  about: string;
  isFailing: boolean;
}

const currentDevice: Device = {
  id: "here",
  name: "Chrome on a Mac",
  isOn: true,
  about: "Delivered today, 9:42 AM",
  isFailing: false,
};

const devices: Device[] = [
  currentDevice,
  {
    id: "phone",
    name: "iPhone",
    isOn: true,
    about: "Last failed Dec 24",
    isFailing: true,
  },
  {
    id: "ipad",
    name: "iPad",
    isOn: true,
    about: "Delivered today, 9:42 AM",
    isFailing: false,
  },
  {
    id: "firefox",
    name: "Firefox on Windows",
    isOn: false,
    about: "Off",
    isFailing: false,
  },
  {
    id: "edge",
    name: "Edge on Windows",
    isOn: false,
    about: "Off",
    isFailing: false,
  },
];

const kinds = [
  {
    label: "Question",
    icon: "message",
    tone: "info",
    detail: "An agent needs an answer from you.",
  },
  {
    label: "Approval",
    icon: "inbox",
    tone: "accent",
    detail: "A change needs your go-ahead.",
  },
  {
    label: "Test",
    icon: "bell",
    tone: "success",
    detail: "You’re asked to try something.",
  },
  {
    label: "Access",
    icon: "lock",
    tone: "warning",
    detail: "A change needs access only you can give.",
  },
] as const;

const steps = [
  ["Tap Share", "In Safari, on this page."],
  ["Choose Add to Home Screen", "Leave Open as Web App on."],
  [
    "Open Agent Tools from there",
    "Sign in if it asks. Open Notifications under More and turn them on.",
  ],
];

const history = [
  {
    id: "connector",
    kind: 1,
    title: "Approve the Google Drive connection",
    agent: "Claude",
    when: "Today, 9:42 AM",
    chrome: "Opened at 9:43 AM",
    ipad: "Delivered",
    phone: "Failed",
    note: "Claude needs approval to connect Google Drive before it can read the shared folder.",
  },
  {
    id: "layout",
    kind: 2,
    title: "Try the Tasks layout on your phone",
    agent: "Claude",
    when: "Today, 9:18 AM",
    chrome: "Delivered",
    ipad: "Delivered",
    phone: "Failed",
    note: "Claude asked you to check the new Tasks layout on a phone.",
  },
  {
    id: "workspace",
    kind: 0,
    title: "Which workspace should get the reports?",
    agent: "Claude",
    when: "Yesterday, 4:26 PM",
    chrome: "Opened at 4:29 PM",
    ipad: "Delivered",
    phone: "Failed",
    note: "Claude needs to know where to put the next report.",
  },
  {
    id: "calendar",
    kind: 3,
    title: "Allow access to the team calendar",
    agent: "Claude",
    when: "Yesterday, 2:10 PM",
    chrome: "Delivered",
    ipad: "Delivered",
    phone: "Failed",
    note: "Claude needs access to the team calendar before it can check availability.",
  },
] as const;

type Notice = (typeof history)[number];

function Reason({ index }: { index: number }) {
  const kind = kinds[index];
  return (
    kind && (
      <Badge tone={kind.tone} icon={kind.icon}>
        {kind.label}
      </Badge>
    )
  );
}

function History({ empty }: { empty: boolean }) {
  return (
    <Card flush title={<h2>Recent notifications</h2>}>
      {empty ? (
        <EmptyState icon="bell" title="Nothing sent yet">
          New requests will appear here once a device is set up.
        </EmptyState>
      ) : (
        <div className="history">
          {["Today", "Yesterday"].map((day) => (
            <section key={day} className="history-day">
              <h3>
                <Icon name="clock" size={14} />
                {day}
              </h3>
              <ul>
                {history
                  .filter(({ when }) => when.startsWith(day))
                  .map((notice) => (
                    <li key={notice.id}>
                      <a
                        href={`/history/${notice.id}`}
                        className="history-link"
                      >
                        <time>{notice.when.split(", ")[1]}</time>
                        <div className="history-copy">
                          <div className="history-title">
                            <Reason index={notice.kind} />
                            <strong>{notice.title}</strong>
                          </div>
                          <span>{notice.agent} · Chrome, iPad, iPhone</span>
                        </div>
                        <div className="history-status">
                          <span>
                            {notice.chrome.startsWith("Opened")
                              ? "Opened"
                              : "2 delivered"}
                          </span>
                          <span className="warning">1 failed</span>
                        </div>
                        <Icon name="chevron-right" size={15} />
                      </a>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

function HistoryDetail({ notice }: { notice: Notice }) {
  return (
    <main className="layout detail">
      <BackLink href="/">Notifications</BackLink>
      <header className={`receipt reason-${notice.kind}`}>
        <div className="history-meta">
          <Reason index={notice.kind} />
          <span>
            {notice.agent} · {notice.when}
          </span>
        </div>
        <h2>{notice.title}</h2>
        <p>{notice.note}</p>
      </header>
      <Card flush title={<h2>Delivery by device</h2>}>
        <ul className="outcomes receipt-outcomes">
          <li>
            <strong>Chrome on a Mac</strong>
            <span>{notice.chrome}</span>
          </li>
          <li>
            <strong>iPad</strong>
            <span>{notice.ipad}</span>
          </li>
          <li>
            <strong>iPhone</strong>
            <span className="warning">Failed · Subscription expired</span>
            <Button size="sm" href="/delivery-help">
              Repair delivery
            </Button>
          </li>
        </ul>
      </Card>
    </main>
  );
}

function SoundRule() {
  return (
    <ol className="sound-rule">
      <li>
        <Icon name="bell" size={14} />
        <strong>First one sounds</strong>
        <span>For reasons with sound on</span>
      </li>
      <li>
        <Icon name="clock" size={14} />
        <strong>More arrive silently</strong>
        <span>While the request waits</span>
      </li>
      <li>
        <Icon name="check" size={14} />
        <strong>Sound returns</strong>
        <span>Open the request or Approvals, or wait 4 hours</span>
      </li>
    </ol>
  );
}

function SoundSettings() {
  const [muted, setMuted] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem("notification-sketch-muted") ?? "[]"),
  );
  return (
    <div className="sound-settings">
      <ul className="outcomes">
        {kinds.map((kind, index) => (
          <li key={kind.label}>
            <Reason index={index} />
            <span>{kind.detail}</span>
            <Switch
              aria-label={`Sound for ${kind.label}`}
              checked={!muted.includes(kind.label)}
              onChange={(on) => {
                const next = on
                  ? muted.filter((label) => label !== kind.label)
                  : [...muted, kind.label];
                setMuted(next);
                localStorage.setItem(
                  "notification-sketch-muted",
                  JSON.stringify(next),
                );
              }}
            />
          </li>
        ))}
      </ul>
      <SoundRule />
      <p className="settings-note">
        Agent messages and approvals use separate timers. The device test plays
        a sound on every device that’s on.
      </p>
    </div>
  );
}

function DeliveryNotes({ openSettings }: { openSettings: () => void }) {
  return (
    <Card
      flush
      title={<h2>When you get one</h2>}
      actions={
        <Button size="sm" icon="bell" onClick={openSettings}>
          Sound settings
        </Button>
      }
    >
      <ul className="reasons">
        {kinds.map(({ label, detail }, index) => (
          <li key={label}>
            <Reason index={index} />
            <p>{detail}</p>
          </li>
        ))}
      </ul>
      <SoundRule />
      <dl className="delivery">
        <div>
          <dt>Lock screen</dt>
          <dd>See who’s asking and why. Tap for details.</dd>
        </div>
        <div>
          <dt>In Agent Tools</dt>
          <dd>Finished work and acknowledgments stay in the app.</dd>
        </div>
      </dl>
    </Card>
  );
}

function DeviceLine({
  device,
  change,
  blocked,
  unsupported,
}: {
  device: Device;
  change: (on: boolean) => void;
  blocked: boolean;
  unsupported: boolean;
}) {
  const isHere = device.id === "here";
  const isPhone = /^iP|Android/.test(device.name);
  return (
    <li className="device">
      <span className="device-icon">
        <Icon name={isPhone ? "phone" : "laptop"} size={16} />
      </span>
      <div className="device-name">
        <span>{device.name}</span>
        {isHere && <Badge tone="info">This device</Badge>}
        {device.isFailing && (
          <Button href="/delivery-help" size="sm" variant="raised">
            Repair
          </Button>
        )}
        {isHere && (
          <small className="permission">
            {blocked
              ? "Permission blocked"
              : device.isOn
                ? "Permission granted"
                : "Permission not requested"}
          </small>
        )}
      </div>
      <div className="device-state">
        {device.isFailing && (
          <strong className="warning">Subscription expired</strong>
        )}
        <span>
          {blocked
            ? "Blocked by browser"
            : unsupported
              ? "Unavailable in this browser"
              : device.about}
        </span>
      </div>
      {!blocked && !unsupported && (
        <div className="device-control">
          <Switch
            aria-label={`Notifications on ${device.name}`}
            checked={device.isOn}
            onChange={change}
          />
        </div>
      )}
    </li>
  );
}

function HomeScreen() {
  return (
    <Card title={<h2>Get them on this iPhone</h2>}>
      <p className="muted">
        Open Agent Tools from your Home Screen to turn on notifications.
      </p>
      <ol className="steps">
        {steps.map(([title, detail]) => (
          <li key={title}>
            <strong>{title}</strong>
            <p>{detail}</p>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function DeliveryHelp() {
  const onPhone = new URLSearchParams(location.search).has("iphone");
  const [repaired, setRepaired] = useState(false);
  return (
    <main className="layout detail">
      <BackLink href="/">Notifications</BackLink>
      <Card title={<h2>Repair iPhone delivery</h2>}>
        <ul className="outcomes">
          <li>
            <strong>Last delivered</strong>
            <span>Dec 24, 10:08 AM</span>
          </li>
          <li>
            <strong>Subscription</strong>
            <span className={repaired ? "good" : "warning"}>
              {repaired ? "Registered again" : "Expired Dec 24, 10:24 AM"}
            </span>
          </li>
          <li>
            <strong>Permission</strong>
            <span>{onPhone ? "Granted" : "Check on the iPhone"}</span>
          </li>
        </ul>
        <div className="repair-action">
          {onPhone ? (
            <Button
              variant="primary"
              disabled={repaired}
              onClick={() => {
                sessionStorage.setItem("notification-sketch-repaired", "yes");
                setRepaired(true);
              }}
            >
              Register this iPhone again
            </Button>
          ) : (
            <Button href="/delivery-help?iphone" variant="primary">
              Continue on iPhone
            </Button>
          )}
          <p role="status">
            {repaired
              ? "iPhone is ready. Return to Notifications and send a test."
              : onPhone
                ? "Agent Tools will renew the push subscription on this device."
                : "Open Agent Tools from the iPhone Home Screen to register it again."}
          </p>
        </div>
      </Card>
    </main>
  );
}

function HealthOverview({ rows }: { rows: readonly Device[] }) {
  const off = rows.filter(({ isOn }) => !isOn).length;
  const failed = rows.filter(({ isOn, isFailing }) => isOn && isFailing).length;
  const ready = rows.length - off - failed;
  const readyShare = ready / rows.length;
  const failedShare = failed / rows.length;
  return (
    <section className="health-overview" aria-labelledby="health-heading">
      <div className="health-heading">
        <span className="health-ring" aria-hidden="true">
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <circle cx="20" cy="20" r="18" />
            <circle
              className="ring-ready"
              cx="20"
              cy="20"
              r="18"
              pathLength="1"
              strokeDasharray={`${readyShare} 1`}
            />
            <circle
              className="ring-failed"
              cx="20"
              cy="20"
              r="18"
              pathLength="1"
              strokeDasharray={`${failedShare} 1`}
              strokeDashoffset={-readyShare}
            />
          </svg>
          <Icon name="bell" size={18} />
        </span>
        <h2 id="health-heading">Delivery health</h2>
      </div>
      <dl className="health-counts">
        <div>
          <dt>Ready</dt>
          <dd className="good">{ready}</dd>
        </div>
        <div>
          <dt>
            {failed ? (
              <TextLink href="/delivery-help" tone="quiet" inline>
                Needs repair
              </TextLink>
            ) : (
              "Needs repair"
            )}
          </dt>
          <dd className={failed ? "warning" : ""}>{failed}</dd>
        </div>
        <div>
          <dt>Off</dt>
          <dd>{off}</dd>
        </div>
      </dl>
    </section>
  );
}

export function Notifications() {
  const scene = location.pathname.slice(1);
  const loading = scene === "loading";
  const blocked = scene === "blocked";
  const unsupported = scene === "unsupported";
  const home = scene === "home-screen";
  const help = scene === "delivery-help";
  const settings = scene === "sound";
  const notice = history.find((item) => scene === `history/${item.id}`);
  const [soundOpen, setSoundOpen] = useState(false);
  const repaired =
    sessionStorage.getItem("notification-sketch-repaired") === "yes";
  const [rows, setRows] = useState(
    scene === "empty" || blocked || unsupported
      ? [{ ...currentDevice, isOn: false, about: "Off" }]
      : home
        ? devices.slice(1)
        : devices.map((device) =>
            repaired && device.id === "phone"
              ? {
                  ...device,
                  about: "Registered again · Test needed",
                  isFailing: false,
                }
              : device,
          ),
  );
  const [result, setResult] = useState<Device[]>([]);
  const enabled = rows.filter(({ isOn }) => isOn).length;
  const total = scene === "empty" && enabled === 0 ? 0 : rows.length;

  function toggle(id: string, isOn: boolean) {
    setRows(
      rows.map((row) =>
        row.id === id
          ? { ...row, isOn, about: isOn ? "On" : "Off", isFailing: false }
          : row,
      ),
    );
    setResult([]);
  }

  function openSettings() {
    if (matchMedia("(max-width: 768px)").matches) location.href = "/sound";
    else setSoundOpen(true);
  }

  return (
    <div className="shell">
      <AppShell
        sidebar={
          <Sidebar
            account={
              <button className="ls-reset ls-ws" type="button">
                <img src="/mark.svg" width="20" height="20" alt="" />
                Agent Tools
                <Icon name="chevron-down" size={12} color="text-muted" />
              </button>
            }
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: [
                ...modules,
                ...(title
                  ? []
                  : [{ path: "/usage", label: "Usage", icon: "clock" }]),
              ].map(({ path, label, icon }) => ({
                id: path,
                label,
                icon,
                trail: path === "/approvals" && (
                  <CountBadge count={2} label="waiting" />
                ),
              })),
            }))}
          />
        }
        header={
          <PageHeader
            title={
              help
                ? "iPhone delivery"
                : settings
                  ? "Sound settings"
                  : notice
                    ? "Notification details"
                    : "Notifications"
            }
          />
        }
      >
        {help ? (
          <DeliveryHelp />
        ) : notice ? (
          <HistoryDetail notice={notice} />
        ) : settings ? (
          <main className="layout detail">
            <BackLink href="/">Notifications</BackLink>
            <Card title={<h2>Sound by reason</h2>}>
              <SoundSettings />
            </Card>
          </main>
        ) : (
          <main className="layout overview">
            {!loading && total > 0 && !blocked && !unsupported && (
              <HealthOverview rows={rows} />
            )}
            <section className="history-column" aria-label="History">
              <History empty={scene === "empty" || scene === "nothing-sent"} />
            </section>
            <section className="destinations" aria-label="Delivery settings">
              {home && <HomeScreen />}
              <Card flush title={<h2>Where they go</h2>}>
                {loading && (
                  <div className="loading" role="status">
                    <Spinner size={16} label="Looking at this browser" />{" "}
                    Looking at this browser…
                  </div>
                )}
                {total === 0 ? (
                  <EmptyState
                    icon="laptop"
                    title="No devices yet"
                    actions={
                      <Button
                        variant="primary"
                        onClick={() => toggle("here", true)}
                      >
                        Add this device
                      </Button>
                    }
                  >
                    Allow notifications in this browser to send a test.
                  </EmptyState>
                ) : (
                  <ul className="devices">
                    {rows
                      .filter(({ id }) => !loading || id !== "here")
                      .map((device) => (
                        <DeviceLine
                          key={device.id}
                          device={device}
                          change={(on) => toggle(device.id, on)}
                          blocked={blocked}
                          unsupported={unsupported}
                        />
                      ))}
                  </ul>
                )}
                {blocked && (
                  <div className="device-note">
                    <InlineAlert
                      tone="warning"
                      title="Allow notifications for this site"
                    >
                      Open your browser’s settings for Agent Tools, allow
                      notifications, then come back here.
                    </InlineAlert>
                  </div>
                )}
                {enabled > 0 && (
                  <div className="test">
                    <Button
                      variant="primary"
                      size="md"
                      icon="bell"
                      onClick={() => setResult(rows.filter(({ isOn }) => isOn))}
                    >
                      Send a test
                    </Button>
                    <p className="test-result" role="status">
                      {result.length
                        ? `Test sent to ${result.length} ${result.length === 1 ? "device" : "devices"}.`
                        : "Plays a sound on every device that’s on."}
                    </p>
                  </div>
                )}
                {result.length > 0 && (
                  <ul
                    className="outcomes test-outcomes"
                    aria-label="Test results"
                  >
                    {result.map((device, index) => (
                      <li key={device.id}>
                        <strong>
                          {device.id === "here" ? "Chrome" : device.name}
                        </strong>
                        <span className={device.isFailing ? "warning" : "good"}>
                          {device.isFailing
                            ? "Failed · No subscription since Dec 24"
                            : `Delivered in ${index === 0 ? "1s" : "2s"}`}
                        </span>
                        {device.isFailing && (
                          <Button size="sm" href="/delivery-help">
                            Repair
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
            <section className="delivery-column" aria-label="Reasons and sound">
              <DeliveryNotes openSettings={openSettings} />
            </section>
          </main>
        )}
      </AppShell>
      {soundOpen && (
        <Dialog
          open
          title="Sound by reason"
          onClose={() => setSoundOpen(false)}
          footer={<Button onClick={() => setSoundOpen(false)}>Done</Button>}
        >
          <SoundSettings />
        </Dialog>
      )}
      <div className="phone-tabs">
        <BottomTabBar
          active="more"
          items={[
            ...TABS.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? 2 : 0,
            })),
            { id: "more", icon: "menu", label: "More" },
          ]}
        />
      </div>
    </div>
  );
}
