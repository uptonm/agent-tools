/**
 * The checkout that the command is called in. The command itself may be from
 * another one, for a branch that doesn't have it yet.
 */
export const REPO = Bun.spawnSync(["git", "rev-parse", "--show-toplevel"])
  .stdout.toString()
  .trim();
