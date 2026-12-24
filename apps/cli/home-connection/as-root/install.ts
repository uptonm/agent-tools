import { ToolError } from "@agent-tools/internal";
import type { RootEvent, Step } from "../events";
import { judgePresent } from "../look/conflicts";
import { lookAtPresent } from "../look/present";
import { planOf } from "../plan";
import { reportFailure } from "./emit";
import type { Job } from "./job";
import { makeCli } from "./steps/cli";
import { makeCloudflared } from "./steps/cloudflared";
import { makeUnit, startService } from "./steps/service";
import { signIn } from "./steps/sign-in";
import { makeUser } from "./steps/user";
import { toItsEnd } from "./stop";

/** What the user reads for a step that failed. */
const NAMES: { [step in Step]: string } = {
  cli: "agent-tools",
  user: "The user",
  cloudflared: "cloudflared",
  unit: "The service",
  "sign-in": "The sign-in",
  start: "The start of the service",
};

/** Makes what's missing, one step after the other. Stops at the first that fails. */
export async function install(
  { login, mayUseExisting }: Extract<Job, { action: "install" }>,
  emit: (event: RootEvent) => void,
): Promise<void> {
  // Looked at again: something may have changed since the user agreed.
  const present = await lookAtPresent();
  for (const { state, text, fix } of judgePresent(present, mayUseExisting)) {
    if (state !== "problem") continue;
    throw new ToolError("invalid_input", [text, fix].join("\n"));
  }
  const makers: { [step in Step]: () => Promise<string> } = {
    cli: () => toItsEnd(() => makeCli(login)),
    user: () => toItsEnd(makeUser),
    cloudflared: () => toItsEnd(makeCloudflared),
    unit: () => toItsEnd(makeUnit),
    // These two mostly wait.
    "sign-in": () => signIn(login.app, emit),
    start: startService,
  };
  for (const step of planOf(present, false)) {
    const worked = await reportFailure(NAMES[step], async () =>
      emit({ event: "done", step, text: await makers[step]() }),
    );
    if (!worked) return;
  }
}
