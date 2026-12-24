import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type RootEvent, rootEventSchema } from "../../events";
import { USER_FOLDER } from "../../names";
import { runSelf } from "../children";
import { AS_SERVICE, signedInSchema } from "../job";
import { note } from "../notes";

/**
 * Has the service's user sign in, or check its sign-in, in a process that gives
 * up being root before anything else. Root never reads or writes in that user's
 * folder: whoever got into the service could put a link there.
 */
export async function signIn(
  app: string,
  emit: (event: RootEvent) => void,
): Promise<string> {
  let result: z.output<typeof signedInSchema> | undefined;
  await runSelf(
    // Everything else stays as sudo passed it on.
    [
      "/usr/bin/env",
      `HOME=${USER_FOLDER}`,
      process.execPath,
      "home-connection",
      AS_SERVICE,
    ],
    { app },
    z.union([signedInSchema, rootEventSchema]),
    (event) => {
      if (event.event === "signed-in") result = event;
      else if (event.event === "failed") {
        throw new ToolError(event.code, event.message);
      } else emit(event);
    },
  );
  if (!result) {
    throw new ToolError("internal", "The sign-in stopped before it was done.");
  }
  const { machine, isNew } = result;
  await note({ machine });
  return isNew ? `Signed in as ${machine.name}` : "The sign-in works";
}
