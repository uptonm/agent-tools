import { readLogin } from "../../saved-login";
import { runAsRoot } from "../as-root/start";
import { lookAtPresent } from "../look/present";
import { checkUser } from "../look/system";
import { pageOf } from "../names";
import { nameOnPages } from "../record";
import { describeRemoval, planRemoval } from "../removal";
import type { Report } from "../report";
import { isAgreed } from "./ask";
import { EXIT } from "./exit";

/** What no command on this machine can take away. `revoked` is the machine whose sign-in is gone. */
const elsewhere = (app: string | undefined, revoked: string | undefined) => `
What install made is gone from this machine. Some things are elsewhere:
  ${app ? pageOf(app) : "The Home Connection page"}
      Select Remove Home Connection. Local tools stop working then.
  https://dash.cloudflare.com
      The tunnel, its DNS record, the Access application and the service token
      stay there. Their names start with agent-tools-home-. Delete them there,
      or leave them: the next setup on the page deletes them first.${
        revoked
          ? `\n  ${app ? new URL("/machines", app) : "The Machines page"}\n      Revoke ${revoked}.`
          : ""
      }`;

/** Takes away what `install` made, and nothing else. */
export async function uninstall(
  flags: { yes?: boolean | undefined; json?: boolean | undefined },
  report: Report,
): Promise<number> {
  await checkUser();
  // Only for the links at the end, so it also works on a machine that's signed out.
  const app = (await readLogin())?.app;
  const present = await lookAtPresent();
  if (!present.record) {
    const text =
      present.cli === "missing" && present.user === "missing"
        ? "Home Connection isn't on this machine."
        : "install didn't make the Home Connection on this machine, so this doesn't take it away.";
    report({ event: "result", result: "nothing-changed", text });
    return EXIT.works;
  }
  report(describeRemoval(planRemoval(present)));
  if (!isAgreed(flags, report)) return EXIT.failed;
  if (!(await runAsRoot({ action: "uninstall" }, report))) {
    const text = "\nThe rest is still there. To go on, run this again.";
    report({ event: "result", result: "nothing-changed", text });
    return EXIT.failed;
  }
  // A user that stays keeps its sign-in.
  const revoked =
    present.user === "ours" ? nameOnPages(present.record) : undefined;
  report({ event: "result", result: "done", text: elsewhere(app, revoked) });
  return EXIT.works;
}
