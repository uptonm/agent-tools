import {
  AppIconTile,
  Badge,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { findShownTool } from "../../../calls/run-tool";
import { type listCalls, NO_END } from "../../../db/activity";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import type { Via } from "../../../db/schema/activity";
import type { ApprovalStatus } from "../../../db/schema/approvals";
import { ago, durationOf } from "../../../server/time";
import { ToolboxTile } from "../../../services/toolbox-tile";
import { deedOf, wordsOf } from "../../../services/words";
import { AgentPlace } from "../../agent-place";
import { Name, Untrusted } from "../../untrusted";
import { DelegatedBy } from "../approvals/delegation";
import styles from "./call-row.module.css";

export type Call = Awaited<ReturnType<typeof listCalls>>[number];

const VIA: Record<Via, { label: string; icon: string }> = {
  cli: { label: "CLI", icon: "terminal" },
  mcp: { label: "MCP", icon: "link" },
};

/** What came of a call that needed the owner's approval. */
const ASKED: Record<ApprovalStatus, string> = {
  waiting: "Waits for your approval",
  denied: "You denied",
  expired: "Ran out of time",
  cancelled: "Couldn't run any more",
  running: "You approved, and it's running",
  done: "You approved",
  unknown: "You approved, and it may have run",
};

/** Of an error or of what it was called with, before the rest is folded. */
const SHOWN_CHARACTERS = 160;
/** Up to here all of it is there. A few more characters aren't worth a press. */
const UNFOLDED_CHARACTERS = 240;

const Text = ({ text }: { text: string }) => (
  <Untrusted
    text={text}
    shown={
      text.length > UNFOLDED_CHARACTERS ? SHOWN_CHARACTERS : UNFOLDED_CHARACTERS
    }
  />
);

/** "Repo: example/app, Number: 12". What was private is only a length in the log. */
const describeInput = (input: unknown): string =>
  Object.entries(Object(input))
    .filter(([name]) => name !== "confirm")
    .map(([name, value]) => `${wordsOf(name)}: ${value}`)
    .join(", ");

/** The stored call can have private inputs. Use only its tool name as the label. */
function answeredItem({ context, itemId }: DelegatedAnswer) {
  const snapshot = Object(context && JSON.parse(context));
  const spec = itemId.includes("/");
  const label: unknown = spec
    ? Object(snapshot.spec).path
    : snapshot.kind === "tool-call"
      ? Object(snapshot.call).tool
      : snapshot.summary;
  const address =
    typeof snapshot.link === "string" ? URL.parse(snapshot.link) : null;
  const href = spec
    ? address?.pathname.startsWith("/specs/")
      ? address.pathname
      : undefined
    : `/approvals/${itemId}`;
  return { href, text: typeof label === "string" && label ? label : itemId };
}

/** Who did what, which way it came in, and how it went. */
export async function CallRow({
  call,
  answered,
  delegated,
}: {
  call: Call;
  answered?: DelegatedAnswer | undefined;
  delegated?: DelegatedAnswer | undefined;
}) {
  const { via, approvalId, approval, createdAt, errorCode, errorMessage } =
    call;
  const at = answered?.answeredAt ?? createdAt;
  const asked = errorCode === "approval_required" ? approval : null;
  const failure = asked ? null : errorMessage;
  const isUnfinished = errorCode === "unfinished";
  const target = answered && answeredItem(answered);
  const { toolbox, tool } = (await findShownTool(call.tool)) ?? {};
  // Which one was read says little, and which one was changed says it all.
  const given = tool && tool.effect !== "read" ? describeInput(call.input) : "";
  const deed = answered
    ? { verb: "answer", past: "answered", what: "for you" }
    : toolbox
      ? tool?.fromApi
        ? { verb: "call", past: "called", what: tool.title }
        : deedOf(toolbox.service, call.tool)
      : { verb: "call", past: "called", what: "an unknown tool" };
  return (
    <ListRow
      {...(target?.href
        ? { href: target.href }
        : asked === "waiting" && { href: `/approvals/${approvalId}` })}
      lead={
        toolbox ? (
          <ToolboxTile service={toolbox.service} size={32} />
        ) : (
          <AppIconTile name="Unknown" icon="activity" size={32} />
        )
      }
      title={
        <span className={styles.line}>
          {/* The owner's own call says so. So every name that stands alone is an agent's, also one that's called like a machine. */}
          {call.machine === null ? (
            <Name text={answered?.agentName ?? call.agent ?? ""} />
          ) : (
            <>
              <span className="own-says">You, on</span>{" "}
              <Name text={call.machine} />
            </>
          )}{" "}
          <span className="ls-trunc">
            <span className="ls-muted">
              {asked
                ? `asked to ${deed.verb}`
                : failure === null
                  ? tool?.onCallingMachine
                    ? `was allowed to ${deed.verb}`
                    : deed.past
                  : `tried to ${deed.verb}`}
            </span>{" "}
            {deed.what}
          </span>
        </span>
      }
      subtitle={
        <span className={styles.notes}>
          <span className={styles.line}>
            {call.agentReturnsTo !== null && (
              <>
                <AgentPlace
                  text={answered?.agentPlace ?? call.agentReturnsTo}
                />{" "}
              </>
            )}
            {via && <Badge icon={VIA[via].icon}>{VIA[via].label}</Badge>}
            {asked && (
              <span className="ls-trunc">
                {delegated ? <DelegatedBy answer={delegated} /> : ASKED[asked]}
              </span>
            )}
            {!asked && approval && (
              <span className="ls-trunc">
                {delegated ? (
                  <DelegatedBy answer={delegated} />
                ) : (
                  "You approved"
                )}
              </span>
            )}
            {!asked && failure === null && durationOf(call.durationMs)}
          </span>
          {!toolbox && <Untrusted text={call.tool} />}
          {answered ? (
            <>
              {target && <Text text={target.text} />}
              <Text text={answered.answer} />
            </>
          ) : (
            given && <Text text={given} />
          )}
          {failure !== null && (
            <span className={styles.failure}>
              {isUnfinished ? NO_END : <Text text={failure} />}
            </span>
          )}
        </span>
      }
      trail={
        <>
          {failure !== null && (
            <StatusIndicator tone={isUnfinished ? "warning" : "danger"}>
              {isUnfinished ? "No end yet" : "Failed"}
            </StatusIndicator>
          )}
          <time
            className="ls-time"
            dateTime={at.toISOString()}
            title={at.toUTCString()}
          >
            {ago(at)}
          </time>
        </>
      }
    />
  );
}
