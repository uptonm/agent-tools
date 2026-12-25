import type { ToolContext } from "@agent-tools/internal";
import type { z } from "zod";
import { connect, connectAs } from "./connect";
import { readMachine } from "./operations/machine";
import { readChoices } from "./operations/models";
import { listProjects } from "./operations/projects";
import { readResult } from "./operations/result";
import { type Message, sendMessage, stopThread } from "./operations/send";
import { findStarted, type NewThread, startThread } from "./operations/start";
import { readThread } from "./operations/thread";

// What the hosted app itself does in T3 Code, with the owner's own sign-in.
// None of it is a tool. That sign-in reads every thread there and starts
// agents on the owner's machine, so an agent must never get to use it. Who may
// see or start what is for whoever calls this.

export { readSignInId as t3CodeSignInId } from "./connect";
export { LEVEL_NAMES, type Level } from "./levels";
export type { NoCredits } from "./operations/failure";
export type { Choices, Model, Provider } from "./operations/models";
export type { Project } from "./operations/projects";
export { addedText } from "./operations/result";
export type { Message, Sent } from "./operations/send";
export {
  type Choice,
  checkText,
  type NewThread,
  type StartedThread,
} from "./operations/start";
export type { Thread, ThreadState } from "./operations/thread";
export { NotSure } from "./refusals";
export { threadLink as t3CodeLink } from "./shown";

export const t3CodeMachine = async (context: ToolContext) =>
  readMachine(await connect(context));

export const t3CodeChoices = async (context: ToolContext, search?: string) =>
  readChoices(await connect(context), search);

export const t3CodeProjects = async (context: ToolContext) =>
  listProjects(await connect(context));

export const t3CodeThread = async (context: ToolContext, id: string) =>
  readThread(await connect(context), id);

export const t3CodeResult = async <Schema extends z.ZodType>(
  context: ToolContext,
  run: { threadId: string; run: string },
  schema: Schema,
) => readResult(await connect(context), run, schema);

// These change something. Each throws `NotSure` when it may have been done. After
// any other error, nothing was started or written. `signInId` is the one that
// it was saved with.

export const t3CodeStart = async (
  context: ToolContext,
  { signInId, ...start }: NewThread & { signInId: string },
) => startThread(await connectAs(signInId, context), start);

/** Looks whether a start that got lost has a thread. Starts nothing. */
export const t3CodeFindStarted = async (
  context: ToolContext,
  { signInId, requestId }: { signInId: string; requestId: string },
) => findStarted(await connectAs(signInId, context), requestId);

export const t3CodeSend = async (
  context: ToolContext,
  { signInId, ...message }: Message & { signInId: string },
) => sendMessage(await connectAs(signInId, context), message);

export const t3CodeStop = async (
  context: ToolContext,
  stop: { requestId: string; threadId: string },
) => stopThread(await connect(context), stop);
