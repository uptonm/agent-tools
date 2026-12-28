import { type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { isStopped, mayCall } from "../access/may-call";
import { offersAlwaysAllow } from "../access/permissions";
import { asLines } from "../approvals/as-lines";
import { answerDelegatedRequest } from "../approvals/decide";
import { DELEGATED_ANSWER_TOOL } from "../approvals/delegation";
import type { Description } from "../approvals/describe-call";
import { findShownTool } from "../calls/run-tool";
import { findAgent, findAgentWithName, holdPermissions } from "../db/agents";
import { recordDelegation, type SaveDelegation } from "../db/approval-answers";
import { readRequest } from "../db/approvals";
import { answer, type Said } from "../decisions/decide";
import {
  askedByAgent,
  delegatedChoices,
  findRecorded,
  type LookedUp,
} from "../decisions/look";
import { QUEUE_CONTROLS } from "../queue/tool-names";
import { accept } from "../repo-texts/read";
import { specsOf } from "../repo-texts/specs";
import { refreshUnaccepted } from "../repo-texts/unaccepted";
import {
  approvalToAnswer,
  describeApproval,
  describedApproval,
} from "./for-agents";

export interface AnswerInput {
  readonly id: string;
  readonly seen: string;
  readonly decision: "yes" | "no" | "always-allow" | "choice" | "answer";
  readonly text?: string | undefined;
}

const notGranted = () =>
  new ToolError(
    "not_allowed",
    "The owner hasn't authorized this agent to answer approvals.",
  );

const self = () =>
  new ToolError("not_allowed", "You can't answer a request you made yourself.");

const changed = () =>
  new ToolError(
    "invalid_input",
    "This item changed, was already decided, or is no longer waiting. Read it again before answering.",
  );

const notOffered = () =>
  new ToolError("invalid_input", "That answer isn't offered for this item.");

type Item = NonNullable<Awaited<ReturnType<typeof approvalToAnswer>>>;

async function readExact(userId: string, input: AnswerInput, agentId: string) {
  const found = await approvalToAnswer(userId, input.id);
  if (!found?.seen) return noLongerWaiting(userId, input.id);
  await checkAsker(found, agentId);
  if (found.source === "decision" && found.seen !== input.seen) throw changed();
  const item = checkedAnswer(found, input);
  if ((item.source !== "call" || item.denies) && found.seen !== input.seen) {
    throw changed();
  }
  return item;
}

async function noLongerWaiting(userId: string, id: string): Promise<never> {
  const retired =
    z.uuid().safeParse(id).success &&
    (await findRecorded(userId, id, ["start-plan"], "withdrawn"));
  if (retired && !retired.ending?.withdrawal?.supersededBy)
    throw new ToolError("invalid_input", "Already withdrawn.");
  throw changed();
}
async function checkAsker(item: Item, agentId: string) {
  if (item.source === "call") {
    if (item.request.agentId === agentId) throw self();
    // An agent cannot approve this tool itself, including upgrading its grants.
    if (
      item.allowed.tool.mostIs === "ask" ||
      QUEUE_CONTROLS.includes(item.request.tool)
    ) {
      throw new ToolError(
        "not_allowed",
        "Only the owner can decide this request.",
      );
    }
    if (item.request.tool === DELEGATED_ANSWER_TOOL) {
      throw new ToolError(
        "not_allowed",
        "Only the owner can decide a request to answer approvals.",
      );
    }
    return;
  }
  if (item.source === "decision" && !item.decision.isUnreadable) {
    if (await askedByAgent(item.decision, agentId)) throw self();
    if (item.decision.kind === "start-plan" && !item.decision.askedBy) {
      throw new ToolError(
        "not_allowed",
        "This plan's requester wasn't recorded. Only the owner can answer it.",
      );
    }
  }
}

const BUTTONS = {
  yes: "Yes",
  no: "No",
  "always-allow": "Always allow",
  choice: "Choose",
  answer: "Answer",
};

function textOf(input: AnswerInput) {
  const { decision, text } = input;
  if ((decision === "answer" || decision === "choice") && !text?.trim()) {
    throw new ToolError(
      "invalid_input",
      "Supply the exact answer or choice ID in text.",
    );
  }
  if (
    text !== undefined &&
    (decision === "yes" || decision === "always-allow")
  ) {
    throw notOffered();
  }
  return text;
}

/** The owner sees what an agent on Ask proposes to answer, with the exact item. */
export async function previewAnswer(
  input: AnswerInput,
  { userId, calledBy }: ToolContext,
) {
  if (!calledBy || !("agentId" in calledBy)) throw notGranted();
  const item = await readExact(userId, input, calledBy.agentId);
  const exact = { ...item.exact };
  if (item.source === "call" && !item.denies) {
    const current = await describeApproval(item);
    if (current.seen !== input.seen) throw changed();
    Object.assign(exact, current.shown);
  }
  return asLines({
    decision: BUTTONS[input.decision],
    text: item.text,
    item: exact,
  });
}

function decisionPress(
  current: LookedUp,
  input: AnswerInput,
  text: string | undefined,
): Said {
  const offered = delegatedChoices(current);
  if (input.decision === "always-allow" || !offered[input.decision]) {
    throw notOffered();
  }
  switch (input.decision) {
    case "yes":
      return { answer: "yes" };
    case "no":
      if (text !== undefined && (!offered.reason || !text.trim())) {
        throw notOffered();
      }
      return { answer: "no", why: text };
    case "answer":
      return { answer: "no", why: text };
    case "choice": {
      const choice = current.shown?.choices?.find(
        ({ value }) => value === text,
      );
      if (!choice) throw notOffered();
      return { answer: "choice", choice: choice.value };
    }
  }
}

/** Preview and execution each check the same offers against the current item. */
function checkedAnswer(item: Item, input: AnswerInput) {
  const text = textOf(input);
  const { decision } = input;
  if (item.source === "call") {
    const { question } = item.request;
    const choice = question?.choices.find(({ value }) => value === text);
    if (
      decision === "answer" ||
      (decision === "choice" && !choice) ||
      (decision === "no" && text !== undefined)
    ) {
      throw notOffered();
    }
    if (question && decision !== "no" && !choice) {
      throw new ToolError(
        "invalid_input",
        "Use one of the service's offered answers.",
      );
    }
    if (decision === "always-allow") {
      const { caller, toolbox, tool } = item.allowed;
      const setting =
        mayCall(caller, toolbox, tool) === "ask" ? "ask" : undefined;
      if (!offersAlwaysAllow(setting, tool)) {
        throw new ToolError(
          "invalid_input",
          "Always allow is no longer offered.",
        );
      }
    }
    return {
      ...item,
      selected: decision,
      choice,
      text,
      denies: decision === "no" || choice?.isNo === true,
    };
  }
  if (item.source === "spec") {
    if (decision !== "yes") throw notOffered();
    return { ...item, text };
  }
  const current = item.decision;
  if (current.isUnreadable || current.seen === undefined) throw changed();
  return {
    ...item,
    text,
    decisionSeen: current.seen,
    pressed: decisionPress(current, input, text),
    current,
  };
}

/** An agent stands in for the owner only here, with its own identity and a
 * grant checked again in the transaction that saves the answer. */
export async function answerForOwner(input: AnswerInput, context: ToolContext) {
  const { userId, calledBy, execution } = context;
  if (!calledBy || !("agentId" in calledBy) || !execution) throw notGranted();
  const { agentId } = calledBy;
  const { activityId, approvedRequest } = execution;
  const [found, agent, approved] = await Promise.all([
    findShownTool(DELEGATED_ANSWER_TOOL),
    findAgentWithName(userId, agentId),
    approvedRequest ? readRequest(userId, approvedRequest) : undefined,
  ]);
  if (!found || !agent || isStopped(agent)) throw notGranted();
  const saved = Object(approved?.input);
  const ownerApproved =
    approved?.status === "running" &&
    approved.agentId === agentId &&
    approved.tool === DELEGATED_ANSWER_TOOL &&
    saved.id === input.id &&
    saved.seen === input.seen &&
    saved.decision === input.decision &&
    saved.text === input.text;
  const permitted = (access: Parameters<typeof mayCall>[0]) => {
    const verdict = mayCall(access, found.toolbox, found.tool);
    return verdict === "run" || (verdict === "ask" && ownerApproved);
  };
  if (!permitted(agent)) throw notGranted();
  let item = await readExact(userId, input, agentId);
  if (item.source === "spec") {
    await refreshUnaccepted(userId, item.spec.repoId);
    item = await readExact(userId, input, agentId);
  }
  const { decision } = input;
  const { id } = item.exact;
  const { text } = item;
  const audit =
    (answer: string, shown?: Omit<Description, "seen">): SaveDelegation =>
    async (transaction) => {
      // Choice labels can repeat. Keep the exact selection with the snapshot.
      const exact = JSON.stringify({
        ...item.exact,
        ...shown,
        ...(decision === "choice" && { selectedChoice: text }),
      });
      const permissions = await holdPermissions(transaction, userId, agentId);
      if (
        !permissions ||
        !permitted({ kind: "agent", isWaiting: false, permissions }) ||
        (await findAgent(userId, agentId))?.isPaused !== false
      ) {
        throw notGranted();
      }
      await recordDelegation(
        transaction,
        {
          userId,
          activityId,
          agentId,
          itemId: id,
        },
        {
          agentName: agent.name,
          agentPlace: agent.returnsTo,
          answer,
          context: exact,
        },
      );
    };

  if (item.source === "call") {
    const { request, choice, selected } = item;
    if (
      !ownerApproved &&
      (selected === "always-allow" ||
        (selected === "choice" && choice?.isLasting && !choice.isNo))
    ) {
      throw new ToolError(
        "not_allowed",
        "The owner must approve this specific lasting grant. Choose an offered one-time answer, or let the owner decide in Approvals.",
      );
    }
    const { status } = await answerDelegatedRequest(
      request,
      selected,
      choice,
      (description) => describedApproval(item, description).seen === input.seen,
      (description) =>
        audit(
          choice?.label ?? BUTTONS[selected],
          description && describedApproval(item, description).shown,
        ),
      activityId,
    );
    if (status === "changed") throw changed();
    if (status === "paused") throw notGranted();
    return { id, status };
  }

  if (item.source === "spec") {
    const { spec } = item;
    if (spec.repo.problem || spec.repo.skippedAt) {
      throw new ToolError(
        "upstream",
        "The spec can't be checked against its repo right now.",
      );
    }
    if (
      !(await accept(specsOf(userId), spec.place, spec.blob, {
        previous: spec.approvedBlob,
        commit: spec.changedIn,
        save: audit("Accept"),
      }))
    )
      throw changed();
    return { id, status: "done" };
  }

  const { current, pressed, decisionSeen } = item;
  const choice = current.shown?.choices?.find(({ value }) => value === text);
  const exactAnswer =
    decision === "answer"
      ? text
      : pressed.answer === "choice"
        ? (choice?.words ?? choice?.label ?? text)
        : text !== undefined
          ? `${BUTTONS[decision]}\n${text}`
          : BUTTONS[decision];
  const status = await answer(
    userId,
    id,
    decisionSeen,
    pressed,
    audit(exactAnswer ?? BUTTONS[decision]),
  );
  if (status === "changed" || status === "gone" || status === "withdrawn")
    return noLongerWaiting(userId, id);
  if (status === "stuck") await checkAsker(item, agentId);
  return { id, status };
}
