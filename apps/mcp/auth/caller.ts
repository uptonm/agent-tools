import { findMachine } from "../db/machines";
import type { Levels } from "../may-call";

/** Has no limits. */
export interface MachineCaller {
  readonly kind: "machine";
  readonly userId: string;
  readonly machineId: string;
}

/** Read again for every request, so a changed level or a disconnect counts at once. */
export interface AgentCaller {
  readonly kind: "agent";
  readonly userId: string;
  readonly agentId: string;
  readonly levels: Levels;
}

export type Caller = MachineCaller | AgentCaller;

function bearerOf(request: Request): string | undefined {
  return request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
}

export const signedOut = () => new Response("Signed out", { status: 401 });

/** Which machine is calling, or undefined to refuse. Checked on every call, so revoking is instant. */
export async function resolveMachine(
  request: Request,
): Promise<MachineCaller | undefined> {
  const token = bearerOf(request);
  const machine = token && (await findMachine(token));
  return machine
    ? { kind: "machine", userId: machine.userId, machineId: machine.id }
    : undefined;
}
