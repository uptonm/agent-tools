import { ToolError } from "@agent-tools/internal";
import { nameOf, type Repo } from "./refs";

// Which repos the owner switched on. Their IDs come with each call and are never
// kept, so what was switched off is off for the next call.

/** GitHub makes no key for more. */
export const MOST_REPOS_ON = 500;

/** At least one. GitHub takes none at all as every repo there is. */
export type Some<T> = readonly [T, ...T[]];

export const isSome = <T>(list: readonly T[]): list is Some<T> =>
  list.length > 0;

const WHERE = "The owner does that on the Connectors page, under GitHub";

/** The owner didn't switch the repo on. Nothing was asked of GitHub, or nothing that it said is passed on. */
export class RepoIsOff extends ToolError {
  constructor(message: string) {
    super("not_allowed", message);
    this.name = "RepoIsOff";
  }
}

/** Repos are on, and GitHub says that the App sees none of them any more. */
export class NoneVisible extends ToolError {
  constructor(asked: number) {
    const [what, them] =
      asked === 1
        ? ["the repo any more", "it"]
        : ["any of the repos that are on", "them"];
    super(
      "unauthorized",
      `The GitHub App can't see ${what}. The owner adds ${them} back at https://github.com/settings/installations.`,
    );
    this.name = "NoneVisible";
  }
}

/** The same words for one that isn't there, or whoever asks could find out what else there is. */
export const isOff = (repo: Repo, isDefault = false) =>
  new RepoIsOff(
    `${nameOf(repo)} isn't switched on for Agent Tools. ${WHERE}.${
      isDefault
        ? " It's the default repo there, which is used when no repo is given."
        : ""
    }`,
  );

export const nothingIsOn = () =>
  new RepoIsOff(
    `No repo is switched on for Agent Tools, so nothing on GitHub can be read or changed. ${WHERE}.`,
  );

/** For somebody else's repo, which can only be read. */
export const notToChange = (what: string) =>
  new RepoIsOff(
    `Agent Tools can't change the ${what}. It only changes the repos that are switched on. ${WHERE}.`,
  );

/** The IDs as they come with a call, with commas between them. */
export function readReposOn(value: string | undefined): number[] {
  const ids = (value ?? "").split(",").filter(Boolean).map(Number);
  if (!ids.every((id) => Number.isSafeInteger(id) && id > 0)) {
    throw new Error("The list of repos that are on can't be read.");
  }
  return [...new Set(ids)];
}
