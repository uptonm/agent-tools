import { ToolError } from "@agent-tools/internal";
import { getNewestRelease } from "../../hosted-app";
import { runAsRoot } from "../as-root/start";
import { checkMayReplace, lookAtPresent } from "../look/present";
import { checkUser } from "../look/system";
import { commandFor } from "../names";
import type { Report } from "../report";
import { getLogin } from "./ask";
import { EXIT } from "./exit";

/** Brings the service's CLI to the newest release. The user's own CLI has `agent-tools upgrade`. */
export async function upgrade(report: Report): Promise<number> {
  await checkUser();
  const login = await getLogin();
  const [{ cli, cliWriters, release }, newest] = await Promise.all([
    lookAtPresent(),
    getNewestRelease(login),
  ]);
  if (cli === "missing") {
    throw new ToolError(
      "not_found",
      `Home Connection isn't on this machine. Run: ${commandFor("install")}`,
    );
  }
  // Then root says who can change it.
  if (!cliWriters) checkMayReplace(cli, release);
  if (release && release >= newest) {
    const text = `Already up to date: v${release}.`;
    report({ event: "result", result: "nothing-changed", text });
    return EXIT.works;
  }
  if (!(await runAsRoot({ action: "upgrade", login }, report))) {
    return EXIT.failed;
  }
  const text = `Upgraded to v${newest}.`;
  report({ event: "result", result: "done", text });
  return EXIT.works;
}
