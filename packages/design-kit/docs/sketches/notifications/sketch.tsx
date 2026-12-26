import {
  AppShell,
  BackLink,
  Badge,
  BottomTabBar,
  Button,
  Card,
  CountBadge,
  Icon,
  InlineAlert,
  PageHeader,
  Sidebar,
  Spinner,
  Switch,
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
  about: "Last one 12 min ago",
  isFailing: false,
};

const devices: Device[] = [
  currentDevice,
  {
    id: "phone",
    name: "iPhone",
    isOn: true,
    about: "None since Dec 24",
    isFailing: true,
  },
  {
    id: "ipad",
    name: "iPad",
    isOn: true,
    about: "Last one yesterday",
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

function DeliveryNotes() {
  return (
    <Card flush title={<h2>When you get one</h2>}>
      <ul className="reasons">
        {kinds.map(({ label, icon, tone, detail }) => (
          <li key={label}>
            <Badge tone={tone} icon={icon}>
              {label}
            </Badge>
            <p>{detail}</p>
          </li>
        ))}
      </ul>
      <dl className="delivery">
        <div>
          <dt>Sound</dt>
          <dd>
            The first sounds. More arrive silently until you open the request or
            Approvals, or four hours pass. Agent messages have a separate timer
            from approvals.
          </dd>
        </div>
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
      </div>
      <div
        className={device.isFailing ? "device-state warning" : "device-state"}
      >
        {blocked
          ? "Blocked by browser"
          : unsupported
            ? "Unavailable in this browser"
            : device.about}
        {device.isFailing && (
          <Button href="/delivery-help" size="sm" variant="raised">
            How to fix
          </Button>
        )}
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
  return (
    <main className="layout">
      <BackLink href="/">Notifications</BackLink>
      <Card title={<h2>Get notifications on this iPhone again</h2>}>
        <p className="muted">No deliveries since Dec 24.</p>
        <ol className="steps">
          <li>On the iPhone, open Agent Tools from the Home Screen.</li>
          <li>From More, open Notifications.</li>
          <li>Turn notifications off and on for this iPhone.</li>
          <li>Press Send a test. Listen for it on the iPhone.</li>
        </ol>
      </Card>
    </main>
  );
}

export function Notifications() {
  const scene = location.pathname.slice(1);
  const loading = scene === "loading";
  const blocked = scene === "blocked";
  const unsupported = scene === "unsupported";
  const home = scene === "home-screen";
  const help = scene === "delivery-help";
  const [rows, setRows] = useState(
    scene === "empty" || blocked || unsupported
      ? [{ ...currentDevice, isOn: false, about: "Off" }]
      : home
        ? devices.slice(1)
        : devices,
  );
  const [result, setResult] = useState("");
  const enabled = rows.filter(({ isOn }) => isOn).length;
  const total = scene === "empty" && enabled === 0 ? 0 : rows.length;
  const failed = rows.filter(({ isOn, isFailing }) => isOn && isFailing).length;

  function toggle(id: string, isOn: boolean) {
    setRows(
      rows.map((row) =>
        row.id === id
          ? { ...row, isOn, about: isOn ? "On" : "Off", isFailing: false }
          : row,
      ),
    );
    setResult("");
  }

  function test() {
    const sent = enabled - failed;
    const destinations = (count: number) =>
      `${count} ${count === 1 ? "device" : "devices"}`;
    const success = sent ? `Sent to ${destinations(sent)}.` : "";
    const failure = failed ? `${destinations(failed)} missed it.` : "";
    setResult([success, failure].filter(Boolean).join(" "));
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
              items: modules.map(({ path, label, icon }) => ({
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
          <PageHeader title={help ? "iPhone delivery" : "Notifications"} />
        }
      >
        {help ? (
          <DeliveryHelp />
        ) : (
          <main className="layout">
            <section className="destinations" aria-label="Delivery settings">
              {home && <HomeScreen />}
              <Card
                flush
                title={<h2>Where they go</h2>}
                actions={
                  !loading &&
                  total > 0 && (
                    <span className="summary">
                      <svg
                        className="ring"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <circle cx="8" cy="8" r="6" />
                        <circle
                          cx="8"
                          cy="8"
                          r="6"
                          pathLength="1"
                          strokeDasharray={`${enabled / total} 1`}
                        />
                      </svg>
                      {enabled} of {total} on
                    </span>
                  )
                }
              >
                {loading && (
                  <div className="loading" role="status">
                    <Spinner size={16} label="Looking at this browser" />{" "}
                    Looking at this browser…
                  </div>
                )}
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
                {total === 0 && (
                  <p className="device-note">
                    Turn on notifications for this device to send a test.
                  </p>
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
                      onClick={test}
                    >
                      Send a test
                    </Button>
                    <p className="test-result" role="status">
                      {result || "Plays a sound on every device that’s on."}
                    </p>
                  </div>
                )}
              </Card>
            </section>
            <aside aria-label="About notifications">
              <DeliveryNotes />
            </aside>
          </main>
        )}
      </AppShell>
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
