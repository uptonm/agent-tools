import { getHomeConnection } from "../../hosted-app";
import type { SavedLogin } from "../../saved-login";
import type { Event } from "../events";
import { attempt, type HostedAnswer, isHere } from "../look/hosted";
import { commandFor, pageOf } from "../names";
import { nameOnPages, readRecord } from "../record";
import type { Report } from "../report";
import { EXIT } from "./exit";

const ASK_EVERY_MS = 5_000;
/** `serve` looks for its tunnel for as long after it starts. */
const CHOOSE_MS = 30 * 60_000;
/** A new address on Cloudflare can take minutes to work everywhere. */
const OPEN_MS = 5 * 60_000;

/** Why it isn't online, and whether only the owner can change that. */
function reasonIn(answer: HostedAnswer, isOurs: boolean) {
  if ("error" in answer) {
    return { why: answer.error.message, isUpToOwner: false };
  }
  const { status } = answer;
  if (!isOurs) {
    const why = "Nobody has chosen this machine on the page yet.";
    return { why, isUpToOwner: true };
  }
  if (status.state === "unlocked") {
    const why =
      "Open the page again: it still has to see that the address is locked.";
    return { why, isUpToOwner: true };
  }
  return {
    why: status.state === "offline" ? status.message : "",
    isUpToOwner: false,
  };
}

/**
 * Says where to choose this machine, waits until it's online, and says so.
 * `isLedOn` is when the owner has just approved a sign-in on another page.
 * Without a terminal nobody is there to choose, so then it doesn't wait for that.
 */
export async function awaitOnline(
  login: SavedLogin,
  report: Report,
  isLedOn: boolean,
): Promise<number> {
  const record = await readRecord();
  const isWatched = process.stdin.isTTY === true;
  const said = new Set<string>();
  const sayOnce = (event: Event) => {
    if (!said.has(event.event)) report(event);
    said.add(event.event);
  };
  let deadline: number | undefined;
  let hasTime = CHOOSE_MS;
  for (;;) {
    const answer = await attempt(() => getHomeConnection(login));
    const status = "status" in answer ? answer.status : undefined;
    const machine =
      status && status.state !== "not-set-up" ? status.machine : undefined;
    const isOurs = machine !== undefined && isHere(machine, record);
    if (status?.state === "online" && isOurs) {
      const text = "  done  Home Connection is online.";
      report({ event: "result", result: "online", text });
      return EXIT.works;
    }
    if (status && !isOurs) {
      sayOnce({
        event: "choose",
        link: pageOf(login.app, record?.machine?.id),
        machine: nameOnPages(record),
        isLedOn,
        insteadOf: machine?.name,
      });
    }
    // Chosen just now: from here on, it's a matter of minutes.
    if (isOurs && hasTime === CHOOSE_MS) {
      hasTime = OPEN_MS;
      deadline = undefined;
    }
    deadline ??= Date.now() + hasTime;
    const { why, isUpToOwner } = reasonIn(answer, isOurs);
    if (Date.now() > deadline || (isUpToOwner && !isWatched)) {
      report({
        event: "result",
        result: isUpToOwner ? "waiting" : "offline",
        text: `\nIt isn't online yet. ${why}\nTo look again, run: ${commandFor("status")}`,
      });
      return isUpToOwner ? EXIT.upToOwner : EXIT.failed;
    }
    sayOnce({ event: "waiting" });
    await Bun.sleep(ASK_EVERY_MS);
  }
}
