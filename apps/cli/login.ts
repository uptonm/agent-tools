import { hostname, platform } from "node:os";
import { ToolError } from "@agent-tools/internal";
import { readFlags } from "./args";
import { signInWithClerk } from "./device-flow";
import { getCliSignIn, registerMachine } from "./hosted-app";
import { readLogin, saveLogin } from "./saved-login";
import { installSkill } from "./skill";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Which hosted app to use: the one given, or the one this machine used last. */
async function chooseApp(given: string | undefined): Promise<string> {
  const app = given ?? (await readLogin())?.app;
  if (!app) {
    throw new ToolError(
      "invalid_input",
      "Say which app to use: agent-tools login --app https://...",
    );
  }
  const url = URL.parse(app);
  const isSafe =
    url?.protocol === "https:" || LOOPBACK.has(url?.hostname ?? "");
  if (!url || !isSafe) {
    throw new ToolError("invalid_input", "--app must be an https:// address.");
  }
  return url.origin;
}

export async function login(argv: string[]): Promise<void> {
  const flags = readFlags(argv, { app: { type: "string" } });
  const app = await chooseApp(flags.app);

  const clerkToken = await signInWithClerk(
    await getCliSignIn(app),
    (link, code) => {
      console.log(`Open ${link}`);
      // The link fills the code in, and then Clerk's page doesn't show it.
      console.log(`If it asks for a code: ${code}`);
      console.log("Waiting for you to approve...");
    },
  );
  // Clerk's token is used once, here, and never saved.
  const name = hostname();
  const token = await registerMachine(app, clerkToken, {
    name,
    system: platform(),
  });
  await saveLogin({ app, token });
  console.log(`Signed in as ${name}.`);
  // The sign-in worked, whatever happens here. `agent-tools skill` says why it can't.
  const told = await installSkill().catch(() => []);
  if (told.length > 0) {
    console.log(`${told.join(" and ")} can now find agent-tools.`);
  }
}
