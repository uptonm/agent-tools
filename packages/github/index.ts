import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { inspectInstallation } from "./operations/inspect";
import { checkStatus } from "./operations/status";
import { tools } from "./tools";

export type { GithubClient } from "./client";
export * from "./operations/changes/unattended";
export { blobIdOf, findSha } from "./operations/file";
export * from "./operations/find-saved";
export * from "./operations/folder";
export { getPr } from "./operations/get-pr";
export { proposeText, toProposeIn } from "./operations/propose-text";
export { readRelease } from "./operations/release-files";
export {
  isFree,
  readHead,
  type SavedText,
  saveText,
  toSaveIn,
} from "./operations/save-text";
export { RepoIsOff } from "./repos-on";
export { connect };

export const github: Connector = {
  service: "github",
  label: "GitHub",
  about: "repositories, pull requests, issues and builds",
  cardText: "Repos, pull requests and issues.",
  group: "work",
  abilities: {
    look: [
      "Read pull requests and issues",
      "Read and search code",
      "See releases, builds and their logs",
    ],
    change: [
      "Open, change and merge pull requests",
      "Open and answer issues",
      "Change files and start builds",
    ],
  },
  runsOn: "hosted",
  access: "ask",
  startOnAsk: [
    "github_write_file_to_default_branch",
    "github_create_release",
    "github_delete_branch",
    "github_start_workflow",
    "github_cancel_workflow",
  ],
  fields,
  connection,
  api: () => import("./api"),
  tools,
  status: async (context) => checkStatus(await connect(context, "look")),
  inspect: async (context, enabledApiTools) =>
    inspectInstallation(await connect(context, "look"), enabledApiTools),
};
export { personalNames, personalRoute, retiredImport } from "./personal";
