import { ToolError } from "@agent-tools/internal";
import { run } from "./run";

try {
  await run(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof ToolError)) throw error;
  console.error(`${error.code}: ${error.message}`);
  process.exitCode = 1;
}
