import { describeError, ToolError } from "@agent-tools/internal";
import { run } from "./run";

try {
  await run(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof ToolError)) throw error;
  console.error(describeError(error));
  process.exitCode = 1;
}
