import { ToolError } from "@agent-tools/internal";
import { getHomeConnection } from "../../hosted-app";
import { readLogin, type SavedLogin } from "../../saved-login";
import { signIn } from "../../sign-in";
import { commandFor, leadingOn, machineName, USER } from "../names";
import { emit, reportFailure } from "./emit";
import { readJob, signInJobSchema } from "./job";
import { getAccount } from "./steps/user";

/** Gives up being root, for good. */
async function becomeService(): Promise<void> {
  const { uid, gid } = await getAccount();
  process.setgroups?.([gid]);
  process.setgid?.(gid);
  process.setuid?.(uid);
  if (process.getuid?.() !== uid || process.geteuid?.() !== uid) {
    throw new ToolError("internal", `This can't become the user ${USER}.`);
  }
}

/** This machine in the hosted app, or undefined when it's signed out there. */
async function findSelf(login: SavedLogin) {
  try {
    return (await getHomeConnection(login)).you;
  } catch (error) {
    if (error instanceof ToolError && error.code === "signed_out") {
      return undefined;
    }
    throw error;
  }
}

/** Runs as the service's user: checks its sign-in, and makes one if there's none that works. */
export async function asService(): Promise<void> {
  await becomeService();
  await reportFailure(undefined, async () => {
    // `signIn` then takes its unfinished login away, as after ctrl-c.
    const { app } = await readJob(signInJobSchema, () =>
      process.kill(process.pid, "SIGTERM"),
    );
    const saved = await readLogin();
    if (saved && saved.app !== app) {
      throw new ToolError(
        "invalid_input",
        `Its user is signed in to ${saved.app}, and you are to ${app}. Use the same one for both.`,
      );
    }
    const known = saved && (await findSelf(saved));
    if (known) {
      return emit({ event: "signed-in", isNew: false, machine: known });
    }
    const login = await signIn(
      app,
      machineName(),
      (link, code) => emit({ event: "approve", link: leadingOn(link), code }),
      commandFor("install"),
    );
    const { you } = await getHomeConnection(login);
    emit({ event: "signed-in", isNew: true, machine: you });
  });
  // The pipe from the parent is still open.
  process.exit();
}
