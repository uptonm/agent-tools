import { getNewestRelease } from "../../hosted-app";
import type { Finding } from "../events";
import { lookAround } from "../look";
import { type HostedAnswer, isHere } from "../look/hosted";
import type { Present } from "../look/present";
import { CLI_FILE, commandFor, pageOf, USER } from "../names";
import { nameOnPages } from "../record";
import type { Report } from "../report";
import { getLogin } from "./ask";
import { EXIT } from "./exit";

type Judged = Omit<Finding, "event">;

const INSTALL = `Run: ${commandFor("install")}`;
const UPGRADE = `Run: ${commandFor("upgrade")}`;

function judgeCli(
  { cli, release }: Present,
  newest: number | undefined,
): Judged {
  const about = "cli";
  if (cli === "missing") {
    return {
      about,
      state: "problem",
      text: `${CLI_FILE} is missing`,
      fix: INSTALL,
    };
  }
  if (!release) {
    const text = `${CLI_FILE} doesn't say which release it is`;
    return { about, state: "note", text };
  }
  const isOld = newest !== undefined && newest > release;
  return isOld
    ? {
        about,
        state: "note",
        text: `agent-tools v${release}, and v${newest} is out`,
        fix: UPGRADE,
      }
    : { about, state: "ok", text: `agent-tools v${release}` };
}

function judgeMachine(present: Present, newest: number | undefined): Judged[] {
  const { cloudflared, service, user } = present;
  const judge = (
    about: string,
    isFine: boolean,
    good: string,
    bad: string,
    fix = INSTALL,
  ): Judged =>
    isFine
      ? { about, state: "ok", text: good }
      : { about, state: "problem", text: bad, fix };
  return [
    judgeCli(present, newest),
    judge(
      "user",
      user !== "missing",
      `The user ${USER}`,
      `There's no user ${USER}`,
    ),
    judge(
      "cloudflared",
      cloudflared !== undefined,
      "cloudflared is installed",
      "cloudflared isn't installed",
    ),
    judge(
      "service",
      service.isActive,
      "The service runs",
      "The service isn't running",
      `To see why, run: ${commandFor("logs")}\nTo repair it, run: ${commandFor("install")}`,
    ),
    judge(
      "start",
      service.isEnabled,
      "It starts with the machine",
      "It doesn't start with the machine",
    ),
  ];
}

/** Whether the hosted app reaches this machine, and which part of the way is missing. */
function judgeWay(app: string, answer: HostedAnswer, present: Present): Judged {
  const about = "online";
  if ("error" in answer) {
    return { about, state: "problem", text: answer.error.message };
  }
  const { status } = answer;
  const choose = `Open ${pageOf(app, present.record?.machine?.id)}`;
  if (
    status.state === "not-set-up" ||
    !isHere(status.machine, present.record)
  ) {
    const text =
      status.state === "not-set-up"
        ? "It has no address yet"
        : `Home Connection leads to ${status.machine.name}, not to this machine`;
    const first = status.state === "not-set-up" ? "" : " remove it there,";
    const fix = `${choose},${first} and choose ${nameOnPages(present.record)}.`;
    return { about, state: "problem", text, fix };
  }
  if (status.state === "unlocked") {
    const text = "The page still has to see that the address is locked";
    return { about, state: "problem", text, fix: `${choose} and wait there.` };
  }
  if (status.state === "offline") {
    return { about, state: "problem", text: status.message };
  }
  return { about, state: "ok", text: "Home Connection is online" };
}

/** What works, what doesn't, and what to do about it. Changes nothing, and needs no sudo. */
export async function status(report: Report): Promise<number> {
  const login = await getLogin();
  const [{ present, hosted, findings }, newest] = await Promise.all([
    lookAround(login),
    getNewestRelease(login).catch(() => undefined),
  ]);
  if (present.cli === "missing" && present.user === "missing") {
    const text = `Home Connection isn't on this machine. ${INSTALL}`;
    report({ event: "result", result: "offline", text });
    return EXIT.failed;
  }
  const isRelevant = ({ about }: Finding) =>
    about === "clock" || about === "port";
  const way = judgeWay(login.app, hosted, present);
  const all: Finding[] = [
    ...judgeMachine(present, newest).map((each) => found(each)),
    ...findings.filter(isRelevant),
    found(way),
  ];
  for (const finding of all) report(finding);

  const problems = all.filter(({ state }) => state === "problem");
  if (problems.length === 0) {
    report({ event: "result", result: "online", text: "\nEverything works." });
    return EXIT.works;
  }
  const isUpToOwner =
    problems.every(({ about }) => about === "online") &&
    "status" in hosted &&
    hosted.status.state !== "offline";
  const text = isUpToOwner
    ? "\nThis machine is ready. The rest is on the website."
    : "\nIt doesn't work yet.";
  const result = isUpToOwner ? "waiting" : "offline";
  report({ event: "result", result, text });
  return isUpToOwner ? EXIT.upToOwner : EXIT.failed;
}

const found = (judged: Judged): Finding => ({ event: "found", ...judged });
