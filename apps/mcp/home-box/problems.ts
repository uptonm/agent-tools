import type { HomeBoxRefusal, ToolErrorCode } from "@agent-tools/internal";

/** Why the home box didn't do what was asked. */
export type Problem =
  | HomeBoxRefusal
  | "not-set-up"
  | "revoked"
  | "no-answer"
  | "tunnel"
  | "serve"
  | "access"
  | "stranger";

interface Explanation {
  readonly code: ToolErrorCode;
  readonly message: string;
}

/** Root replaces the file, with the login of the user that `serve` runs as. The folder is the one in docs/setup.md. It starts where only root can put a file. */
export const UPGRADE_BOX =
  "cd / && sudo env HOME=/var/lib/agent-tools agent-tools upgrade";

/** Sets up everything on the machine at home. Run again, it repairs what's missing. */
export const INSTALL_BOX = "agent-tools home-connection install";

const PAGE = "on the Home Connection page";
const offline = (message: string): Explanation => ({
  code: "home_box_offline",
  message: `Home Connection offline: ${message}`,
});
const refused = (message: string): Explanation => ({
  code: "unauthorized",
  message,
});

export const EXPLANATIONS: Record<Problem, Explanation> = {
  "not-set-up": {
    code: "missing_key",
    message: `There's no Home Connection yet. Set it up ${PAGE}.`,
  },
  revoked: refused(
    `The machine at home was revoked. Set Home Connection up again ${PAGE}.`,
  ),
  "no-answer": offline("it did not answer."),
  tunnel: offline(
    "its Cloudflare Tunnel is down. Check that the machine at home is on and that cloudflared runs.",
  ),
  serve: offline("agent-tools serve isn't running on the machine at home."),
  access: refused(
    `Cloudflare refused Home Connection's service token. Replace it ${PAGE}.`,
  ),
  token: refused(
    `The machine at home doesn't have the current agent-tools token. Restart agent-tools serve, or replace the token ${PAGE}.`,
  ),
  old: refused(
    "The machine at home refused the request because of its time. Its clock may be wrong, or it was just started: then try again.",
  ),
  repeated: refused("The machine at home refused the request as a repeat."),
  version: {
    code: "home_box_outdated",
    message: `The machine at home runs an older agent-tools CLI than this app. To update it, run this there: ${UPGRADE_BOX}`,
  },
  stranger: {
    code: "upstream",
    message: `Something other than agent-tools serve answered at Home Connection's address. Check the address ${PAGE}.`,
  },
};
