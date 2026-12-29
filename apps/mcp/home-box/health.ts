import { findHomeBox } from "../db/home-box";
import {
  homeBoxesDueForHealthCheck,
  nextHomeBoxHealthCheck,
  recordHomeBoxHealth,
} from "../db/home-box-health";
import { note } from "../server/note";
import { ask } from "./send";

type Box = NonNullable<Awaited<ReturnType<typeof findHomeBox>>>;

/** Measures the authenticated hello, including the trip through the tunnel. */
export async function probeHomeBox(box: Box) {
  const at = Date.now();
  const start = performance.now();
  const sent = box.machine.revokedAt
    ? ({ problem: "revoked" } as const)
    : await ask(box, { kind: "hello" });
  return {
    sent,
    at,
    roundTrip: "reply" in sent ? Math.round(performance.now() - start) : null,
  };
}

export async function observeHomeBox(userId: string, box: Box) {
  const probe = await probeHomeBox(box);
  const { sent, at } = probe;
  const online = "reply" in sent;
  let health = box.health;
  const beforeFirstOpening =
    box.isOurTunnel &&
    !box.lastSeenAt &&
    "problem" in sent &&
    (sent.problem === "tunnel" || sent.problem === "no-answer");
  if (!box.machine.revokedAt && !beforeFirstOpening) {
    await note("Home Connection availability", async () => {
      health = await recordHomeBoxHealth(userId, box.revision, at, online);
    });
  }
  return { ...probe, health };
}

/** Uses the existing clock's wake-up budget, and leaves the rest due if a batch fills. */
export const homeBoxHealthJob = {
  name: "home-connection-health",
  isOurs: true,
  due: nextHomeBoxHealthCheck,
  async run(now: Date) {
    const due = await homeBoxesDueForHealthCheck(now, 20);
    await Promise.all(
      due.map(async ({ userId }) => {
        // The locked write reads the current history. The probe needs no chart.
        const box = await findHomeBox(userId, "call");
        if (box) await observeHomeBox(userId, box);
      }),
    );
  },
};
