import {
  AppShell,
  Avatar,
  BottomTabBar,
  Button,
  CountBadge,
  EmptyState,
  Field,
  Icon,
  InlineAlert,
  ListRow,
  PageHeader,
  Sidebar,
  SkeletonRows,
  TextArea,
} from "@agent-tools/design-kit";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Mark } from "../../../../../apps/mcp/design/mark";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import {
  type AnsweredBy,
  type Receipt,
  type Request,
  requests,
} from "./fixtures";

type Reply = {
  answer: string;
  receipt: Receipt;
  answeredBy: AnsweredBy;
  original: Request["original"];
  task: Request["task"];
};

const isWaiting = (request: Request, replies: Record<string, Reply>) =>
  Boolean(request.choices && !replies[request.id]);

const kinds = {
  Review: { icon: "message", color: "violet" },
  "Tool call": { icon: "grid", color: "teal" },
  Question: { icon: "message", color: "info" },
  Plan: { icon: "checklist", color: "warning" },
  Task: { icon: "checklist", color: "info" },
  Update: { icon: "message", color: "neutral" },
};

function Chip({ kind }: { kind: keyof typeof kinds }) {
  const { icon, color } = kinds[kind];
  return (
    <span className={`chip ${color}`}>
      <Icon name={icon} size={12} /> {kind === "Update" ? "Message" : kind}
    </span>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  return (
    <svg
      aria-hidden="true"
      className="ring"
      viewBox="0 0 20 20"
      width="18"
      height="18"
    >
      <circle className="track" cx="10" cy="10" r="7.5" />
      {done > 0 && (
        <circle
          cx="10"
          cy="10"
          r="7.5"
          pathLength="100"
          strokeDasharray={`${(done / total) * 100} 100`}
          transform="rotate(-90 10 10)"
        />
      )}
    </svg>
  );
}

const approvalPath = (id: string) => `/approvals/${id}`;
const taskPath = (id: string) => `/tasks/${id}`;

function RailGroup({
  id,
  label,
  items,
  limit,
  selected,
  row,
}: {
  id: string;
  label: string;
  items: Request[];
  limit: number;
  selected?: string;
  row: (request: Request) => React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const focused = items.find((item) => item.id === selected);
  const preview =
    focused && items.indexOf(focused) >= limit
      ? [...items.slice(0, limit - 1), focused]
      : items.slice(0, limit);
  return (
    <section className={`inbox-group ${id}`} aria-labelledby={id}>
      <h3 className="rail-heading" id={id}>
        {label} <span>{items.length}</span>
      </h3>
      <div id={`${id}-rows`}>
        {(expanded ? items : preview).map(row)}
        {items.length === 0 && <p>Nothing waiting.</p>}
      </div>
      {items.length > limit && (
        <button
          className="ls-reset rail-toggle"
          type="button"
          aria-expanded={expanded}
          aria-controls={`${id}-rows`}
          onClick={() => setExpanded(!expanded)}
        >
          <Icon name={expanded ? "chevron-up" : "chevron-down"} size={12} />
          {expanded ? "Show fewer" : `Show ${items.length - limit} more`}
        </button>
      )}
    </section>
  );
}

function Inbox({
  waiting,
  active,
  history,
  updates,
  selected,
  pick,
  sessionTotal,
  replies,
  readMessages,
  loading,
}: {
  waiting: Request[];
  active: Request[];
  history: Request[];
  updates: Request[];
  selected?: string;
  pick: (id: string) => void;
  sessionTotal: number;
  replies: Record<string, Reply>;
  readMessages: readonly string[];
  loading: boolean;
}) {
  function row(request: Request) {
    const reply = replies[request.id];
    const state = request.update
      ? "No decision needed"
      : (reply?.receipt ?? request.state ?? request.timeLeft ?? "Waiting");
    return (
      <ListRow
        key={request.id}
        selected={selected === request.id}
        onClick={() => pick(request.id)}
        title={<span title={request.title}>{request.title}</span>}
        subtitle={
          request.update ? (
            readMessages.includes(request.id) ? (
              "Read"
            ) : undefined
          ) : (
            <>
              <span className="row-meta">
                <Chip kind={request.kind} />
                <span className="row-state">
                  {state}
                  {reply && ` · ${reply.answeredBy}`}
                </span>
              </span>
              {reply && <span className="row-answer">{reply.answer}</span>}
            </>
          )
        }
      />
    );
  }

  return (
    <aside className="inbox" id="inbox" aria-label="Requests">
      <div className="inbox-top">
        <h2 className="desktop-inbox-title">Requests</h2>
        <p className="compact-inbox-count">{waiting.length} waiting</p>
        {sessionTotal > 0 && (
          <div className="progress">
            <Ring done={sessionTotal - waiting.length} total={sessionTotal} />
            {sessionTotal - waiting.length} of {sessionTotal} answered
          </div>
        )}
      </div>
      <div className="inbox-scroll">
        {loading ? (
          <SkeletonRows rows={4} />
        ) : (
          <>
            <RailGroup
              id="waiting"
              label="Waiting for you"
              items={waiting}
              limit={3}
              {...{ selected, row }}
            />
            {active.length > 0 && (
              <RailGroup
                id="active"
                label="In progress"
                items={active}
                limit={2}
                {...{ selected, row }}
              />
            )}
            {history.length > 0 && (
              <RailGroup
                id="history"
                label="Decided"
                items={history}
                limit={2}
                {...{ selected, row }}
              />
            )}
          </>
        )}
      </div>
      {updates.length > 0 && (
        <section className="inbox-group updates" aria-labelledby="updates">
          <h3 className="rail-heading" id="updates">
            Updates <span>No decision needed</span>
          </h3>
          {updates.map(row)}
        </section>
      )}
    </aside>
  );
}

function Evidence() {
  return (
    <section className="decision-support" aria-labelledby="evidence">
      <h2 className="section-label" id="evidence">
        Evidence
      </h2>
      <Code
        diff
        source="connection-error.test.ts"
        text={"− Could not reach kitchen-hub.local\n+ Connection failed."}
      />
    </section>
  );
}

function Code({
  text,
  diff,
  source,
}: {
  text: string;
  diff?: boolean;
  source?: string;
}) {
  const [wrap, setWrap] = useState(true);
  return (
    <div className="code">
      <div className="code-toolbar">
        <span className="code-source">
          <Icon name="file" size={13} />
          {source ? <code>{source}</code> : "Call inputs"}
        </span>
        <Button size="sm" variant="ghost" onClick={() => setWrap(!wrap)}>
          {wrap ? "Turn wrap off" : "Wrap lines"}
        </Button>
      </div>
      <pre className={wrap ? "wrap" : undefined} tabIndex={wrap ? -1 : 0}>
        <code>
          {diff
            ? text.split("\n").map((line) => (
                <span
                  key={line}
                  className={line.startsWith("+") ? "added" : "removed"}
                >
                  {line}
                </span>
              ))
            : text}
        </code>
      </pre>
    </div>
  );
}

function Response({
  request,
  choices,
  answer,
}: {
  request: Request;
  choices: NonNullable<Request["choices"]>;
  answer: (text: string, receipt: Receipt) => void;
}) {
  const [selected, setSelected] = useState("");
  const [own, setOwn] = useState("");
  const approval = request.kind === "Tool call" || request.kind === "Plan";
  const chosen = choices.find(({ answer }) => answer === selected);
  const draft = selected === "own" ? own : (chosen?.answer ?? "");

  return (
    <section className="answer response" aria-labelledby="answer">
      <div className="response-heading">
        <div>
          <h2 id="answer">
            {approval ? "Approve this request?" : "Your choice"}
          </h2>
          <p>
            {approval
              ? "Choose what happens to this request."
              : "Select an option or write your own, then send it."}
          </p>
        </div>
      </div>
      {approval ? (
        <div className="approval-options">
          {choices.map((choice, index) => (
            <div className="approval-option" key={choice.label}>
              <div>
                <strong>{index === 0 ? "Approve" : "Decline"}</strong>
                {index === 0 && request.recommendation && (
                  <span className="option-advice">Recommended</span>
                )}
                <p>{choice.effect}</p>
              </div>
              <Button
                size="sm"
                variant={index === 0 ? "primary" : "secondary"}
                onClick={() =>
                  answer(choice.answer, index === 0 ? "Approved" : "Declined")
                }
              >
                {choice.label}
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <fieldset className="choice-list">
          <legend className="ls-sr">Choose an answer</legend>
          {choices.map((choice, index) => (
            <label className="choice-row" key={choice.label}>
              <input
                className="ls-radio"
                type="radio"
                name="worker-answer"
                checked={selected === choice.answer}
                onChange={() => setSelected(choice.answer)}
              />
              <span>
                <strong>{choice.label}</strong>
                {index === 0 && request.recommendation && (
                  <span className="option-advice">Recommended</span>
                )}
                <span className="choice-effect">{choice.effect}</span>
              </span>
            </label>
          ))}
          <label className="choice-row own-choice">
            <input
              className="ls-radio"
              type="radio"
              name="worker-answer"
              checked={selected === "own"}
              onChange={() => setSelected("own")}
            />
            <span>
              <strong>Write another answer</strong>
            </span>
          </label>
          {selected === "own" && (
            <div className="own-response">
              <Field label="Your answer">
                <TextArea
                  rows={3}
                  value={own}
                  onChange={(event) => setOwn(event.target.value)}
                />
              </Field>
            </div>
          )}
        </fieldset>
      )}
      <div className="response-footer">
        <p className="answer-next">
          <Icon name="arrow-right" size={13} />
          {approval
            ? "After your decision, the next request opens."
            : "Next request opens after sending."}
        </p>
        {!approval && (
          <Button
            size="md"
            variant="primary"
            disabled={!draft.trim()}
            onClick={() => answer(draft, "Answered")}
          >
            Send answer
          </Button>
        )}
      </div>
    </section>
  );
}

function Decision({
  request,
  reply,
  answer,
  titleRef,
  navigate,
  read,
  markRead,
}: {
  request: Request;
  reply?: Reply;
  answer: (answer: string, receipt: Receipt) => void;
  titleRef: RefObject<HTMLHeadingElement | null>;
  navigate: (path: string) => void;
  read: boolean;
  markRead: () => void;
}) {
  const original = reply ? reply.original : request.original;
  const task = reply ? reply.task : request.task;
  return (
    <article
      className="decision approval-detail"
      aria-labelledby="decision-title"
    >
      <header
        className={`decision-head approval-head ${kinds[request.kind].color}`}
      >
        <h2 id="decision-title" ref={titleRef} tabIndex={-1}>
          {request.title}
        </h2>
        <div className="decision-byline">
          <div className="decision-meta">
            <Chip kind={request.kind} />
            <span>
              {request.update
                ? "No decision needed"
                : (request.state ??
                  reply?.receipt ??
                  request.timeLeft ??
                  `Asked ${request.asked}`)}
            </span>
          </div>
          <div className="source">
            <Avatar name={request.from} bot size={18} />
            <span>
              <strong>{request.from}</strong>{" "}
              <span className="address">{request.address}</span>
            </span>
          </div>
        </div>
        {task && (
          <div className="task-context-link">
            <a
              href={taskPath(task.id)}
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.altKey ||
                  event.shiftKey
                )
                  return;
                event.preventDefault();
                navigate(taskPath(task.id));
              }}
            >
              {task.id} · Original question and task{" "}
              <Icon name="arrow-right" size={13} />
            </a>
            <span>
              {reply ? "Sent with the answer" : "Goes with your answer"}
            </span>
          </div>
        )}
      </header>

      {reply && (
        <section className="answer-record" aria-labelledby="record-title">
          <h2 id="record-title">Answered by {reply.answeredBy}</h2>
          <blockquote>{reply.answer}</blockquote>
        </section>
      )}
      <div
        className={`decision-reading${request.id === "review-address" || request.tool || (!task && original) ? " has-support" : ""}`}
      >
        {request.update ? (
          <section className="owner-message" aria-labelledby="message-title">
            <div>
              <h2 id="message-title">Status update</h2>
              <p>{request.update}</p>
            </div>
            <div className="message-footer">
              {read ? (
                <span role="status">
                  <Icon name="check" size={14} /> Read
                </span>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  icon="check"
                  onClick={markRead}
                >
                  Mark as read
                </Button>
              )}
            </div>
          </section>
        ) : (
          <section
            className="decision-facts"
            aria-labelledby="decision-details"
          >
            <h2 className="section-label" id="decision-details">
              Decision details
            </h2>
            <div className="brief">
              <dl>
                <div>
                  <dt>Why</dt>
                  <dd>{request.why}</dd>
                </div>
                <div>
                  <dt>Effect</dt>
                  <dd>{request.effect}</dd>
                </div>
                <div>
                  <dt>Risk and undo</dt>
                  <dd>{request.risk}</dd>
                </div>
                {request.recommendation && (
                  <div className="recommendation">
                    <dt>Worker’s advice</dt>
                    <dd>{request.recommendation}</dd>
                  </div>
                )}
              </dl>
            </div>
          </section>
        )}

        {request.id === "review-address" && <Evidence />}
        {!task && original && (
          <section
            className="original decision-support"
            aria-label="Original request"
          >
            <h2>
              {request.kind === "Plan"
                ? "Tasks in this plan"
                : "Original question"}
            </h2>
            <p>{original}</p>
          </section>
        )}
        {request.tool && (
          <section className="decision-support" aria-labelledby="inputs">
            <h2 className="section-label" id="inputs">
              <code>{request.tool.name}</code> · {request.tool.via}
            </h2>
            <Code text={request.tool.input} />
          </section>
        )}
      </div>

      {request.choices && !reply && (
        <Response request={request} choices={request.choices} answer={answer} />
      )}
    </article>
  );
}

const scene = location.pathname;
const examples = scene === "/empty" || scene === "/loading" ? [] : requests;
const initialReplies: Record<string, Reply> = Object.fromEntries(
  examples.flatMap(({ id, previousAnswer, original, task }) =>
    previousAnswer ? [[id, { ...previousAnswer, original, task }]] : [],
  ),
);

const initialWaiting = examples.filter((request) =>
  isWaiting(request, initialReplies),
);

export function Approvals() {
  const [path, setPath] = useState(scene);
  const taskRequest = path.startsWith("/tasks/")
    ? examples.find(({ task }) => task && taskPath(task.id) === path)
    : undefined;
  const selected = path === "/" ? initialWaiting[0]?.id : path.split("/")[2];
  const [list, setList] = useState(false);
  const [readMessages, setReadMessages] = useState<readonly string[]>([]);
  const [replies, setReplies] = useState(initialReplies);
  const [notice, setNotice] = useState<{
    id: string;
    text: string;
    next: boolean;
  }>();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const waiting = examples.filter((request) => isWaiting(request, replies));
  const active = examples.filter(
    ({ state }) => state === "Running" || state === "Check result",
  );
  const updates = examples.filter(({ update }) => update);
  const history = Object.keys(replies)
    .reverse()
    .flatMap((id) => examples.filter((request) => request.id === id));
  const request = examples.find(({ id }) => id === selected);

  useEffect(() => {
    function onBack() {
      setPath(location.pathname);
      setList(false);
      setNotice(undefined);
    }
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  useEffect(() => {
    if (selected && !list) titleRef.current?.focus();
  }, [selected, list]);

  function navigate(path: string) {
    if (location.pathname !== path) window.history.pushState(null, "", path);
    setPath(path);
    setList(false);
    setNotice(undefined);
  }

  function pick(id: string) {
    navigate(approvalPath(id));
  }

  function answer(text: string, receipt: Receipt) {
    if (!request || !isWaiting(request, replies)) return;
    const index = waiting.findIndex(({ id }) => id === request.id);
    const next =
      waiting[index + 1] ?? waiting.find(({ id }) => id !== request.id);
    setReplies({
      ...replies,
      [request.id]: {
        answer: text,
        receipt,
        answeredBy: "Mike",
        original: request.original,
        task: request.task,
      },
    });
    navigate(next ? approvalPath(next.id) : "/approvals");
    setNotice({
      id: request.id,
      next: Boolean(next),
      text: request.task
        ? "Answer sent with the original question and task."
        : request.tool && receipt === "Approved"
          ? "Approved for one run."
          : `${receipt}.`,
    });
  }

  const usage = { path: "/usage", icon: "clock", label: "Usage" };
  const sidebar = (
    <Sidebar
      account={
        <span className="account">
          <Mark size={20} /> Agent Tools
        </span>
      }
      active="/approvals"
      sections={SECTIONS.map(({ title, modules }) => ({
        title,
        items: [...modules, ...(title ? [] : [usage])].map(
          ({ path, icon, label }) => ({
            id: path,
            icon,
            label,
            trail:
              path === "/approvals" && waiting.length > 0 ? (
                <CountBadge count={waiting.length} label="waiting" />
              ) : undefined,
          }),
        ),
      }))}
    />
  );

  return (
    <div className={`sketch${list ? " show-inbox" : ""}`}>
      <AppShell
        height="100%"
        sidebar={sidebar}
        header={
          <PageHeader
            title={
              taskRequest ? "Task detail" : list ? "Requests" : "Approvals"
            }
            actions={
              <span className="inbox-toggle">
                <Button
                  size="sm"
                  icon={list ? "chevron-left" : "inbox"}
                  onClick={() => setList(!list)}
                >
                  {list ? (
                    "Back to decision"
                  ) : waiting.length ? (
                    <>
                      Requests{" "}
                      <CountBadge count={waiting.length} label="waiting" />
                    </>
                  ) : (
                    "Requests"
                  )}
                </Button>
              </span>
            }
          />
        }
      >
        <div className="approval-workspace">
          <Inbox
            {...{
              waiting,
              active,
              history,
              updates,
              pick,
              selected: taskRequest?.id ?? selected,
              replies,
              readMessages,
            }}
            loading={scene === "/loading"}
            sessionTotal={initialWaiting.length}
          />
          <div className="decision-scroll" key={path}>
            {notice && (
              <div className="receipt" role="status">
                <InlineAlert
                  tone="success"
                  title={
                    notice.next
                      ? "Next request opened"
                      : "All waiting requests answered"
                  }
                  actions={
                    <Button size="sm" onClick={() => pick(notice.id)}>
                      View answer
                    </Button>
                  }
                >
                  {notice.text}
                </InlineAlert>
              </div>
            )}
            {scene === "/loading" ? (
              <div
                className="decision"
                role="status"
                aria-label="Loading approvals"
              >
                <SkeletonRows rows={5} />
              </div>
            ) : taskRequest?.task ? (
              <article className="decision task-detail">
                <header className="decision-head">
                  <a
                    href={approvalPath(taskRequest.id)}
                    onClick={(event) => {
                      if (
                        event.metaKey ||
                        event.ctrlKey ||
                        event.altKey ||
                        event.shiftKey
                      )
                        return;
                      event.preventDefault();
                      pick(taskRequest.id);
                    }}
                  >
                    <Icon name="chevron-left" size={13} /> Back to approval
                  </a>
                  <div className="decision-meta">
                    <Chip kind="Task" /> {taskRequest.task.id}
                  </div>
                  <h2 id="decision-title" ref={titleRef} tabIndex={-1}>
                    {taskRequest.task.title}
                  </h2>
                </header>
                <section className="original task-brief">
                  <h2>Task brief</h2>
                  <p>{taskRequest.task.scope}</p>
                  {taskRequest.task.checks && (
                    <>
                      <h3>What to verify</h3>
                      <ul>
                        {taskRequest.task.checks.map((check) => (
                          <li key={check}>{check}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>
                <section className="original">
                  <h2>Original question</h2>
                  <p>{taskRequest.original}</p>
                </section>
                {replies[taskRequest.id] && (
                  <section className="answer-record">
                    <h2>Answered by {replies[taskRequest.id]?.answeredBy}</h2>
                    <blockquote>{replies[taskRequest.id]?.answer}</blockquote>
                  </section>
                )}
              </article>
            ) : request ? (
              <Decision
                request={request}
                reply={replies[request.id]}
                answer={answer}
                titleRef={titleRef}
                navigate={navigate}
                read={readMessages.includes(request.id)}
                markRead={() =>
                  setReadMessages((messages) => [...messages, request.id])
                }
              />
            ) : (
              <EmptyState icon="inbox" title="Nothing is waiting for you">
                {notice
                  ? "You’ve answered every waiting request."
                  : "Requests appear here when an agent needs your answer."}
              </EmptyState>
            )}
          </div>
        </div>
      </AppShell>
      <div className="phone-tabs">
        <BottomTabBar
          active="/approvals"
          items={[
            ...TABS.map(({ path, icon, label }) => ({
              id: path,
              icon,
              label,
              count: path === "/approvals" ? waiting.length : 0,
            })),
            { id: "more", icon: "menu", label: "More" },
          ]}
        />
      </div>
    </div>
  );
}
