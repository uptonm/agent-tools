import { ToolError } from "@agent-tools/internal";
import type { z } from "zod";
import type { RootEvent } from "../events";
import type { signedInSchema, startedSchema } from "./job";

/** Tells the process that started this one. */
export const emit = (
  event:
    | RootEvent
    | z.output<typeof startedSchema>
    | z.output<typeof signedInSchema>,
) => console.log(JSON.stringify(event));

/** Runs a part, and tells what went wrong with it. Returns whether nothing did. */
export async function reportFailure(
  step: string | undefined,
  run: () => Promise<void>,
): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    const { code, message } = error;
    emit({ event: "failed", step, code, message });
    process.exitCode = 1;
    return false;
  }
}
