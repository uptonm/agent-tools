import type { ToolContext } from "@agent-tools/internal";
import { connect } from "./connect";
import { readMachine } from "./operations/machine";
import { readChoices } from "./operations/models";
import { listProjects } from "./operations/projects";
import { readThread } from "./operations/thread";

// What the hosted app itself does in T3 Code, with the owner's own sign-in.
// None of it is a tool. That sign-in reads every thread there and starts
// agents on the owner's machine, so an agent must never get to use it. Who may
// see or start what is for whoever calls this.

export { LEVEL_NAMES, type Level } from "./levels";
export type { Choices, Model, Provider } from "./operations/models";
export type { Project } from "./operations/projects";
export type { Thread, ThreadState } from "./operations/thread";

export const t3CodeMachine = async (context: ToolContext) =>
  readMachine(await connect(context));

export const t3CodeChoices = async (context: ToolContext, search?: string) =>
  readChoices(await connect(context), search);

export const t3CodeProjects = async (context: ToolContext) =>
  listProjects(await connect(context));

export const t3CodeThread = async (context: ToolContext, id: string) =>
  readThread(await connect(context), id);
