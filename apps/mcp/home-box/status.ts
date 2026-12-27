import type { HomeBoxStatus } from "@agent-tools/internal";
import { findHomeBox } from "../db/home-box";
import { readSetup } from "../db/home-box-setups";
import { observeHomeBox } from "./health";
import { EXPLANATIONS, type Problem } from "./problems";
import { isOutdated } from "./request";
import { waitingIn } from "./setup/lock";
import { findUsableMachine } from "./setup/plan";

type Status = HomeBoxStatus extends infer Each
  ? Each extends unknown
    ? Omit<Each, "you">
    : never
  : never;

/** Asks the machine at home whether it's there. */
export async function homeBoxStatus(userId: string): Promise<Status> {
  const box = await findHomeBox(userId);
  if (!box) {
    const waiting = waitingIn(await readSetup(userId));
    const machine =
      waiting && (await findUsableMachine(userId, waiting.machineId));
    if (!machine) return { state: "not-set-up" };
    return {
      state: "unlocked",
      machine: { id: machine.id, name: machine.name },
    };
  }
  const { id, name, revokedAt } = box.machine;
  const machine = { id, name };
  const offline = (problem: Problem): Status => ({
    ...{ state: "offline", machine },
    message: EXPLANATIONS[problem].message,
  });
  if (revokedAt) return offline("revoked");
  const { sent } = await observeHomeBox(userId, box);
  if ("problem" in sent) return offline(sent.problem);
  return { state: "online", machine, isOutdated: isOutdated(sent.reply.code) };
}
