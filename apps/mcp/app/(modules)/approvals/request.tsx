import {
  Badge,
  CountdownLabel,
  DescriptionList,
  InlineAlert,
  InlineCode,
  TextLink,
} from "@agent-tools/design-kit";
import { type ReactNode, useId } from "react";
import { mayCall } from "../../../access/may-call";
import { offersAlwaysAllow } from "../../../access/permissions";
import { confirmedAccess, REQUEST_ACCESS } from "../../../access/requested";
import { describeRequest } from "../../../approvals/decide";
import { actionOf, pausesRequest } from "../../../approvals/look";
import {
  artifactAudit,
  artifactSummary,
  PROVISION_R2,
} from "../../../artifacts/metadata";
import { type FoundTool, findTool } from "../../../calls/run-tool";
import { findAgent } from "../../../db/agents";
import {
  type DelegatedAnswer,
  delegatedAnswer,
} from "../../../db/approval-answers";
import type { SavedRequest } from "../../../db/approvals";
import { hasArtifactCleanup } from "../../../db/artifact-provisioning";
import { Fold } from "../../../design/fold";
import { OneOf } from "../../../design/one-of";
import { Stack } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { attempt } from "../../../server/attempt";
import { ago, lengthOf } from "../../../server/time";
import { iconOf, ToolboxTile } from "../../../services/toolbox-tile";
import { titleOf } from "../../../services/words";
import { type AnyToolbox, isOwn } from "../../../toolboxes";
import { AgentPlace, AgentPortrait } from "../../agent-place";
import { isFolded, Name, Untrusted } from "../../untrusted";
import { labelOf } from "../agents/permission-words";
import { alwaysAllowRequest, approveRequest } from "./actions";
import { ApiDetails } from "./api-details";
import { ApprovalOption, Brief, NextRequest } from "./brief";
import { Decision } from "./decision";
import { Deny } from "./deny";
import { type Inputs, readInputs } from "./inputs";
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
  delegated?: DelegatedAnswer | undefined;
  /** Why the owner's press on Approve ran nothing. */
  notRun: NotRun | undefined;
  /** Whether the page is about nothing else. */
  isAlone: boolean;
}

/** One request: everything the owner has to know about it, and then what they can do. */
export async function Request({ request, notRun, isAlone, delegated }: Props) {
  const found = await findTool(request.userId, request.tool);
  if (request.status !== "waiting") {
    return <Ended {...{ request, found, isAlone, delegated }} />;
  }
  let description: Awaited<ReturnType<typeof describeRequest>>;
  const tried = await attempt(async () => {
    description = await describeRequest(request);
  });
  if (!found || (tried.ok && !description)) {
    return <Ended {...{ request, found, isAlone, delegated }} />;
  }
  const inputs = readInputs(request, found.tool);
  const { preview, seen } = description ?? {};
  const { question } = request;
  const approver = question?.approvedByActivityId
    ? await delegatedAnswer(request.userId, question.approvedByActivityId)
    : undefined;
  const agent = await findAgent(request.userId, request.agentId);
  const setting = settingFor(agent, found);
  const isPaused = agent && (await pausesRequest(agent, request.workerRunId));
  if (request.tool === REQUEST_ACCESS)
    return (
      <AccessRequest
        {...{ request, isAlone, preview, seen, notRun }}
        paused={Boolean(isPaused)}
      />
    );
  const action = actionOf(request, found.tool);
  const outOfSight = [
    ...(question && isFolded(question.title)
      ? [`What ${question.from} asks`]
      : []),
    ...(action && !found.tool.fromApi && isFolded(action) ? ["Wants to"] : []),
    ...(preview && !found.tool.fromApi && isFolded(preview)
      ? [previewTitle(found)]
      : []),
    ...(found.tool.fromApi ? [] : inputs.outOfSight),
  ];
  return (
    <Frame
      request={request}
      action={action}
      apiTitle={found.tool.fromApi ? found.tool.title : undefined}
      isAlone={isAlone}
      end={<TimeLeft request={request} prefix="Expires in" />}
      responseTitle={question ? "Your choice" : "Approve this request?"}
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
            <Decide
              request={request}
              seen={isPaused ? undefined : seen}
              canAlways={offersAlwaysAllow(setting, found.tool)}
              toolTitle={found.tool.title}
              approveEffect={approveEffect(found, preview)}
            />
          )}
        </>
      }
    >
      {isPaused ? (
        <InlineAlert
          tone="warning"
          title={
            agent?.isGloballyPaused
              ? "You can't approve it while all agents are paused"
              : agent?.isSignInPaused
                ? "You can't approve it while all agent sign-ins are paused"
                : "You can't approve it while this agent is paused"
          }
        >
          Approving runs it for the agent. It waits here until you resume, or
          until its time runs out. You can deny it now.
        </InlineAlert>
      ) : (
        notRun && <InlineAlert tone="warning">{NOT_RUN[notRun]}</InlineAlert>
      )}
      {question && (
        <QuestionCard
          question={question}
          askedAt={request.changedAt}
          approver={approver}
        />
      )}
      <Brief
        facts={[
          {
            label: "Why",
            value: <Setting {...{ request, setting }} />,
          },
          {
            label: "Effect",
            value: action ? (
              <Untrusted text={action} />
            ) : (
              titleOf(request.service, request.tool)
            ),
          },
          {
            label: "Risk and undo",
            value: riskOf(found, preview),
          },
        ]}
        evidence={
          <>
            <h2 className={styles.sectionLabel}>Evidence</h2>
            {found.tool.fromApi ? (
              <ApiDetails
                found={found}
                input={request.input}
                preview={preview}
              />
            ) : (
              <Details {...{ request, found, inputs, preview }} />
            )}
          </>
        }
      />
      {!tried.ok && (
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

function riskOf({ tool, toolbox }: FoundTool, preview: string | undefined) {
  const atHome = !isOwn(toolbox) && toolbox.runsOn === "home-box";
  return (
    <>
      {tool.careful && <Badge tone="warning">{tool.careful}</Badge>}{" "}
      {tool.effect === "read"
        ? preview === undefined
          ? "It only looks, and the agent gets to see what it finds."
          : "The agent gets exactly the answer shown here, and nobody has approved the words in it."
        : tool.effect === "destructive"
          ? "This can replace or remove something. Check the change shown before approving."
          : "This adds something to the service. How to undo it depends on the service."}
      {atHome &&
        (preview === undefined
          ? " This runs through Home Connection. Nobody looked up what is there now."
          : " This runs through Home Connection.")}
    </>
  );
}

function approveEffect({ tool }: FoundTool, preview: string | undefined) {
  if (tool.onCallingMachine) {
    return tool.approvesLocalOutput
      ? "Share the exact Graphite output shown here."
      : "Let the waiting CLI run this call once on the machine where it started.";
  }
  if (tool.effect === "read" && preview !== undefined) {
    return "Give the agent the exact answer shown here.";
  }
  return "Run this call once with the inputs shown.";
}

/** The three choices keep their original effects and permission checks. */
const Decide = ({
  request: { id, service, tool, agentName },
  seen,
  canAlways,
  toolTitle,
  approveEffect,
}: {
  request: SavedRequest;
  seen: string | undefined;
  canAlways: boolean;
  toolTitle?: string | undefined;
  approveEffect: string;
}) => (
  <>
    <div className={styles.options}>
      <OneOf>
        {seen && (
          <ApprovalOption label="Approve" effect={approveEffect}>
            <form action={approveRequest}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="seen" value={seen} />
              <SubmitButton size="md" variant="primary" working="Running…">
                Approve
              </SubmitButton>
            </form>
          </ApprovalOption>
        )}
        <ApprovalOption
          label="Decline"
          effect="The agent's call ends without running."
        >
          <Deny id={id} />
        </ApprovalOption>
        {seen && canAlways && (
          <ApprovalOption
            label="Always allow"
            effect={
              <>
                Run this call and set “{toolTitle ?? titleOf(service, tool)}” to
                Allow for <Name text={agentName} />.
                {tool.includes("_api_") &&
                  " Applies to this version of the tool."}
              </>
            }
          >
            <form action={alwaysAllowRequest}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="seen" value={seen} />
              <SubmitButton size="md" working="Running…">
                Always allow
              </SubmitButton>
            </form>
          </ApprovalOption>
        )}
      </OneOf>
    </div>
    <NextRequest />
  </>
);

/** Who asks for what, around the rest. */
function Frame({
  request: {
    id: requestId,
    service,
    tool,
    status,
    agentName,
    agentReturnsTo,
    agentPicture,
    question,
  },
  action,
  apiTitle,
  isAlone,
  end,
  decision,
  responseTitle,
  children,
}: {
  request: SavedRequest;
  action: string | undefined;
  apiTitle?: string | undefined;
  isAlone: boolean;
  end: ReactNode;
  decision?: ReactNode;
  responseTitle?: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  const Title = isAlone ? "h1" : "h2";
  return (
    <article
      aria-labelledby={id}
      className={`${styles.request} ${styles.call}`}
    >
      <header className={styles.heading}>
        <Title id={id} className="ls-h1">
          {apiTitle ?? titleOf(service, tool)}
        </Title>
        <div className={styles.by}>
          <Badge tone="info" icon="grid">
            {tool === REQUEST_ACCESS
              ? "Access request"
              : question
                ? "Question"
                : "Tool call"}
          </Badge>
          <div className={styles.end}>{end}</div>
          <div className={styles.agent}>
            <AgentPortrait
              name={agentName}
              origin={agentReturnsTo}
              picture={agentPicture}
            />
            <Name text={agentName} />
            <AgentPlace text={agentReturnsTo} isWhole isAfterName />
          </div>
        </div>
        {status !== "waiting" && action && <Untrusted text={action} />}
      </header>
      <div className={styles.body}>
        <Stack>{children}</Stack>
        {decision && (
          <Decision key={requestId} title={responseTitle}>
            {decision}
          </Decision>
        )}
      </div>
    </article>
  );
}

/** What the tool is set to for this agent now. Undefined for one that's out, or a tool that's gone. */
function settingFor(
  agent: Awaited<ReturnType<typeof findAgent>>,
  found: FoundTool | undefined,
) {
  if (!agent || agent.isWaiting || !found) return undefined;
  const verdict = mayCall(agent, found.toolbox, found.tool);
  return ({ refuse: "off", ask: "ask", run: "allow" } as const)[verdict];
}

/** Why it asks, or whether it would again, with the way to change that. */
function Setting({
  request: { agentId, agentName, service, tool, status, question },
  setting,
}: {
  request: SavedRequest;
  setting: ReturnType<typeof settingFor>;
}) {
  if (!setting) return null;
  const now = status === "waiting" && setting === "ask" ? "" : " now";
  return (
    <span>
      {question &&
        !question.isApproved &&
        `Only because ${question.from} asks. `}
      “{titleOf(service, tool)}” is on {labelOf(setting)} for{" "}
      <Name text={agentName} />
      {now}.{" "}
      <TextLink inline href={`/agents/${agentId}?tool=${tool}#${tool}`}>
        Change it
      </TextLink>
    </span>
  );
}

const previewTitle = ({ tool }: FoundTool) =>
  tool.onCallingMachine && !tool.approvesLocalOutput && !tool.localChangePreview
    ? "Where it runs"
    : tool.effect === "read"
      ? "What the agent gets"
      : "What it would change";

function Details({
  title = "Call inputs",
  request: { tool, createdAt, status },
  found,
  inputs: { short, long, leftOut },
  preview,
  setting,
}: {
  title?: string;
  request: SavedRequest;
  found: FoundTool;
  inputs: Inputs;
  preview?: string | undefined;
  setting?: ReactNode;
}) {
  return (
    <>
      <TitledCard title={title}>
        <DescriptionList
          labelWidth={104}
          items={[
            toolboxFact(found.toolbox),
            ...short,
            ...aboutFacts(tool, createdAt),
            ...(setting
              ? [
                  {
                    label: status === "waiting" ? "Why it asks" : "Setting",
                    value: setting,
                  },
                ]
              : []),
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
        <TitledCard
          title={
            found.tool.approvesLocalOutput
              ? previewTitle(found)
              : `${previewTitle(found)}, as things are now`
          }
        >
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

/** What the tool belongs to: a connector, or a part of Agent Tools itself. */
const toolboxFact = ({
  service,
  label,
}: Pick<AnyToolbox, "service" | "label">) => ({
  label: iconOf(service) ? "Agent Tools" : "Connector",
  value: (
    <>
      <ToolboxTile service={service} size={20} />
      {label}
    </>
  ),
});

const aboutFacts = (tool: string, createdAt: Date) => [
  { label: "Tool", value: <InlineCode>{tool}</InlineCode> },
  { label: "Asked", value: ago(createdAt) },
];

/** One that the owner can't decide about any more. There's nothing left to press. */
async function Ended({
  request,
  found,
  isAlone,
  delegated,
}: Pick<Props, "request" | "isAlone" | "delegated"> & {
  found: FoundTool | undefined;
}) {
  const { service, tool, userId, input, status, ending, createdAt, changedAt } =
    request;
  if (tool === REQUEST_ACCESS)
    return <AccessRequest {...{ request, isAlone }} ended />;
  const { text, tone } = outcomeOf(request);
  const wasDelegated = Boolean(request.delegatedActivityId || delegated);
  const label = found?.toolbox.label ?? service;
  const setting = settingFor(await findAgent(userId, request.agentId), found);
  const provisioned = tool === PROVISION_R2 && status === "done" && ending?.ok;
  const canRemoveGrant =
    provisioned && !(await hasArtifactCleanup(userId).catch(() => true));
  return (
    <Frame
      request={request}
      action={actionOf(request, found?.tool)}
      apiTitle={found?.tool.fromApi ? found.tool.title : undefined}
      isAlone={isAlone}
      end={<span className="ls-time">{ago(changedAt)}</span>}
    >
      {!delegated &&
        ["done", "denied", "running", "unknown"].includes(status) && (
          <TitledCard
            title={wasDelegated ? "Answered for you" : "Answered by you"}
          >
            {status === "denied" ? "Deny" : "Approve"}
          </TitledCard>
        )}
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
          {wasDelegated
            ? (
                {
                  done: "The call ran.",
                  denied: "The call was denied.",
                  running: "The call is running.",
                  unknown: "The call may have run.",
                } as Partial<Record<typeof status, string>>
              )[status]
            : status === "done" && found?.tool.onCallingMachine
              ? found.tool.approvesLocalOutput
                ? "Approved the displayed Graphite output."
                : "Approved for the waiting CLI. See its terminal for the result."
              : text}
          {provisioned && (
            <>
              <p>{`Saved ${artifactSummary} for ${artifactAudit.environments}. Bucket ${artifactAudit.bucket}. The values take effect with the next Vercel deployment.`}</p>
              {canRemoveGrant && (
                <p>
                  On the{" "}
                  <TextLink href="/connectors/cloudflare">
                    Cloudflare connector page
                  </TextLink>
                  , turn off <strong>Artifact token provisioning</strong> and
                  save. Disconnect Cloudflare to revoke the sign-in that can
                  create tokens, then connect again.
                </p>
              )}
            </>
          )}
          {status === "running" &&
            ` It started ${lengthOf(Date.now() - changedAt.getTime())} ago. If the server stopped, this page will say so in a few minutes.`}
          {status === "unknown" &&
            ` Look in ${label} before you let the agent try again.`}
        </InlineAlert>
      )}
      {found?.tool.fromApi && input !== undefined ? (
        <ApiDetails found={found} input={input} />
      ) : found && input !== undefined ? (
        <Details
          title="What it was"
          request={request}
          found={found}
          inputs={readInputs(request, found.tool)}
          setting={<Setting request={request} setting={setting} />}
        />
      ) : (
        <TitledCard title="What it was">
          <DescriptionList
            labelWidth={104}
            items={[
              toolboxFact({ service, label }),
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

/** One durable permission, never a request to run the target. The preview is
 * the exact, signed-off description rechecked when submitting the grant. */
function AccessRequest({
  request,
  isAlone,
  preview,
  seen,
  paused,
  ended,
  notRun,
}: Pick<Props, "request" | "isAlone"> & {
  preview?: string | undefined;
  seen?: string | undefined;
  paused?: boolean;
  ended?: boolean;
  notRun?: NotRun | undefined;
}) {
  const { id, status, ending } = request;
  const input = confirmedAccess.safeParse(request.input).data;
  const ready = !paused && input && preview && seen;
  const granted = status === "done" && ending?.ok;
  const outcome = granted
    ? "Access granted."
    : status === "denied"
      ? "Denied. Access stayed unchanged."
      : status === "expired"
        ? "This request expired without a grant."
        : status === "waiting" || status === "cancelled"
          ? "This request is no longer current. No access was granted."
          : "The grant could not be confirmed here. Check the current permission in Agents.";
  return (
    <Frame
      request={request}
      isAlone={isAlone}
      action={undefined}
      apiTitle={
        input
          ? `Ongoing ${input.access === "allow" ? "Allow" : "Ask"} access`
          : "Ongoing tool access"
      }
      end={
        ended ? (
          <span>{ago(request.changedAt)}</span>
        ) : (
          <TimeLeft request={request} prefix="Expires in" />
        )
      }
      responseTitle="Your decision"
      decision={
        !ended && (
          <>
            <OneOf>
              <div className={styles.buttons}>
                {ready && (
                  <form action={approveRequest}>
                    <input type="hidden" name="id" value={id} />
                    <input type="hidden" name="seen" value={seen} />
                    <SubmitButton
                      size="md"
                      variant="primary"
                      working="Granting…"
                    >
                      Grant access
                    </SubmitButton>
                  </form>
                )}
                <Deny id={id} />
              </div>
            </OneOf>
            <NextRequest />
          </>
        )
      }
    >
      {ended ? (
        <InlineAlert tone={granted ? "success" : "neutral"}>
          {outcome}
        </InlineAlert>
      ) : paused ? (
        <InlineAlert tone="warning">
          Resume the agent before granting access. You can still deny this
          request.
        </InlineAlert>
      ) : !ready || notRun ? (
        <InlineAlert tone="warning">
          Access has not been granted. Check the current request before trying
          again.
        </InlineAlert>
      ) : null}
      {preview ? (
        <div className={styles.scope}>{preview}</div>
      ) : (
        input && <InlineCode>{input.tool}</InlineCode>
      )}
      {!ended && input && (
        <p>
          {input.access === "ask"
            ? "Each use will still need your approval."
            : "This agent can use the tool without asking each time, subject to existing restrictions."}
        </p>
      )}
      {input && (
        <div className={styles.text}>
          <h2 className={styles.sectionLabel}>Reason from the agent</h2>
          <Untrusted text={input.reason} />
        </div>
      )}
      <TextLink href={`/agents/${request.agentId}`}>
        Review agent permissions
      </TextLink>
    </Frame>
  );
}
