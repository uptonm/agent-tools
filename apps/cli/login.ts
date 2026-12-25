import { hostname } from "node:os";
import { ToolError } from "@agent-tools/internal";
import { isAgentToken } from "./agent-token";
import { readFlags } from "./args";
import { namedAgent } from "./named-agent";
import { readSaved } from "./saved-login";
import { signIn } from "./sign-in";
import { installSkill } from "./skill";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Which hosted app to use: the one given, or the one this machine used last.
 * `command` is what to run with `--app` when there's neither.
 */
export function chooseApp(
  given: string | undefined,
  last: string | undefined,
  command: string,
): string {
  const app = given ?? last;
  if (!app) {
    throw new ToolError(
      "invalid_input",
      `Say which app to use: agent-tools ${command} --app https://...`,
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
  const named = namedAgent();
  if (named) {
    // An agent that runs this would ask its owner for everything.
    throw new ToolError(
      "invalid_input",
      `login signs this machine in as its owner, and this call is from ${named}. Nothing was done. For ${named}: agent-tools agent add ${named}`,
    );
  }
  // Only for the address. One that can't be read is as good as none.
  const saved = await readSaved().catch(() => undefined);
  const app = chooseApp(flags.app, saved?.app, "login");
  const name = hostname();
  if (saved && isAgentToken(saved.token)) {
    console.log(
      `${saved.agent ?? "An agent"}'s sign-in is saved here. This asks for the owner's own in its place, which gives everything.`,
    );
  }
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
