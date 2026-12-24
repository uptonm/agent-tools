import { connectors } from "@agent-tools/catalog";
import {
  Avatar,
  CountdownLabel,
  DescriptionList,
  InlineAlert,
  InlineCode,
} from "@agent-tools/design-kit";
import type { Connector, Tool } from "@agent-tools/internal";
import { type ReactNode, useId } from "react";
import { type Description, describeRequest } from "../../../approvals/decide";
import { type FoundTool, findToolIn } from "../../../calls/run-tool";
import type { SavedRequest } from "../../../db/approvals";
import { Fold } from "../../../design/fold";
import { OneOf } from "../../../design/one-of";
import { Stack } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { attempt } from "../../../server/attempt";
import { ago, lengthOf } from "../../../server/time";
import { ServiceTile } from "../../../services/service-tile";
import { titleOf } from "../../../services/words";
import { Address, isFolded, Name, Untrusted } from "../../untrusted";
import { approveRequest } from "./actions";
import { Deny } from "./deny";
import { actionOf, type Inputs, readInputs } from "./inputs";
import { NOT_RUN, type NotRun, outcomeOf } from "./outcome";
import { Choices, QuestionCard } from "./question";
import styles from "./request.module.css";

/** How long the owner still has to decide. */
export function TimeLeft({
  request: { expiresAt },
  prefix = "",
}: {
  request: SavedRequest;
  prefix?: string;
}) {
  return (
    <CountdownLabel
      paused
      prefix={prefix}
      seconds={Math.max(0, (expiresAt.getTime() - Date.now()) / 1000)}
    />
  );
}

interface Props {
  request: SavedRequest;
  /** Why the owner's press on Approve ran nothing. */
  notRun: NotRun | undefined;
  /** Whether the owner paused all agents. Then nothing can be approved. */
  isPaused: boolean;
  /** Whether the page is about nothing else. */
  isAlone: boolean;
}

/** One request: everything the owner has to know about it, and then what they can do. */
export async function Request({ request, notRun, isPaused, isAlone }: Props) {
  const found = findToolIn(connectors, request.tool);
  if (request.status !== "waiting") {
    return <Ended {...{ request, found, isAlone }} />;
  }
  let description: Awaited<ReturnType<typeof describeRequest>>;
  const tried = await attempt(async () => {
    description = await describeRequest(request);
  });
  if (!found || (tried.ok && !description)) {
    return <Ended {...{ request, found, isAlone }} />;
  }
  const inputs = readInputs(request, found.tool);
  const { preview, seen } = description ?? {};
  const { question } = request;
  const why = description && whyItAsks(found.tool, description, question);
  const action = actionOf(request, found.tool);
  const outOfSight = [
    ...(question && [question.title, question.message].some(isFolded)
      ? [`What ${question.from} asks`]
      : []),
    ...(action && isFolded(action) ? ["Wants to"] : []),
    ...(preview && isFolded(preview) ? ["What it would change"] : []),
    ...inputs.outOfSight,
  ];
  return (
    <Frame
      request={request}
      action={action}
      isAlone={isAlone}
      end={<TimeLeft request={request} prefix="Expires in" />}
      decision={
        <>
          {outOfSight.length > 0 && (
            <InlineAlert tone="warning">
              Not shown in full above: {outOfSight.join(", ")}. Open it before
              you {question ? "answer" : "approve"}.
            </InlineAlert>
          )}
          {question ? (
            <Choices
              id={request.id}
              seen={isPaused ? undefined : seen}
              question={question}
            />
          ) : (
            <div className={styles.buttons}>
              <OneOf>
                <Deny id={request.id} />
                {seen && !isPaused && (
                  <form action={approveRequest}>
                    <input type="hidden" name="id" value={request.id} />
                    <input type="hidden" name="seen" value={seen} />
                    <SubmitButton
                      size="lg"
                      variant="primary"
                      working="Running…"
                    >
                      Approve
                    </SubmitButton>
                  </form>
                )}
              </OneOf>
            </div>
          )}
        </>
      }
    >
      {isPaused ? (
        <InlineAlert
          tone="warning"
          title="You can't approve it while all agents are paused"
        >
          Approving runs it for the agent. It waits here until you resume, or
          until its time runs out. You can deny it now.
        </InlineAlert>
      ) : (
        notRun && <InlineAlert tone="warning">{NOT_RUN[notRun]}</InlineAlert>
      )}
      {question && (
        <QuestionCard question={question} askedAt={request.changedAt} />
      )}
      <Details {...{ request, found, inputs, preview, why }} />
      {tried.ok ? (
        <InlineAlert tone="neutral">
          {found.connector.runsOn === "home-box" &&
            preview === undefined &&
            "It runs at home, and nobody looked up what is there now. "}
          {found.tool.effect === "destructive" &&
            "It replaces or removes something. "}
          This runs once, exactly as shown.
        </InlineAlert>
      ) : (
        <InlineAlert
          tone="danger"
          title="It can't be approved as things are now:"
        >
          <Untrusted text={tried.error.message} />
        </InlineAlert>
      )}
    </Frame>
  );
}

/** Who asks for what, around the rest. */
function Frame({
  request: { service, tool, status, agentName, agentReturnsTo },
  action,
  isAlone,
  end,
  decision,
  children,
}: {
  request: SavedRequest;
  action: string | undefined;
  isAlone: boolean;
  end: ReactNode;
  decision?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const Title = isAlone ? "h1" : "h2";
  return (
    <article aria-labelledby={id} className={styles.request}>
      <div className={styles.by}>
        <Avatar name="Agent" bot size={24} />
        <div className={styles.agent}>
          <Name text={agentName} />
          <span className="ls-sr">at</span>
          <Address text={agentReturnsTo} isWhole />
        </div>
        <div className={styles.end}>{end}</div>
      </div>
      <Title id={id} className="ls-h1">
        {titleOf(service, tool)}
      </Title>
      {action !== undefined && (
        <div className={styles.action}>
          {status === "waiting" ? "Wants to" : "Wanted to"}{" "}
          <Untrusted text={action} />
        </div>
      )}
      <Stack>{children}</Stack>
      {/* On a phone, that takes the place of the tabs. */}
      {decision && (
        <div className={styles.decision} data-action-bar={isAlone || undefined}>
          {decision}
        </div>
      )}
    </article>
  );
}

function whyItAsks(
  { alwaysAsks }: Tool,
  { wouldAskAnyway }: Description,
  question: SavedRequest["question"],
): string {
  if (question && !question.isApproved) {
    return `Only because ${question.from} asks. This agent may do it without your approval.`;
  }
  if (alwaysAsks) return "This tool always asks first, also on Allow.";
  return wouldAskAnyway
    ? "On Ask, this agent asks before every change."
    : "This agent is on Allow now. If this change asks even so, “What it would change” says why.";
}

function Details({
  title = "What will happen",
  request: { tool, createdAt },
  found: { connector },
  inputs: { short, long, leftOut },
  preview,
  why,
}: {
  title?: string;
  request: SavedRequest;
  found: FoundTool;
  inputs: Inputs;
  preview?: string | undefined;
  /** Why it asks, while there's still something to decide. */
  why?: string | undefined;
}) {
  return (
    <>
      <TitledCard title={title}>
        <DescriptionList
          labelWidth={104}
          items={[
            connectorFact(connector),
            ...short,
            ...aboutFacts(tool, createdAt),
            ...(why ? [{ label: "Why it asks", value: why }] : []),
          ]}
        />
        <p className={`ls-help ${styles.note}`}>
          What stands in a box was written by an agent or comes from a service.
          Nothing in there is from this app, whatever it says. The agent also
          chose its own name.
        </p>
      </TitledCard>
      {long.map(({ name, text }) => (
        <TitledCard key={name} title={name}>
          <div className={styles.text}>
            <Untrusted text={text} />
          </div>
        </TitledCard>
      ))}
      {preview !== undefined && (
        <TitledCard title="What it would change, as things are now">
          <div className={styles.text}>
            <Untrusted text={preview} />
          </div>
        </TitledCard>
      )}
      {leftOut.length > 0 && (
        <Fold title={`Left out: ${leftOut.map(({ name }) => name).join(", ")}`}>
          <DescriptionList
            labelWidth={104}
            items={leftOut.map(({ name, description }) => ({
              label: name,
              value: description,
            }))}
          />
        </Fold>
      )}
    </>
  );
}

const connectorFact = ({
  service,
  label,
}: Pick<Connector, "service" | "label">) => ({
  label: "Connector",
  value: (
    <>
      <ServiceTile service={service} size={20} />
      {label}
    </>
  ),
});

const aboutFacts = (tool: string, createdAt: Date) => [
  { label: "Tool", value: <InlineCode>{tool}</InlineCode> },
  { label: "Asked", value: ago(createdAt) },
];

/** One that the owner can't decide about any more. There's nothing left to press. */
function Ended({
  request,
  found,
  isAlone,
}: Pick<Props, "request" | "isAlone"> & { found: FoundTool | undefined }) {
  const { service, tool, input, status, ending, createdAt, changedAt } =
    request;
  const { text, tone } = outcomeOf(request);
  const label = found?.connector.label ?? service;
  return (
    <Frame
      request={request}
      action={actionOf(request, found?.tool)}
      isAlone={isAlone}
      end={<span className="ls-time">{ago(changedAt)}</span>}
    >
      {ending?.ok === false ? (
        <InlineAlert tone="danger" title="Approved, but it didn't work:">
          <Untrusted text={ending.message} />
          <p className={styles.next}>
            {found?.tool.effect !== "read" &&
              `Look in ${label} whether something changed anyway. `}
            To try it again, the agent has to ask again.
          </p>
        </InlineAlert>
      ) : (
        <InlineAlert tone={tone}>
          {text}
          {status === "running" &&
            ` It started ${lengthOf(Date.now() - changedAt.getTime())} ago. If the server stopped, this page will say so in a few minutes.`}
          {status === "unknown" &&
            ` Look in ${label} before you let the agent try again.`}
        </InlineAlert>
      )}
      {found && input !== undefined ? (
        <Details
          title="What it was"
          request={request}
          found={found}
          inputs={readInputs(request, found.tool)}
        />
      ) : (
        <TitledCard title="What it was">
          <DescriptionList
            labelWidth={104}
            items={[
              connectorFact({ service, label }),
              ...aboutFacts(tool, createdAt),
            ]}
          />
          <p className={`ls-help ${styles.note}`}>
            What it was called with is deleted by now.
          </p>
        </TitledCard>
      )}
    </Frame>
  );
}
