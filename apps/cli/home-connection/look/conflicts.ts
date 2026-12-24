import type { Finding } from "../events";
import {
  CLI_FILE,
  CLOUDFLARE_KEYRING,
  CLOUDFLARE_SOURCE,
  commandFor,
  UNIT_FILE,
  USER,
  USER_FOLDER,
} from "../names";
import type { Owner } from "../record";
import type { Present } from "./present";

type Judged = Omit<Finding, "event" | "about">;

/** The parts that have our names, and who made each. */
const partsOf = ({ user, cli, unit }: Present): [string, Owner][] => [
  [`the user ${USER}`, user],
  [CLI_FILE, cli],
  [UNIT_FILE, unit],
];

const listed = (present: Present, owner: Owner) =>
  partsOf(present)
    .filter(([, each]) => each === owner)
    .map(([name]) => name)
    .join("\n");

/** What stands in the way of cloudflared, when that's still missing. */
function* judgeCloudflared(present: Present): Generator<Judged> {
  const { cloudflared, otherSource, keyring, source } = present;
  if (cloudflared) return;
  if (otherSource) {
    yield {
      state: "problem",
      text: `apt already has a source for cloudflared, in ${otherSource}`,
      fix: "Install it from there, then run this again: sudo apt-get install cloudflared",
    };
  }
  for (const [path, owner] of [
    [CLOUDFLARE_KEYRING, keyring],
    [CLOUDFLARE_SOURCE, source],
  ]) {
    if (owner === "missing" || owner === "ours") continue;
    yield {
      state: "problem",
      text: `There's a file ${path} that install didn't make`,
      fix: "Install cloudflared with it, or move the file away. Then run this again.",
    };
  }
}

/**
 * What is there already, and whether that's in the way. Something with our name
 * that isn't on the list of what `install` made is only used when the user said so.
 */
export function* judgePresent(
  present: Present,
  mayUseExisting: boolean,
): Generator<Judged> {
  const { account, cliWriters, hasFolder, user } = present;
  if (cliWriters) {
    yield {
      state: "problem",
      text: `Others than root can change ${cliWriters}`,
      fix: `The service runs ${CLI_FILE}. Take that away, then run this again.`,
    };
  }
  if (user === "missing" && hasFolder) {
    yield {
      state: "problem",
      text: `There's a folder ${USER_FOLDER}, but no user ${USER} that it belongs to`,
      fix: "Look at what's in it, and move it away or delete it. Then run this again.",
    };
  }
  if (account && (account.folder !== USER_FOLDER || account.uid === 0)) {
    yield {
      state: "problem",
      text: `There's a user ${USER} already, for something else`,
      fix: `Home Connection needs one with that name and the folder ${USER_FOLDER}.`,
    };
  }
  yield* judgeCloudflared(present);

  const theirs = listed(present, "theirs");
  if (theirs && mayUseExisting) {
    yield {
      state: "note",
      text: "Used as it is, because install didn't make it:",
      fix: theirs,
    };
  } else if (theirs) {
    yield {
      state: "problem",
      text: "Some of it is here already, and install didn't make it:",
      fix: `${theirs}\nTo use that as it is and add what's missing, run: ${commandFor("install --use-existing")}`,
    };
  }
  const changed = listed(present, "changed");
  if (changed) {
    yield {
      state: "note",
      text: "Changed since install made it, so it stays as it is:",
      fix: changed,
    };
  }
  const ours = partsOf(present).filter(([, owner]) => owner === "ours");
  if (ours.length > 0) {
    yield { state: "ok", text: "Home Connection was installed here before" };
  } else if (!theirs && !changed && !hasFolder) {
    yield { state: "ok", text: "Home Connection isn't on this machine yet" };
  }
}
