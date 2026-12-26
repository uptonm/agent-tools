import {
  AppIconTile,
  AppShell,
  BottomSheet,
  BottomTabBar,
  Button,
  Card,
  CountBadge,
  Dialog,
  EmptyState,
  Icon,
  PageHeader,
  SegmentedControl,
  Sidebar,
  SkeletonRows,
} from "@agent-tools/design-kit";
import { useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import { days, type SampleCall, tools } from "./calls";

const CHANNELS = {
  mcp: { label: "MCP", icon: "link" },
  cli: { label: "CLI", icon: "terminal" },
};

const APPROVAL_STATES = {
  waiting: "Needs your approval",
  denied: "You denied · Call didn’t run",
  expired: "Approval expired · Call didn’t run",
  cancelled: "Request canceled · Call didn’t run",
  running: "You approved · Call running",
  done: "You approved · Call finished",
  unknown: "You approved · Completion unknown",
};

function outcome(call: SampleCall) {
  if (call.errorCode === "approval_required" && call.approval) {
    return {
      text: APPROVAL_STATES[call.approval],
      tone: call.approval === "waiting" ? "attention" : "",
    };
  }
  if (call.errorCode === "unfinished") {
    return { text: "No end yet", tone: "warning" };
  }
  const text = call.errorMessage ? "Call failed" : "Call completed";
  return {
    text: call.approval === "done" ? `You approved · ${text}` : text,
    tone: call.errorMessage ? "danger" : "",
  };
}

function CallLine({
  call,
  onReview,
}: {
  call: SampleCall;
  onReview: (call: SampleCall) => void;
}) {
  const { service, logo, effect, deed, past } = tools[call.tool];
  const channel = call.via && CHANNELS[call.via];
  const state = outcome(call);
  const asked = call.errorCode === "approval_required" && call.approval;
  const action = asked
    ? `asked to ${deed}`
    : call.errorMessage
      ? `tried to ${deed}`
      : past;
  const inputs =
    effect === "write"
      ? Object.entries(Object(call.input))
          .map(
            ([name, value]) =>
              `${name[0]?.toUpperCase()}${name.slice(1)}: ${value}`,
          )
          .join(" · ")
      : "";
  const duration =
    call.durationMs < 1000
      ? `${call.durationMs} ms`
      : `${call.durationMs / 1000} s`;

  return (
    <li className={`call ${state.tone}`}>
      <div className="tile">
        <AppIconTile name={service} src={`/logos/${logo}.svg`} size={32} />
      </div>
      <p className="deed">
        <bdi className="actor">{call.machine ?? call.agent}</bdi> {action}
      </p>
      <div className="metadata">
        {channel && (
          <span className={`chip ${call.via}`}>
            <Icon name={channel.icon} size={12} />
            {channel.label}
          </span>
        )}
        {call.agentReturnsTo && <bdi dir="ltr">{call.agentReturnsTo}</bdi>}
        {!call.errorCode && <span>{duration}</span>}
      </div>
      <div className="result">
        <div className="outcome">
          <span className="state">{state.text}</span>
          {call.answerReceived && (
            <span className="ack">Agent received the answer</span>
          )}
        </div>
        {asked === "waiting" && (
          <Button className="review" size="sm" onClick={() => onReview(call)}>
            View approval
          </Button>
        )}
      </div>
      <time
        dateTime={call.createdAt.toISOString()}
        title={call.createdAt.toUTCString()}
      >
        {call.ago}
      </time>
      {(inputs || (call.errorMessage && !asked)) && (
        <div className="details">
          {inputs && (
            <p className="sample-input" dir="auto">
              {inputs}
            </p>
          )}
          {call.errorMessage && !asked && (
            <p className="sample-error" dir="auto">
              {call.errorMessage}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function Day({
  label,
  calls,
  onReview,
}: {
  label: string;
  calls: SampleCall[];
  onReview: (call: SampleCall) => void;
}) {
  const completed = calls.filter(({ errorCode }) => !errorCode).length;
  const id = `day-${label.toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <Card flush className="day">
        <div className="day-heading">
          <svg className="ring" viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="9" cy="9" r="6.5" className="track" />
            <circle
              cx="9"
              cy="9"
              r="6.5"
              pathLength="100"
              strokeDasharray={`${(completed / calls.length) * 100} 100`}
              transform="rotate(-90 9 9)"
            />
          </svg>
          <h2 id={id}>{label}</h2>
          <span>
            {completed} of {calls.length} completed
          </span>
        </div>
        <ul className="calls">
          {calls.map((call) => (
            <CallLine key={call.id} call={call} onReview={onReview} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

function Review({ call, close }: { call: SampleCall; close: () => void }) {
  const body = (
    <p className="approval-copy">
      <bdi className="actor">{call.agent}</bdi> asked to {tools[call.tool].deed}
      . This is a sample approval request.
    </p>
  );
  const footer = (
    <Button size="touch" onClick={close}>
      Close
    </Button>
  );
  const title = "Needs your approval";
  return matchMedia("(width <= 768px)").matches ? (
    <BottomSheet open onClose={close} title={title} footer={footer}>
      {body}
    </BottomSheet>
  ) : (
    <Dialog open onClose={close} title={title} footer={footer}>
      {body}
    </Dialog>
  );
}

export function Sketch() {
  const [via, setVia] = useState("all");
  const [show, setShow] = useState("all");
  const [review, setReview] = useState<SampleCall>();
  const scene = new URLSearchParams(location.search).get("scene");
  const groups = (scene === "empty" ? [] : days)
    .map(({ label, calls }) => ({
      label,
      calls: calls.filter(
        (call) =>
          (via === "all" || call.via === via) &&
          (show === "all" ||
            (tools[call.tool].effect !== "read" &&
              call.errorCode !== "confirmation_required")),
      ),
    }))
    .filter(({ calls }) => calls.length);
  const filtered = show !== "all" || via !== "all";
  const viaWords = via === "mcp" ? "over MCP" : "over the CLI";
  const emptyTitle = `No ${show === "changes" ? "changes" : "calls"} ${via === "all" ? "yet" : viaWords}`;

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
                trail: path === "/approvals" && (
                  <CountBadge count={1} label="waiting" />
                ),
              })),
            }))}
          />
        }
        header={<PageHeader title="Activity" />}
      >
        <main className="activity">
          {(scene !== "empty" || filtered) && scene !== "loading" && (
            <div className="filters">
              <div className="filter">
                <span className="filter-label">Call type</span>
                <SegmentedControl
                  label="Call type"
                  value={show}
                  onChange={setShow}
                  options={[
                    { value: "all", label: "All calls" },
                    { value: "changes", label: "Changes" },
                  ]}
                />
              </div>
              <div className="filter">
                <span className="filter-label">Source</span>
                <SegmentedControl
                  label="Source"
                  value={via}
                  onChange={setVia}
                  options={[
                    { value: "all", label: "Any source" },
                    ...Object.entries(CHANNELS).map(([value, { label }]) => ({
                      value,
                      label,
                    })),
                  ]}
                />
              </div>
            </div>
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
                <Day key={group.label} {...group} onReview={setReview} />
              ))}
              <p className="retention">
                The last 100 {show === "changes" ? "changes" : "calls"}. Calls
                are kept for 30 days.
              </p>
            </>
          ) : (
            <EmptyState icon="activity" title={emptyTitle}>
              What agents and machines do with your tools is listed here.
            </EmptyState>
          )}
        </main>
      </AppShell>
      <div className="phone-tabs">
        <BottomTabBar
          active="/activity"
          items={[
            ...TABS.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? 1 : 0,
            })),
            { id: "more", icon: "menu", label: "More" },
          ]}
        />
      </div>
      {review && <Review call={review} close={() => setReview(undefined)} />}
    </div>
  );
}
