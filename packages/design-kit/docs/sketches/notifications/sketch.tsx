import { useState } from "react";
import type * as DesignKit from "../../../attributes";
import * as builtKit from "../../../built/kit";
import {
  type Event,
  events,
  type Reason,
  reasons,
  type Sender,
  senders,
} from "./events";

const {
  AppShell,
  BackLink,
  Badge,
  BottomTabBar,
  Button,
  CountBadge,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  PageHeader,
  SearchField,
  Select,
  Sidebar,
  SkeletonRows,
  Switch,
} = builtKit as typeof DesignKit;

const reasonNames = Object.keys(reasons) as Reason[];
const devices = [
  {
    name: "Chrome",
    full: "Chrome on a Mac",
    isOn: true,
    since: "Today, 00:32",
    icon: "laptop",
  },
  {
    name: "iPad",
    full: "iPad",
    isOn: true,
    since: "Today, 00:32",
    icon: "phone",
  },
  {
    name: "iPhone",
    full: "iPhone",
    isOn: true,
    since: "Last failed Dec 26, 00:32",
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

const outcomes = [
  "All outcomes",
  "Delivered",
  "Partial",
  "Failed",
  "Opened",
  "Answered",
  "Any failure",
];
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
  const [repairOpen, setRepairOpen] = useState(repair);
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
      {repairOpen && (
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
          {(empty ? devices.slice(0, 1) : devices).map((device, index) => (
            <li key={device.name}>
              <Icon name={device.icon} size={14} />
              <div>
                <strong>{device.full}</strong>
                {index === 0 && <Badge tone="info">This device</Badge>}
                {index === 2 && !repaired && on[index] && !repairOpen && (
                  <Button size="sm" onClick={() => setRepairOpen(true)}>
                    Repair
                  </Button>
                )}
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
          Each device has its own sound timer. After the first sound, later
          notifications stay silent until you open Approvals or 4 hours pass.
          Agent messages have a separate timer from approvals. Tests skip the
          timer and use your sound settings.
        </p>
        <p className="policy">
          Lock screen shows who’s asking and why. Finished work and
          acknowledgments stay in Agent Tools.
        </p>
      </section>
    </div>
  );
}

function SenderMark({ sender, task }: { sender: Sender; task: string }) {
  const { mark, provider } = senders[sender];
  return (
    <span className="sender">
      <img src={`/providers/${mark}`} alt={provider} width="13" height="13" />
      <span>{sender === "Worker" ? `Worker · ${task}` : sender}</span>
    </span>
  );
}

function deliveryCount(event: Event) {
  return event.status === "Failed" ? 0 : event.status === "Partial" ? 2 : 3;
}

function deviceFailed(event: Event, name: Device["name"]) {
  return (
    event.status === "Failed" ||
    (event.status === "Partial" && name === "iPhone")
  );
}

function DeviceMarks({ event }: { event: Event }) {
  return (
    <div className="marks">
      <span className="tabular">{deliveryCount(event)}/3</span>
      {event.status === "Partial" && (
        <span className="failed">iPhone expired</span>
      )}
      {event.status === "Failed" && (
        <span className="failed">Push unavailable</span>
      )}
    </div>
  );
}

const requestContext: Record<string, string> = {
  "UPT-347": "CLI release",
  "UPT-344": "CLI release",
  "UPT-265": "Device sign-in",
  "UPT-343": "Device sign-in",
  "UPT-341": "Security plan",
  "UPT-361": "Cloudflare",
  "UPT-358": "Notifications",
  "UPT-305": "Google Drive",
  "UPT-369": "Activity export",
  "UPT-340": "GitHub",
  "UPT-356": "Google Calendar",
  "UPT-352": "Deploy access",
  "UPT-350": "Home Connection",
  "UPT-357": "Approvals",
  "UPT-308": "Spotify",
};

function EventRow({ event }: { event: Event }) {
  const failed = event.status === "Failed" || event.status === "Partial";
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
        <span className="request-context" title={event.ref}>
          {requestContext[event.ref] ?? event.ref}
        </span>
        <span className="agent">
          <SenderMark sender={event.agent} task={event.ref} />
        </span>
        <DeviceMarks event={event} />
        <span className="sound">
          {event.sounded ? (
            <>
              <Icon name="bell" size={12} /> Sounded
            </>
          ) : (
            "–"
          )}
        </span>
        <span className={`outcome${failed ? " failed" : ""}`}>
          {event.status}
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
  const [queryOpen, setQueryOpen] = useState(false);
  const activeFilters = [
    reason !== "All" ? reason : "",
    outcome !== "All outcomes" ? outcome : "",
    search.trim() ? `Search: ${search.trim()}` : "",
  ].filter(Boolean);
  const source = empty ? [] : events;
  const filtered = source.filter(
    (event) =>
      (reason === "All" || event.reason === reason) &&
      (outcome === "All outcomes" ||
        event.status === outcome ||
        (outcome === "Any failure" && deliveryCount(event) < 3)) &&
      `${event.title} ${event.agent} ${event.reason} ${event.ref} ${requestContext[event.ref] ?? ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const repaired = sessionStorage.getItem("log-sketch-repaired") === "yes";

  return (
    <main className="log">
      <div className="toolbar">
        <fieldset className="reason-filters" aria-label="Filter by reason">
          {chips.map((chip) => (
            <Button
              size="sm"
              variant={reason === chip ? "raised" : "ghost"}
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
            </Button>
          ))}
        </fieldset>
        <div className="phone-filter">
          <IconButton
            icon="search"
            label={
              queryOpen
                ? "Hide search and outcome filters"
                : "Show search and outcome filters"
            }
            size="touch"
            aria-expanded={queryOpen}
            onClick={() => setQueryOpen(!queryOpen)}
          />
        </div>
        <div className={queryOpen ? "query query-open" : "query"}>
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
          <span className="request-context">Request</span>
          <span className="agent">From</span>
          <span className="delivery-column">Device delivery</span>
          <span className="sound">Sound</span>
          <span className="outcome-header">Outcome</span>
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
          <EmptyState
            icon="bell"
            title={
              activeFilters.length
                ? "No matching notifications"
                : "Nothing sent yet"
            }
          >
            {activeFilters.length
              ? "Change the filters or search for a different notification."
              : "Questions, approvals, tests and access requests will appear here."}
          </EmptyState>
        )}
        {activeFilters.length > 0 && (
          <footer className="log-summary">
            <span>
              {filtered.length} of {source.length} · {activeFilters.join(" · ")}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setReason("All");
                setOutcome("All outcomes");
                setSearch("");
              }}
            >
              Clear filters
            </Button>
          </footer>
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
        const failed = deviceFailed(event, device.name);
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
                {failed
                  ? event.status === "Partial"
                    ? "Failed · Subscription expired"
                    : "Failed · Push unavailable"
                  : "Delivered"}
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
        <div>
          <SenderMark sender={event.agent} task={event.ref} />
          <span className={deliveryCount(event) < 3 ? "failed" : ""}>
            {event.status} · {deliveryCount(event)} of 3 delivered
          </span>
        </div>
        {!source && (
          <div className="sound-decision">
            <Icon name="bell" size={15} />
            <strong>
              {event.sounded
                ? "Sounded"
                : event.status === "Failed"
                  ? "Not sent"
                  : "Silent"}
            </strong>
            <span>
              {event.sounded
                ? "First notification since the sound timer reset."
                : event.status === "Failed"
                  ? "No device received this notification."
                  : "A previous notification is still in its four-hour window."}
            </span>
          </div>
        )}
      </div>
      {source ? (
        <section className="message">
          <h2>{event.reason} request</h2>
          <p>{event.title}</p>
          <p>Requested by {event.agent}.</p>
        </section>
      ) : (
        <>
          <div className="entry-layout">
            <div className="entry-main">
              <section className="message">
                <h2>Message sent</h2>
                <p>
                  <strong>
                    {event.agent === "Worker"
                      ? `Worker · ${event.ref}`
                      : event.agent}{" "}
                    · {event.title}
                  </strong>
                </p>
                <p>{reasons[event.reason].body}</p>
              </section>
              <DeliveryTrace event={event} />
            </div>
            <aside
              className="entry-context"
              aria-label="Request and device state"
            >
              <section>
                <h2>Source request</h2>
                <p className="tabular">{event.ref}</p>
                <p>{event.title}</p>
                <p>
                  {event.status === "Answered" ? "Answered" : "Waiting for you"}
                </p>
                <Button href={`/request/${event.id}`} size="sm">
                  Open {event.reason.toLowerCase()} request
                </Button>
              </section>
              <section>
                <h2>Devices at send time</h2>
                <dl>
                  {devices.map((device) => (
                    <div key={device.name}>
                      <dt>{device.name}</dt>
                      <dd
                        className={
                          device.name === "iPhone" && event.status === "Partial"
                            ? "failed"
                            : ""
                        }
                      >
                        {device.name === "Firefox"
                          ? "Off"
                          : device.name === "iPhone" &&
                              event.status === "Partial"
                            ? "Subscription expired"
                            : "On"}
                      </dd>
                    </div>
                  ))}
                </dl>
                {event.status === "Partial" && (
                  <Button size="sm" variant="raised" onClick={repair}>
                    Repair iPhone delivery
                  </Button>
                )}
              </section>
            </aside>
          </div>
          <nav className="entry-nav" aria-label="Nearby notifications">
            {events[events.indexOf(event) - 1] && (
              <Button
                href={`/history/${events[events.indexOf(event) - 1]?.id}`}
                size="sm"
              >
                Newer entry
              </Button>
            )}
            {events[events.indexOf(event) + 1] && (
              <Button
                href={`/history/${events[events.indexOf(event) + 1]?.id}`}
                size="sm"
              >
                Older entry
              </Button>
            )}
          </nav>
        </>
      )}
    </main>
  );
}

type Module = { path: string; label: string; icon: string };

export function Notifications({
  sections,
  tabs,
}: {
  sections: readonly { title?: string; modules: readonly Module[] }[];
  tabs: readonly Module[];
}) {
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
            sections={sections.map(({ title, modules }) => ({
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
        ) : route === "loading" ? (
          <main
            className="loading"
            role="status"
            aria-label="Loading notifications"
          >
            <SkeletonRows rows={5} />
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
            ...tabs.map(({ path, icon, label }) => ({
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
