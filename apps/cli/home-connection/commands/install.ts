import { ToolError } from "@agent-tools/internal";
import { getNewestRelease } from "../../hosted-app";
import { release } from "../../version";
import { runAsRoot } from "../as-root/start";
import type { Finding } from "../events";
import { lookAround } from "../look";
import { judgePresent } from "../look/conflicts";
import { isHere } from "../look/hosted";
import { checkUser } from "../look/system";
import { commandFor } from "../names";
import { describePlan, planOf } from "../plan";
import type { Report } from "../report";
import { getLogin, isAgreed } from "./ask";
import { awaitOnline } from "./await-online";
import { EXIT } from "./exit";

export interface InstallFlags {
  yes?: boolean | undefined;
  "dry-run"?: boolean | undefined;
  "use-existing"?: boolean | undefined;
  json?: boolean | undefined;
}

/** Sets Home Connection up on this machine, or repairs it. Returns the exit code. */
export async function install(
  flags: InstallFlags,
  report: Report,
): Promise<number> {
  await checkUser();
  const login = await getLogin();
  report({ event: "looking" });
  const { present, hosted, findings } = await lookAround(login);
  const isOnline =
    "status" in hosted &&
    hosted.status.state === "online" &&
    isHere(hosted.status.machine, present.record);
  const steps = planOf(present, isOnline);
  const mayUseExisting = flags["use-existing"] === true;
  // Nothing to do, so it doesn't matter who made it.
  const judged = judgePresent(present, mayUseExisting || steps.length === 0);
  const all: Finding[] = [
    ...findings,
    ...[...judged].map((each) => ({
      ...({ event: "found", about: "installation" } as const),
      ...each,
    })),
  ];
  for (const finding of all) report(finding);
  if (all.some(({ state }) => state === "problem")) {
    report({
      event: "result",
      result: "nothing-changed",
      text: "\nNothing was changed. Solve what's marked as a problem first.",
    });
    return EXIT.failed;
  }
  if (steps.length === 0) {
    report({
      event: "result",
      result: "online",
      text: "\nHome Connection is online. There's nothing to do.",
    });
    return EXIT.works;
  }

  if (steps.includes("cli")) await checkIsNewest(await getNewestRelease(login));
  report(describePlan(steps, release ?? 0));
  if (flags["dry-run"]) {
    report({
      event: "result",
      result: "nothing-changed",
      text: "\nThat was the plan. Nothing was changed.",
    });
    return EXIT.works;
  }
  if (!isAgreed(flags, report)) return EXIT.failed;

  const job = { action: "install", login, mayUseExisting } as const;
  let isLedOn = false;
  const isDone = await runAsRoot(job, (event) => {
    isLedOn ||= event.event === "approve";
    report(event);
  });
  if (!isDone) {
    report({
      event: "result",
      result: "nothing-changed",
      text: `\nWhat's done stays. To go on from here, run this again:\n  ${commandFor("install")}`,
    });
    return EXIT.failed;
  }
  return awaitOnline(login, report, isLedOn);
}

/** What it installs is a copy of itself. */
function checkIsNewest(newest: number): void {
  if (!release) {
    throw new ToolError(
      "invalid_input",
      "This CLI was built by hand, and only a release can be installed. Nothing was changed.",
    );
  }
  if (newest > release) {
    throw new ToolError(
      "invalid_input",
      `v${newest} is out, and this is v${release}. Nothing was changed. Run this first: agent-tools upgrade`,
    );
  }
}
