import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";

const syncSetting = z.object({
  deleteMergedOrClosedBranchesInSync: z.boolean().default(false),
});

async function automaticCleanupEnabled() {
  const home = homedir();
  // biome-ignore lint/plugin: XDG_CONFIG_HOME selects a local settings directory.
  const configDirectory = process.env.XDG_CONFIG_HOME || join(home, ".config");
  const paths = [
    join(configDirectory, "graphite", "user_config"),
    join(home, ".graphite_user_config"),
  ];
  for (const path of paths) {
    try {
      // The hosted app imports tool definitions for approvals. Only the CLI
      // runs sync and reads the calling user's Graphite config.
      const config = syncSetting.parse(
        JSON.parse(await readFile(/* turbopackIgnore: true */ path, "utf8")),
      );
      return config.deleteMergedOrClosedBranchesInSync;
    } catch (error) {
      if (
        !(error instanceof Error && "code" in error && error.code === "ENOENT")
      ) {
        throw new ToolError(
          "invalid_input",
          "Graphite's automatic branch cleanup setting could not be verified.",
        );
      }
    }
  }
  return false;
}

/** The persistent setting can enable deletion independently of the CLI flag. */
export async function syncWithoutCleanup(args: string[]) {
  if (await automaticCleanupEnabled()) {
    throw new ToolError(
      "not_allowed",
      "Graphite's automatic branch cleanup is enabled. Disable it in gt config to run this tool without deleting branches.",
    );
  }
  return act([...args, "--no-delete-all"], 120);
}
