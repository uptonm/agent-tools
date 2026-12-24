import { hostname } from "node:os";
import { ToolError } from "@agent-tools/internal";
import { readFlags } from "./args";
import { readLogin } from "./saved-login";
import { signIn } from "./sign-in";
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
  const name = hostname();
  await signIn(app, name, (link, code) => {
    console.log(`Open ${link}`);
    console.log(`Check that the page shows this code: ${code}`);
    console.log("Waiting for you to connect this machine...");
  });
  console.log(`Signed in as ${name}.`);
  // The sign-in worked, whatever happens here. `agent-tools skill` says why it can't.
  const told = await installSkill().catch(() => []);
  if (told.length > 0) {
    console.log(`${told.join(" and ")} can now find agent-tools.`);
  }
}
