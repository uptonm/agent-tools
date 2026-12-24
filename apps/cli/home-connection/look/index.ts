import { getClockLead, getHomeConnection } from "../../hosted-app";
import type { SavedLogin } from "../../saved-login";
import type { Finding } from "../events";
import { findClock } from "./clock";
import { attempt, type HostedAnswer } from "./hosted";
import { findPort } from "./port";
import { lookAtPresent } from "./present";
import { findSystem } from "./system";

/** Looks at everything at once, and changes nothing. */
export async function lookAround(login: SavedLogin) {
  const [present, clockLead, hosted, system] = await Promise.all([
    lookAtPresent(),
    getClockLead(login.app),
    attempt(() => getHomeConnection(login)),
    findSystem(),
  ]);
  const findings: Finding[] = [
    system,
    await findClock(clockLead),
    await findPort(present.account?.uid),
    describeApp(login.app, hosted),
  ];
  return { present, hosted, findings };
}

function describeApp(app: string, answer: HostedAnswer): Finding {
  const found = { event: "found", about: "app" } as const;
  return "error" in answer
    ? {
        ...{ ...found, state: "problem", text: answer.error.message },
        fix: "This machine needs the internet, and a clock that is right.",
      }
    : { ...found, state: "ok", text: `${app} answers` };
}
