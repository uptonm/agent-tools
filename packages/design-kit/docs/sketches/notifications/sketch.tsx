import {
  AppShell,
  BackLink,
  Badge,
  BottomTabBar,
  Button,
  CountBadge,
  Dialog,
  Icon,
  PageHeader,
  SearchField,
  Select,
  Sidebar,
  Switch,
} from "@agent-tools/design-kit";
import { useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import { type Event, events, type Reason, reasons } from "./events";

const reasonNames = Object.keys(reasons) as Reason[];
const devices = [
  {
    name: "Chrome",
    full: "Chrome on a Mac",
    isOn: true,
    since: "Today, 00:29",
    icon: "laptop",
  },
  {
    name: "iPad",
    full: "iPad",
    isOn: true,
    since: "Today, 00:29",
    icon: "phone",
  },
  {
    name: "iPhone",
    full: "iPhone",
    isOn: true,
    since: "Last failed Dec 26, 00:29",
    icon: "phone",
  },
  {
    name: "Firefox",
    full: "Firefox on Windows",
    isOn: false,
    since: "Off",
    icon: "laptop",
  },
] as const;
type Device = (typeof devices)[number];

const outcomes = ["All outcomes", "Delivered", "Failed", "Opened"];
const chips = ["All", ...reasonNames] as const;

function ReasonChip({ reason }: { reason: Reason }) {
  return <Badge tone={reasons[reason].tone}>{reason}</Badge>;
}

function PopupSettings({
  test,
  repair,
  empty = false,
}: {
  test: boolean;
  repair: boolean;
  empty?: boolean;
}) {
  const [on, setOn] = useState(devices.map((device) => !empty && device.isOn));
  const [repaired, setRepaired] = useState(
    sessionStorage.getItem("log-sketch-repaired") === "yes",
  );
  const [tested, setTested] = useState(test);
  const [muted, setMuted] = useState<Reason[]>(() =>
    JSON.parse(localStorage.getItem("log-sketch-sound") ?? "[]"),
  );

  function toggleSound(reason: Reason, sound: boolean) {
    const next = sound
      ? muted.filter((value) => value !== reason)
      : [...muted, reason];
    setMuted(next);
    localStorage.setItem("log-sketch-sound", JSON.stringify(next));
  }

  return (
    <div className="settings">
      {repair && (
        <section className="repair-note">
          <h2>Register iPhone again</h2>
          <p>
            {repaired
              ? "Subscription renewed. Send a test to confirm delivery."
              : "The subscription expired. From the iPhone Home Screen app, register this device again."}
          </p>
          <Button
            size="sm"
            disabled={repaired}
            onClick={() => {
              setRepaired(true);
              setTested(false);
              sessionStorage.setItem("log-sketch-repaired", "yes");
            }}
          >
            Register again
          </Button>
        </section>
      )}
      <section>
        <h2>Devices</h2>
        <ul className="settings-list">
          {devices.map((device, index) => (
            <li key={device.name}>
              <Icon name={device.icon} size={14} />
              <div>
                <strong>{device.full}</strong>
                {index === 0 && <Badge tone="info">This device</Badge>}
                <p
                  className={
                    index === 2 && !repaired && on[index] ? "failed" : ""
                  }
                >
                  {!on[index]
                    ? "Off"
                    : index === 2
                      ? repaired
                        ? "Registered again"
                        : device.since
                      : index === 0
                        ? `Permission granted · ${device.since}`
                        : device.since}
                </p>
              </div>
              <Switch
                aria-label={`Notifications on ${device.full}`}
                checked={on[index]}
                onChange={(value) => {
                  setOn(
                    on.map((current, at) => (at === index ? value : current)),
                  );
                  setTested(false);
                }}
              />
            </li>
          ))}
        </ul>
        <div className="test-line">
          <Button
            size="sm"
            disabled={!on.some(Boolean)}
            onClick={() => setTested(true)}
          >
            Send a test
          </Button>
          <p role="status">
            {tested
              ? `Test attempted on ${on.filter(Boolean).length} devices.`
              : "Sounds on devices that are on."}
          </p>
        </div>
        {tested && (
          <ul className="test-results">
            {devices
              .filter((_, index) => on[index])
              .map((device) => (
                <li key={device.name}>
                  <strong>{device.name}</strong>
                  {device.name === "iPhone" && !repaired ? (
                    <span className="failed">
                      Failed · Subscription expired
                    </span>
                  ) : (
                    <span>
                      Delivered · {device.name === "Chrome" ? "1.0 s" : "1.4 s"}
                    </span>
                  )}
                </li>
              ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Sound by reason</h2>
        <ul className="settings-list">
          {reasonNames.map((reason) => (
            <li key={reason}>
              <ReasonChip reason={reason} />
              <span />
              <Switch
                aria-label={`Sound for ${reason}`}
                checked={!muted.includes(reason)}
                onChange={(sound) => toggleSound(reason, sound)}
              />
            </li>
          ))}
        </ul>
        <p className="policy">
          First one sounds, then silent until opened or 4 hours pass. Agent
          messages have a separate timer from approvals.
        </p>
        <p className="policy">
          Lock screen shows who’s asking and why. Finished work and
          acknowledgments stay in Agent Tools.
        </p>
      </section>
    </div>
  );
}

function targetsIPhone(event: Event) {
  return (
    event.status === "Failed" ||
    event.date === "Dec 24" ||
    (event.date === "Dec 25" && event.minute < "23:54")
  );
}

function DeviceMarks({ event }: { event: Event }) {
  const failed = event.status === "Failed";
  const targeted = targetsIPhone(event);
  return (
    <div className="marks">
      <span
        title={`Chrome: ${event.status === "Opened" || event.status === "Answered" ? "opened" : "delivered"}`}
      >
        Chrome <Icon name="check" size={11} />
      </span>
      <span title="iPad: delivered">
        iPad <Icon name="check" size={11} />
      </span>
      <span
        className={failed ? "failed" : ""}
        title={`iPhone: ${failed ? "subscription expired" : targeted ? "delivered" : "skipped"}`}
      >
        iPhone{" "}
        {targeted ? <Icon name={failed ? "x" : "check"} size={11} /> : "–"}
      </span>
    </div>
  );
}

function EventRow({ event }: { event: Event }) {
  const failed = event.status === "Failed";
  return (
    <li>
      <a
        className={`log-row${failed ? " has-failure" : ""}`}
        href={`/history/${event.id}`}
        title={event.title}
        aria-current={
          sessionStorage.getItem("log-sketch-entry") === event.id
            ? "true"
            : undefined
        }
        onClick={() => sessionStorage.setItem("log-sketch-entry", event.id)}
      >
        <time>{event.minute}</time>
        <ReasonChip reason={event.reason} />
        <strong className="event-title">{event.title}</strong>
        <span className="agent">{event.agent}</span>
        <DeviceMarks event={event} />
        <span className="sound">{event.sounded ? "Sounded" : "Silent"}</span>
        <span className={`outcome${failed ? " failed" : ""}`}>
          <span className="outcome-text">{event.status}</span>
          <span className="outcome-icon" role="img" aria-label={event.status}>
            <Icon
              name={
                failed
                  ? "x"
                  : event.status === "Delivered"
                    ? "check"
                    : "external"
              }
              size={13}
            />
          </span>
        </span>
      </a>
    </li>
  );
}

function EventLog({
  empty,
  openSettings,
}: {
  empty: boolean;
  openSettings: (view: "devices" | "test" | "repair") => void;
}) {
  const [reason, setReason] = useState<(typeof chips)[number]>("All");
  const [outcome, setOutcome] = useState(outcomes[0] ?? "");
  const [search, setSearch] = useState("");
  const source = empty ? [] : events;
  const filtered = source.filter(
    (event) =>
      (reason === "All" || event.reason === reason) &&
      (outcome === "All outcomes" ||
        event.status === outcome ||
        (outcome === "Opened" && event.status === "Answered")) &&
      `${event.title} ${event.agent} ${event.reason}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const repaired = sessionStorage.getItem("log-sketch-repaired") === "yes";

  return (
    <main className="log">
      <div className="toolbar">
        <fieldset className="reason-filters" aria-label="Filter by reason">
          {chips.map((chip) => (
            <button
              type="button"
              key={chip}
              aria-pressed={reason === chip}
              onClick={() => setReason(chip)}
            >
              {chip}{" "}
              <span>
                {chip === "All"
                  ? source.length
                  : source.filter((event) => event.reason === chip).length}
              </span>
            </button>
          ))}
        </fieldset>
        <div className="query">
          <Select
            options={outcomes}
            value={outcome}
            onChange={setOutcome}
            aria-label="Outcome"
          />
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search log"
          />
        </div>
      </div>
      <div className="device-strip">
        {empty ? (
          <span>No devices set up</span>
        ) : (
          <>
            <span className="ready">
              <Icon name="check" size={14} /> {repaired ? "3" : "2"} devices
              ready
            </span>
            {!repaired && (
              <span className="strip-warning">
                <Icon name="phone" size={14} />{" "}
                <span>iPhone · subscription expired</span>{" "}
                <Button
                  variant="raised"
                  size="sm"
                  onClick={() => openSettings("repair")}
                >
                  Repair
                </Button>
              </span>
            )}
          </>
        )}
        <div className="strip-actions">
          <Button
            variant="ghost"
            size="sm"
            icon="settings"
            onClick={() => openSettings("devices")}
          >
            Devices &amp; sound
          </Button>
          {!empty && (
            <Button
              variant="raised"
              size="sm"
              onClick={() => openSettings("test")}
            >
              Send a test
            </Button>
          )}
        </div>
      </div>
      <section className="stream" aria-label="Notification events">
        <div className="log-columns" aria-hidden="true">
          <span>Time</span>
          <span>Reason</span>
          <span>Notification</span>
          <span>From</span>
          <span>Device delivery</span>
          <span>Sound</span>
          <span>Outcome</span>
        </div>
        {filtered.length ? (
          [...new Set(filtered.map((event) => event.date))].map((date) => (
            <section className="log-day" key={date}>
              <h2>
                {date}{" "}
                <span>
                  {date === "Dec 26"
                    ? "Today"
                    : date === "Dec 25"
                      ? "Yesterday"
                      : "Thursday"}
                </span>
              </h2>
              <ul>
                {filtered
                  .filter((event) => event.date === date)
                  .map((event) => (
                    <EventRow key={event.id} event={event} />
                  ))}
              </ul>
            </section>
          ))
        ) : (
          <div className="empty-log">
            <Icon name="bell" size={20} />
            <h2>{empty ? "Nothing sent yet" : "No matching notifications"}</h2>
            <p>
              {empty
                ? "Add this device to receive questions, approvals, tests and access requests."
                : "Change the filters or search for a different notification."}
            </p>
            {empty && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => openSettings("devices")}
              >
                Add this device
              </Button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

function fromEvent(event: Event, seconds: string) {
  return `${event.minute}:${seconds}`;
}

function DeliveryTrace({ event }: { event: Event }) {
  const opened = event.status === "Opened" || event.status === "Answered";
  return (
    <section className="trace">
      <h2>Delivery trace</h2>
      <div className="trace-grid trace-head" aria-hidden="true">
        <span>Time</span>
        <span>Device</span>
        <span>Event</span>
        <span>Latency</span>
      </div>
      {devices.slice(0, 3).map((device: Device, index) => {
        const failed = device.name === "iPhone" && event.status === "Failed";
        if (device.name === "iPhone" && !targetsIPhone(event)) {
          return (
            <div key={device.name} className="trace-grid trace-group">
              <time>{fromEvent(event, "00")}</time>
              <strong>iPhone</strong>
              <span>Skipped · No subscription</span>
              <span>—</span>
            </div>
          );
        }
        return (
          <div key={device.name} className="trace-group">
            <div className="trace-grid">
              <time>{fromEvent(event, "00")}</time>
              <strong>{device.name}</strong>
              <span>Sent</span>
              <span>—</span>
            </div>
            <div className="trace-grid">
              <time>{fromEvent(event, "01")}</time>
              <span />
              <span className={failed ? "failed" : ""}>
                {failed ? "Failed · Subscription expired" : "Delivered"}
              </span>
              <span>{failed ? "0.8 s" : index === 0 ? "1.0 s" : "1.4 s"}</span>
            </div>
            {opened && index === 0 && (
              <div className="trace-grid">
                <time>{fromEvent(event, "46")}</time>
                <span />
                <span>{event.status}</span>
                <span>46 s</span>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function EventDetail({
  event,
  source,
  repair,
}: {
  event: Event;
  source: boolean;
  repair: () => void;
}) {
  return (
    <main className="detail">
      <BackLink href={source ? `/history/${event.id}` : "/"}>
        {source ? "Notification detail" : "Notifications"}
      </BackLink>
      <div className="entry-heading">
        <div>
          <ReasonChip reason={event.reason} />
          <time>
            Dec {event.date.slice(-2)} · {event.minute}
          </time>
        </div>
        <h2>{event.title}</h2>
        <p>From {event.agent}</p>
      </div>
      {source ? (
        <section className="message">
          <h2>{event.reason} request</h2>
          <p>{event.title}</p>
          <p>Requested by {event.agent}.</p>
        </section>
      ) : (
        <>
          <section className="message">
            <h2>Message sent</h2>
            <p>
              <strong>
                {event.agent} · {event.title}
              </strong>
            </p>
            <p>{reasons[event.reason].body}</p>
          </section>
          <DeliveryTrace event={event} />
          <div className="entry-footer">
            <div>
              <Icon name="bell" size={15} />
              <strong>{event.sounded ? "Sounded" : "Silent"}</strong>
              <span>
                {event.sounded
                  ? "First notification since the sound timer reset."
                  : "A previous notification is still in its four-hour window."}
              </span>
            </div>
            <div>
              <Button href={`/request/${event.id}`} size="sm">
                Open {event.reason.toLowerCase()} request
              </Button>
              {event.status === "Failed" && (
                <Button size="sm" variant="raised" onClick={repair}>
                  Repair iPhone delivery
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}

export function Notifications() {
  const [, route, id] = location.pathname.split("/");
  const event = events.find((item) => item.id === id);
  const [settings, setSettings] = useState<"devices" | "test" | "repair">();
  function openSettings(view: "devices" | "test" | "repair") {
    if (matchMedia("(max-width: 768px)").matches)
      location.href = `/settings?${view === "devices" && route === "empty" ? "empty" : view}`;
    else setSettings(view);
  }
  function closeSettings() {
    setSettings(undefined);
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
                  : [{ path: "/usage", icon: "clock", label: "Usage" }]),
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
              route === "settings"
                ? "Devices & sound"
                : event
                  ? "Notification entry"
                  : "Notifications"
            }
          />
        }
      >
        {route === "settings" ? (
          <main className="detail">
            <BackLink href="/">Notifications</BackLink>
            <PopupSettings
              test={location.search === "?test"}
              repair={location.search === "?repair"}
              empty={location.search === "?empty"}
            />
          </main>
        ) : event ? (
          <EventDetail
            event={event}
            source={route === "request"}
            repair={() => openSettings("repair")}
          />
        ) : (
          <EventLog empty={route === "empty"} openSettings={openSettings} />
        )}
      </AppShell>
      {settings && (
        <Dialog
          open
          title="Devices & sound"
          onClose={closeSettings}
          footer={<Button onClick={closeSettings}>Done</Button>}
        >
          <PopupSettings
            test={settings === "test"}
            repair={settings === "repair"}
            empty={route === "empty"}
          />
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
