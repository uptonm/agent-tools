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
  Update: { icon: "check", color: "info" },
};

function Chip({ kind }: { kind: Request["kind"] }) {
  const { icon, color } = kinds[kind];
  return (
    <span className={`chip ${color}`}>
      <Icon name={icon} size={12} /> {kind}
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

function Inbox({
  waiting,
  active,
  history,
  updates,
  selected,
  pick,
  sessionTotal,
  replies,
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
        title={request.title}
        subtitle={<Chip kind={request.kind} />}
        trail={<span className="row-state">{state}</span>}
      />
    );
  }

  return (
    <aside className="inbox" id="inbox" aria-label="Requests">
      <div className="inbox-top">
        <h2>Requests</h2>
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
            <section className="inbox-group waiting" aria-labelledby="waiting">
              <h3 id="waiting">
                Waiting for you <span>{waiting.length}</span>
              </h3>
              {waiting.length ? waiting.map(row) : <p>Nothing waiting.</p>}
            </section>
            {active.length > 0 && (
              <section className="inbox-group" aria-labelledby="active">
                <h3 id="active">
                  In progress <span>{active.length}</span>
                </h3>
                {active.map(row)}
              </section>
            )}
            {history.length > 0 && (
              <section className="inbox-group" aria-labelledby="history">
                <h3 id="history">
                  Decided <span>{history.length}</span>
                </h3>
                {history.map(row)}
              </section>
            )}
            {updates.length > 0 && (
              <section className="inbox-group" aria-labelledby="updates">
                <h3 id="updates">
                  Updates <span>{updates.length}</span>
                </h3>
                {updates.map(row)}
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

function Evidence({ showContext }: { showContext: () => void }) {
  return (
    <section aria-labelledby="evidence">
      <h2 id="evidence">Evidence from the worker</h2>
      <figure className="evidence">
        <img
          src="/evidence.png"
          width="760"
          height="102"
          alt="Test output. Before: Could not reach kitchen-hub.local. Proposed: Connection failed."
        />
        <figcaption>
          <Icon name="file" size={14} />
          Connection error test ·
          <Button variant="ghost" size="sm" onClick={showContext}>
            Original question and task
          </Button>
        </figcaption>
      </figure>
    </section>
  );
}

function Code({ text }: { text: string }) {
  const [wrap, setWrap] = useState(true);
  return (
    <div className="code">
      <Button size="sm" onClick={() => setWrap(!wrap)}>
        {wrap ? "Turn wrapping off" : "Wrap lines"}
      </Button>
      <pre className={wrap ? "wrap" : undefined} tabIndex={wrap ? -1 : 0}>
        <code>{text}</code>
      </pre>
    </div>
  );
}

function Decision({
  request,
  reply,
  answer,
  titleRef,
}: {
  request: Request;
  reply?: Reply;
  answer: (answer: string, receipt: Receipt) => void;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [writing, setWriting] = useState(false);
  const [own, setOwn] = useState("");
  const contextRef = useRef<HTMLDetailsElement>(null);
  const original = reply ? reply.original : request.original;
  const task = reply ? reply.task : request.task;
  const hasContext = request.task || request.original || request.tool || reply;
  const contextDetails = hasContext && (
    <details
      className="context"
      ref={contextRef}
      open={reply ? true : undefined}
    >
      <summary>
        {reply
          ? "Original context sent with the answer"
          : request.tool
            ? "Request details"
            : task
              ? `Original question and task · ${task.id}`
              : "Original request"}
      </summary>
      {task && (
        <p>
          <strong>
            {task.id} · {task.title}
          </strong>{" "}
          {task.scope}
        </p>
      )}
      {original && (
        <p>
          <strong>
            {request.kind === "Plan" ? "Tasks" : "Original question"}
          </strong>{" "}
          {original}
        </p>
      )}
      {request.tool && (
        <p>
          <code>{request.tool.name}</code> · {request.tool.via}
        </p>
      )}
    </details>
  );
  return (
    <article className="decision" aria-labelledby="decision-title">
      <header className="decision-head">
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
        <h2 id="decision-title" ref={titleRef} tabIndex={-1}>
          {request.title}
        </h2>
        <div className="source">
          <Avatar name={request.from} bot size={24} />
          <span>
            <strong>{request.from}</strong>{" "}
            <span className="address">{request.address}</span>
          </span>
        </div>
      </header>

      {reply && (
        <section className="answer-record" aria-labelledby="record-title">
          <h2 id="record-title">Answered by {reply.answeredBy}</h2>
          <blockquote>{reply.answer}</blockquote>
        </section>
      )}
      {reply && contextDetails}
      {request.update ? (
        <InlineAlert tone="neutral" title="Status update">
          {request.update}
        </InlineAlert>
      ) : (
        <section className="brief" aria-label="Decision details">
          <dl>
            <div>
              <dt>Why it’s here</dt>
              <dd>{request.why}</dd>
            </div>
            <div>
              <dt>What changes</dt>
              <dd>{request.effect}</dd>
            </div>
            <div>
              <dt>Risk and undo</dt>
              <dd>{request.risk}</dd>
            </div>
            {request.recommendation && (
              <div className="recommendation">
                <dt>Worker recommends</dt>
                <dd>{request.recommendation}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {request.id === "review-address" && (
        <Evidence
          showContext={() => {
            const context = contextRef.current;
            if (!context) return;
            context.open = true;
            context.querySelector("summary")?.focus();
          }}
        />
      )}
      {request.tool && (
        <section aria-labelledby="inputs">
          <h2 id="inputs">Inputs</h2>
          <Code text={request.tool.input} />
        </section>
      )}

      {request.choices && !reply && (
        <section className="answer" aria-labelledby="answer">
          <h2 id="answer">Your answer</h2>
          <p className="answer-next">
            {task
              ? "Your answer travels with the original question and task. "
              : ""}
            The next request opens automatically.
          </p>
          <div className="answer-options">
            {request.choices.map((choice, index) => (
              <div className="answer-option" key={choice.label}>
                <p>{choice.effect}</p>
                <Button
                  variant={index === 0 ? "primary" : "secondary"}
                  size="lg"
                  onClick={() =>
                    answer(
                      choice.answer,
                      request.tool
                        ? index === 0
                          ? "Approved"
                          : "Declined"
                        : "Answered",
                    )
                  }
                >
                  {choice.label}
                </Button>
              </div>
            ))}
          </div>
          <div className="answer-foot">
            {request.original && request.kind !== "Plan" && (
              <Button variant="ghost" onClick={() => setWriting(!writing)}>
                {writing ? "Close custom answer" : "Write another answer"}
              </Button>
            )}
          </div>
          {writing && (
            <div className="custom-answer">
              <Field label="Your answer">
                <TextArea
                  rows={3}
                  value={own}
                  onChange={(event) => setOwn(event.target.value)}
                />
              </Field>
              <Button
                variant="primary"
                disabled={!own.trim()}
                onClick={() => answer(own, "Answered")}
              >
                Send answer and continue
              </Button>
            </div>
          )}
        </section>
      )}

      {!reply && contextDetails}
    </article>
  );
}

const scene = location.pathname;
const examples = scene === "/" ? requests : [];
const initialWaiting = examples.filter((request) => isWaiting(request, {}));
const initialReplies: Record<string, Reply> = Object.fromEntries(
  examples.flatMap(({ id, previousAnswer, original, task }) =>
    previousAnswer ? [[id, { ...previousAnswer, original, task }]] : [],
  ),
);

export function Approvals() {
  const [selected, setSelected] = useState<string | undefined>(
    initialWaiting[0]?.id,
  );
  const [list, setList] = useState(false);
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
    if (selected && !list) titleRef.current?.focus();
  }, [selected, list]);

  function pick(id: string) {
    setSelected(id);
    setList(false);
    setNotice(undefined);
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
    setNotice({
      id: request.id,
      next: Boolean(next),
      text: request.task
        ? "Answer sent with the original question and task."
        : request.tool && receipt === "Approved"
          ? "Approved for one run."
          : `${receipt}.`,
    });
    setSelected(next?.id);
    setList(false);
  }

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
        items: modules.map(({ path, icon, label }) => ({
          id: path,
          icon,
          label,
          trail:
            path === "/approvals" && waiting.length > 0 ? (
              <CountBadge count={waiting.length} label="waiting" />
            ) : undefined,
        })),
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
            title="Approvals"
            actions={
              <span className="inbox-toggle">
                <Button
                  size="touch"
                  icon={list ? "chevron-left" : "inbox"}
                  onClick={() => setList(!list)}
                >
                  {list
                    ? "Back to decision"
                    : waiting.length
                      ? `Requests · ${waiting.length}`
                      : "Requests"}
                </Button>
              </span>
            }
          />
        }
      >
        <div className="decision-scroll" key={selected ?? "empty"}>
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
          ) : request ? (
            <Decision
              request={request}
              reply={replies[request.id]}
              answer={answer}
              titleRef={titleRef}
            />
          ) : (
            <EmptyState icon="inbox" title="Nothing is waiting for you">
              {notice
                ? "You’ve answered every waiting request."
                : "Requests appear here when an agent needs your answer."}
            </EmptyState>
          )}
        </div>
      </AppShell>
      <Inbox
        {...{ waiting, active, history, updates, pick, selected, replies }}
        loading={scene === "/loading"}
        sessionTotal={initialWaiting.length}
      />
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
