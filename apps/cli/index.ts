import { createEnvKeyStore } from "@agent-tools/internal/key-store/env";
import { runCli } from "./run";

// Stub until Clerk sign-in exists: one local user, keys from the environment.
const userId = "local";

const { exitCode, stdout, stderr } = await runCli(process.argv.slice(2), {
  userId,
  keys: createEnvKeyStore(userId),
});
if (stdout) console.log(stdout);
if (stderr) console.error(stderr);
process.exitCode = exitCode;
