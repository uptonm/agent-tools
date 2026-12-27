import { createHash } from "node:crypto";
import type { Shown } from "../decisions/kind";
import type { Mark, Opened } from "./read";

export const SPEC_ACCEPTED = "spec-accepted";

export interface SpecReview {
  readonly mark: Mark;
  readonly repo: string;
  readonly branch: string;
  readonly path: string;
  readonly by: string | null;
  readonly changedAt: string | undefined;
  readonly commit: string | null;
  readonly before: string | undefined;
  readonly after: string | undefined;
  readonly reason: string;
  readonly risk: string;
  readonly recommendation: string;
}

const description = {
  new: {
    reason: "A new spec was added on GitHub.",
    risk: "Accepting makes this text available for agents to build by.",
    recommendation: "Accept if agents should build by this spec.",
  },
  changed: {
    reason: "The text on GitHub differs from the version you last accepted.",
    risk: "Accepting replaces the version agents use with the text shown here.",
    recommendation: "Accept if the change matches how the system works.",
  },
  deleted: {
    reason: "The spec was deleted on GitHub.",
    risk: "Accepting removes the spec from what agents can read.",
    recommendation: "Accept if agents no longer need this spec.",
  },
};

export function reviewSnapshot(spec: Opened): Shown<SpecReview> | undefined {
  const { repo, path, mark, by, changedAt, changedIn, approved, text } = spec;
  if (!mark || repo.goneSince) return undefined;
  return {
    title: "Spec change",
    line: "Accepted by you",
    version: createHash("sha256")
      .update(
        JSON.stringify([
          spec.place,
          repo.name,
          repo.branch,
          spec.blob,
          spec.approvedBlob,
          changedIn,
          by,
          changedAt,
        ]),
      )
      .digest("hex"),
    details: {
      ...description[mark],
      mark,
      repo: repo.name,
      branch: repo.branch,
      path,
      by,
      changedAt: changedAt?.toISOString(),
      commit: changedIn,
      before: mark === "new" ? "" : approved,
      after: mark === "deleted" ? "" : text,
    },
  };
}
