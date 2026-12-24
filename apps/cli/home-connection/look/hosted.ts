import { hostname } from "node:os";
import { type HomeBoxStatus, ToolError } from "@agent-tools/internal";
import { machineName } from "../names";
import type { Record } from "../record";

export type HostedAnswer = { status: HomeBoxStatus } | { error: ToolError };

/** What the hosted app says, or why it can't. */
export async function attempt(
  ask: () => Promise<HomeBoxStatus>,
): Promise<HostedAnswer> {
  try {
    return { status: await ask() };
  } catch (error) {
    if (error instanceof ToolError) return { error };
    throw error;
  }
}

/** Whether the machine that the owner chose on the page is this one. */
export function isHere(
  machine: { id: string; name: string },
  record: Record | undefined,
): boolean {
  if (record?.machine) return machine.id === record.machine.id;
  // The way by hand signs it in with the bare name.
  return [hostname(), machineName()].includes(machine.name);
}
