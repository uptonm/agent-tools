import { gt, readable } from "../client";
import { listBranches, pickBranch } from "./list-branches";

/** `gt info` is written for people, so only its fixed lines are read. */
function readPullRequest(info: string) {
  const found = /^PR #(\d+)(?: \(([^)]+)\))? *(.*)$/m.exec(info);
  if (!found) return null;
  const [, number, state = null, title] = found;
  const url = /^https:\/\/\S+$/m.exec(info)?.[0] ?? null;
  return { number: Number(number), state, title, url };
}

export async function pullRequestLine(branch: string) {
  const { stdout } = await gt(["info", `--branch=${branch}`]);
  const pr = readPullRequest(readable(stdout));
  if (!pr) return "No associated pull request";
  return [
    `Pull request #${pr.number}`,
    ...(pr.state ? [`(${pr.state})`] : []),
    ...(pr.url ? [pr.url] : []),
  ].join(" ");
}

export async function getBranch(asked?: string) {
  const { current, branches } = await listBranches();
  const name = pickBranch(asked, current);
  const { stdout } = await gt(["info", `--branch=${name}`]);
  const info = readable(stdout);
  return {
    ...branches.find((branch) => branch.name === name),
    name,
    children: branches
      .filter(({ parent }) => parent === name)
      .map((child) => child.name),
    pullRequest: readPullRequest(info),
    commit: /^commit ([0-9a-f]+)/m.exec(info)?.[1] ?? null,
    info,
  };
}
