import type { Caller } from "../call-tool";
import { findMachine } from "../db/machines";

function bearerOf(request: Request): string | undefined {
  return request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
}

export const signedOut = () => new Response("Signed out", { status: 401 });

/** Which machine is calling, or undefined to refuse. Checked on every call, so revoking is instant. */
export async function resolveCaller(
  request: Request,
): Promise<Caller | undefined> {
  const token = bearerOf(request);
  const machine = token && (await findMachine(token));
  return machine
    ? { userId: machine.userId, machineId: machine.id }
    : undefined;
}
