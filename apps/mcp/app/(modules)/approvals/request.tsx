import {
  Avatar,
  CountdownLabel,
  DescriptionList,
  InlineAlert,
  InlineCode,
  TextLink,
} from "@agent-tools/design-kit";
import { type ReactNode, useId } from "react";
import { mayCall } from "../../../access/may-call";
import { offersAlwaysAllow } from "../../../access/permissions";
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
import { AgentPlace } from "../../agent-place";
import { isFolded, Name, Untrusted } from "../../untrusted";
import { labelOf } from "../agents/permission-words";
import { alwaysAllowRequest, approveRequest } from "./actions";
import { ApiDetails } from "./api-details";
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
          approver={approver?.agentName}
        />
      )}
      {found.tool.fromApi ? (
        <ApiDetails found={found} input={request.input} preview={preview} />
      ) : (
        <Details
          {...{ request, found, inputs, preview }}
          setting={<Setting {...{ request, setting }} />}
        />
      )}
      {tried.ok && found.tool.onCallingMachine ? (
        <InlineAlert tone="neutral">
          {found.tool.approvesLocalOutput
            ? "Approve shares the exact Graphite output shown here."
            : "Approval lets the waiting CLI run this call once, on the machine where it was started."}
        </InlineAlert>
      ) : tried.ok ? (
        <InlineAlert tone="neutral">
          {!isOwn(found.toolbox) &&
            found.toolbox.runsOn === "home-box" &&
            preview === undefined &&
            "It runs at home, and nobody looked up what is there now. "}
          {found.tool.effect === "destructive" &&
            "It replaces or removes something. "}
          {found.tool.effect === "read" &&
            (preview === undefined
              ? "It only looks, and the agent gets to see what it finds. "
              : "The agent gets exactly the answer above, and nobody has approved the words in it. ")}
          Approve runs it once, exactly as shown.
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

/** No and yes. "Always allow" is a yes to this one and to all that come after it. */
const Decide = ({
  request: { id, service, tool, agentName },
  seen,
  canAlways,
  toolTitle,
}: {
  request: SavedRequest;
  /** Undefined when nothing can be approved now. A no always can. */
  seen: string | undefined;
  /** Not for a tool that's on Allow by now. */
  canAlways: boolean;
  toolTitle?: string | undefined;
}) => (
  <>
    {seen && canAlways && (
      <p className="ls-help">
        “Always allow” approves this one, and gives <Name text={agentName} /> a
        custom setting: “{toolTitle ?? titleOf(service, tool)}” on Allow. It
        then runs at once.
        {tool.includes("_api_")
          ? " Always allow counts for this version only."
          : ""}
      </p>
    )}
    <div className={styles.buttons}>
      <OneOf>
        <Deny id={id} />
        {seen && canAlways && (
          <form action={alwaysAllowRequest}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="seen" value={seen} />
            <SubmitButton size="lg" working="Running…">
              Always allow
            </SubmitButton>
          </form>
        )}
        {seen && (
          <form action={approveRequest}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="seen" value={seen} />
            <SubmitButton size="lg" variant="primary" working="Running…">
              Approve
            </SubmitButton>
          </form>
        )}
      </OneOf>
    </div>
  </>
);

/** Who asks for what, around the rest. */
function Frame({
  request: { id: requestId, service, tool, status, agentName, agentReturnsTo },
  action,
  apiTitle,
  isAlone,
  end,
  decision,
  children,
}: {
  request: SavedRequest;
  action: string | undefined;
  apiTitle?: string | undefined;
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
          <AgentPlace text={agentReturnsTo} isWhole isAfterName />
        </div>
        <div className={styles.end}>{end}</div>
      </div>
      {apiTitle && action && <p className="ls-help">{action}</p>}
      <Title id={id} className="ls-h1">
        {apiTitle ?? titleOf(service, tool)}
      </Title>
      {!apiTitle && action !== undefined && (
        <div className={styles.action}>
          {status === "waiting" ? "Wants to" : "Wanted to"}{" "}
          <Untrusted text={action} />
        </div>
      )}
      <Stack>{children}</Stack>
      {decision && (
        <Decision key={requestId} isAlone={isAlone}>
          {decision}
        </Decision>
      )}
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
  title = "What will happen",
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
  setting: ReactNode;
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
            {
              label: status === "waiting" ? "Why it asks" : "Setting",
              value: setting,
            },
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
  const { text, tone } = outcomeOf(request);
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
          {delegated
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
