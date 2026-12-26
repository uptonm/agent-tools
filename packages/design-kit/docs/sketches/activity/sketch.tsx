import {
  AppIconTile,
  AppShell,
  BackLink,
  Badge,
  BottomSheet,
  BottomTabBar,
  Button,
  Card,
  CountBadge,
  EmptyState,
  Icon,
  PageHeader,
  SearchField,
  Select,
  Sidebar,
  SkeletonRows,
} from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import { days, type SampleCall, tools } from "./calls";

const channels = {
  mcp: { label: "MCP", icon: "link" },
  cli: { label: "CLI", icon: "terminal" },
};
const approvalResults = {
  waiting: "Needs approval",
  denied: "Call didn’t run",
  expired: "Approval expired",
  cancelled: "Request canceled",
  running: "Call running",
  done: "Answer recorded",
  unknown: "Completion unknown",
};
const calls = days.flatMap(({ calls }) => calls);
const params = new URLSearchParams(location.search);
const actorOf = (call: SampleCall) =>
  call.machine ?? call.agent ?? "Unknown caller";
const callHref = (id: string) => `/calls/${id}${location.search}`;
const awaiting = (call: SampleCall) =>
  call.errorCode === "approval_required" && call.approval === "waiting";
const failed = (call: SampleCall) =>
  Boolean(
    call.errorCode &&
      call.errorCode !== "approval_required" &&
      call.errorCode !== "unfinished",
  );
const waiting = calls.filter(awaiting).length;
const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
const actors = [...new Set(calls.map(actorOf))];

function emphasis(call: SampleCall) {
  if (awaiting(call)) return "awaiting";
  if (failed(call)) return "failed";
  if (call.errorCode === "unfinished") return "unfinished";
  return "routine";
}

function description(call: SampleCall) {
  const { deed, past } = tools[call.tool];
  if (call.errorCode === "approval_required") return `asked to ${deed}`;
  return call.errorMessage ? `tried to ${deed}` : past;
}

function resultOf(call: SampleCall) {
  if (call.errorCode === "approval_required" && call.approval)
    return approvalResults[call.approval];
  if (call.errorCode === "unfinished") return "No end yet";
  return call.errorCode ? "Call failed" : "Call completed";
}

function decisionOf(call: SampleCall) {
  if (call.approval === "denied")
    return call.answeredBy ? "Denied" : "You denied";
  if (
    call.approval === "done" ||
    call.approval === "running" ||
    call.approval === "unknown"
  ) {
    return call.answeredBy ? "Approved" : "You approved";
  }
}

function Outcome({ call }: { call: SampleCall }) {
  const result = resultOf(call);
  const decision = decisionOf(call);
  const tone =
    result === "Needs approval"
      ? "accent"
      : result === "Call failed"
        ? "danger"
        : result === "No end yet" || result === "Completion unknown"
          ? "warning"
          : "neutral";
  const label =
    call.approval === "denied" && decision
      ? `${decision} · ${result}`
      : result === "Call completed" || result === "Answer recorded"
        ? null
        : result;
  const attribution =
    call.answeredBy && decision
      ? `${decision} by ${call.answeredBy}`
      : call.approval === "denied"
        ? null
        : decision;
  if (!label && !attribution) return null;
  return (
    <span className="outcome">
      {label && <Badge tone={tone}>{label}</Badge>}
      {attribution && <Badge>{attribution}</Badge>}
    </span>
  );
}

function Tile({ call, size = 24 }: { call: SampleCall; size?: number }) {
  const { service, logo } = tools[call.tool];
  return <AppIconTile name={service} src={`/logos/${logo}.svg`} size={size} />;
}

function durationOf(call: SampleCall) {
  return call.durationMs < 1000
    ? `${call.durationMs} ms`
    : `${call.durationMs / 1000} s`;
}

function CallLine({
  call,
  showDate = false,
}: {
  call: SampleCall;
  showDate?: boolean;
}) {
  const channel = call.via && channels[call.via];
  return (
    <li className={`call ${emphasis(call)}`}>
      <a className="call-link" href={callHref(call.id)}>
        <span className="tile">
          <Tile call={call} />
        </span>
        <span className="deed">
          <bdi className="actor">{actorOf(call)}</bdi> {description(call)}
        </span>
        <time
          dateTime={call.createdAt.toISOString()}
          title={call.createdAt.toUTCString()}
        >
          {clock.format(call.createdAt)}
          {showDate && (
            <small>
              {call.createdAt.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })}
            </small>
          )}
        </time>
        <span className="secondary">
          <Outcome call={call} />
          <span className="metadata">
            {channel && (
              <span className="source">
                <Icon name={channel.icon} size={11} />
                {channel.label}
              </span>
            )}
            {!call.errorCode && (
              <span className="duration">{durationOf(call)}</span>
            )}
            {call.target && (
              <span className="target" dir="auto">
                {call.target}
              </span>
            )}
          </span>
        </span>
        <span className="call-arrow">
          <Icon name="chevron-right" size={14} />
        </span>
      </a>
    </li>
  );
}

function Day({ label, calls }: { label: string; calls: SampleCall[] }) {
  const id = `day-${label.toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <Card flush className="day">
        <div className="day-heading">
          <h2 id={id}>{label}</h2>
          <span>
            {calls.length} {calls.length === 1 ? "call" : "calls"}
          </span>
          <span className="day-zone">UTC</span>
        </div>
        <ul className="calls">
          {calls.map((call) => (
            <CallLine key={call.id} call={call} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

function DetailCard({
  title,
  children,
  tone = "",
}: {
  title: string;
  children: ReactNode;
  tone?: string;
}) {
  return (
    <Card title={<h2>{title}</h2>} className={`detail-card ${tone}`}>
      {children}
    </Card>
  );
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function CallDetail({ call }: { call: SampleCall }) {
  const result = resultOf(call);
  const decision = decisionOf(call);
  const inputs = Object.entries(Object(call.input)).filter(
    ([name]) => name !== "confirm",
  );
  const recent = calls
    .filter(
      (other) =>
        other.id !== call.id &&
        other.id !== call.related &&
        actorOf(other) === actorOf(call) &&
        other.agentReturnsTo === call.agentReturnsTo,
    )
    .slice(0, 7);
  return (
    <main className="activity detail">
      <div className={`detail-heading ${emphasis(call)}`}>
        <Tile call={call} size={36} />
        <div>
          <h1>
            <bdi>{actorOf(call)}</bdi> {description(call)}
          </h1>
          <div className="detail-meta">
            <Outcome call={call} />
            <time dateTime={call.createdAt.toISOString()}>
              {call.createdAt.toLocaleString("en-US", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "UTC",
              })}{" "}
              UTC
            </time>
          </div>
        </div>
      </div>
      <div className="detail-columns">
        <div className="detail-stack">
          <DetailCard title="Result" tone={emphasis(call)}>
            {call.errorMessage ? (
              <div className="result-note">
                <Icon name="info" size={16} />
                <p dir="auto">{call.errorMessage}</p>
              </div>
            ) : (
              <p>
                {result === "Needs approval"
                  ? "The call is waiting for an answer."
                  : result}
                .
              </p>
            )}
          </DetailCard>
          <DetailCard title="Inputs">
            {inputs.length ? (
              <dl>
                {inputs.map(([name, value]) => (
                  <Property
                    key={name}
                    label={name[0]?.toUpperCase() + name.slice(1)}
                  >
                    <span className="input-value" dir="auto">
                      {String(value)}
                    </span>
                  </Property>
                ))}
              </dl>
            ) : (
              <p className="quiet">No inputs were recorded for this call.</p>
            )}
          </DetailCard>
        </div>
        <div className="detail-stack">
          {call.approval && (
            <DetailCard title="Approval" tone="approval-panel">
              <dl>
                <Property label="Decision">
                  {decision ?? approvalResults[call.approval]}
                </Property>
                {decision && (
                  <Property label="Answered by">
                    {call.answeredBy ?? "You (Mike)"}
                  </Property>
                )}
                {call.answerReceived && (
                  <Property label="Receipt">
                    <span className="quiet">Agent received the answer</span>
                  </Property>
                )}
              </dl>
              {call.related && (
                <a className="related" href={callHref(call.related)}>
                  {call.errorCode === "approval_required"
                    ? "View the resulting call"
                    : "View the approval request"}{" "}
                  <Icon name="arrow-right" size={14} />
                </a>
              )}
            </DetailCard>
          )}
          <DetailCard title="Call">
            <dl>
              <Property label="Tool">
                <code>{call.tool}</code>
              </Property>
              {call.via && (
                <Property label="Source">{channels[call.via].label}</Property>
              )}
              {call.agentReturnsTo && (
                <Property label="Agent address">
                  <bdi dir="ltr">{call.agentReturnsTo}</bdi>
                </Property>
              )}
              {call.target && <Property label="Target">{call.target}</Property>}
              {!call.errorCode && (
                <Property label="Duration">{durationOf(call)}</Property>
              )}
            </dl>
          </DetailCard>
        </div>
      </div>
      {recent.length > 0 && (
        <section aria-labelledby="recent-calls">
          <Card flush className="day">
            <div className="day-heading">
              <h2 id="recent-calls">
                Recent calls from <bdi>{actorOf(call)}</bdi>
              </h2>
            </div>
            <ul className="calls">
              {recent.map((other) => (
                <CallLine key={other.id} call={other} showDate />
              ))}
            </ul>
          </Card>
        </section>
      )}
    </main>
  );
}

function ActivityList() {
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [via, setVia] = useState(params.get("via") ?? "all");
  const [show, setShow] = useState(params.get("show") ?? "all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [actor, setActor] = useState(params.get("actor") ?? "all");
  const [outcome, setOutcome] = useState(params.get("outcome") ?? "all");
  const scene = params.get("scene");
  const groups = (scene === "empty" ? [] : days)
    .map(({ label, calls }) => ({
      label,
      calls: calls.filter(
        (call) =>
          (via === "all" || call.via === via) &&
          (actor === "all" || actorOf(call) === actor) &&
          (outcome === "all" || emphasis(call) === outcome) &&
          (show === "all" ||
            (tools[call.tool].effect !== "read" &&
              call.errorCode !== "confirmation_required")) &&
          `${actorOf(call)} ${description(call)} ${call.target ?? ""}`
            .toLowerCase()
            .includes(query.toLowerCase().trim()),
      ),
    }))
    .filter(({ calls }) => calls.length);

  function change(key: string, value: string) {
    const url = new URL(location.href);
    if (!value || value === "all") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    history.replaceState(null, "", url);
  }

  const filters = (
    <>
      <div className="filter">
        <span>Call type</span>
        <Select
          value={show}
          onChange={(value) => {
            setShow(value);
            change("show", value);
          }}
          options={[
            { value: "all", label: "All calls" },
            { value: "changes", label: "Changes" },
          ]}
        />
      </div>
      <div className="filter">
        <span>Source</span>
        <Select
          value={via}
          onChange={(value) => {
            setVia(value);
            change("via", value);
          }}
          options={[
            { value: "all", label: "Any source" },
            { value: "mcp", label: "MCP" },
            { value: "cli", label: "CLI" },
          ]}
        />
      </div>
      <div className="filter">
        <span>Caller</span>
        <Select
          value={actor}
          onChange={(value) => {
            setActor(value);
            change("actor", value);
          }}
          options={[{ value: "all", label: "Anyone" }, ...actors]}
        />
      </div>
    </>
  );
  const filtered =
    via !== "all" ||
    show !== "all" ||
    actor !== "all" ||
    outcome !== "all" ||
    Boolean(query);
  const totals = [
    { id: "all", label: "Recent calls", count: calls.length, icon: "activity" },
    { id: "awaiting", label: "Need approval", count: waiting, icon: "clock" },
    {
      id: "failed",
      label: "Failed",
      count: calls.filter(failed).length,
      icon: "error",
    },
  ];
  return (
    <main className="activity">
      {scene !== "empty" && scene !== "loading" && (
        <>
          <section className="stream-heading" aria-label="Activity overview">
            <h1>Activity stream</h1>
            <div className="overview">
              {totals.map(({ id, label, count, icon }) => (
                <Button
                  key={id}
                  variant="ghost"
                  className={`overview-item ${id}`}
                  aria-pressed={outcome === id}
                  onClick={() => {
                    setOutcome(id);
                    change("outcome", id);
                  }}
                >
                  <span className="metric-number">
                    <Icon name={icon} size={16} />
                    {count}
                  </span>
                  <span className="metric-label">{label}</span>
                </Button>
              ))}
            </div>
          </section>
          <div className="filter-bar">
            <div className="desktop-filters">{filters}</div>
            <SearchField
              aria-label="Find a call or agent"
              placeholder="Find a call or agent"
              value={query}
              onChange={(value) => {
                setQuery(value);
                change("q", value);
              }}
            />
            <div className="phone-filter">
              <Button
                size="md"
                icon="sliders"
                onClick={() => setFilterOpen(true)}
              >
                Filters
                {via !== "all" || show !== "all" || actor !== "all"
                  ? " · On"
                  : ""}
              </Button>
            </div>
          </div>
        </>
      )}
      {scene === "loading" ? (
        <div role="status" aria-label="Loading activity">
          <Card>
            <SkeletonRows rows={6} />
          </Card>
        </div>
      ) : groups.length ? (
        <>
          {groups.map((group) => (
            <Day key={group.label} {...group} />
          ))}
          <p className="quiet retention">
            The last 100 {show === "changes" ? "changes" : "calls"}. Calls are
            kept for 30 days.
          </p>
        </>
      ) : (
        <EmptyState
          icon="activity"
          title={filtered ? "No matching calls" : "No calls yet"}
        >
          {filtered
            ? "Try a different search or filter."
            : "What agents and machines do with your tools is listed here."}
        </EmptyState>
      )}
      {filterOpen && (
        <BottomSheet
          open
          onClose={() => setFilterOpen(false)}
          title="Filter activity"
          footer={
            <Button size="touch" onClick={() => setFilterOpen(false)}>
              Done
            </Button>
          }
        >
          <div className="sheet-filters">{filters}</div>
        </BottomSheet>
      )}
    </main>
  );
}

export function Sketch() {
  const call = calls.find(({ id }) => location.pathname === `/calls/${id}`);
  return (
    <div className="sketch">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            active="/activity"
            account={
              <span className="ls-ws">
                <img
                  className="brand"
                  src="/mark.svg"
                  width="20"
                  height="20"
                  alt=""
                />
                Agent Tools{" "}
                <Icon name="chevron-down" size={12} color="text-muted" />
              </span>
            }
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: modules.map(({ path, icon, label }) => ({
                id: path,
                icon,
                label,
                href: path === "/activity" ? "/" : undefined,
                trail: path === "/approvals" && (
                  <CountBadge count={waiting} label="waiting" />
                ),
              })),
            }))}
          />
        }
        header={
          call ? (
            <PageHeader
              breadcrumb={
                <BackLink href={`/${location.search}`}>Activity</BackLink>
              }
            />
          ) : (
            <PageHeader title="Activity" />
          )
        }
      >
        {call ? <CallDetail call={call} /> : <ActivityList />}
      </AppShell>
      <div className="phone-tabs">
        <BottomTabBar
          active="/activity"
          items={[
            ...TABS.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? waiting : 0,
            })),
            { id: "more", icon: "menu", label: "More" },
          ]}
        />
      </div>
    </div>
  );
}
