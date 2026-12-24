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

/** Root replaces the file, with the login of the user that `serve` runs as. The folder is the one in docs/setup.md. */
export const UPGRADE_BOX =
  "sudo env HOME=/var/lib/agent-tools agent-tools upgrade";

const PAGE = "on the Home box page";
const offline = (message: string): Explanation => ({
  code: "home_box_offline",
  message: `Home box offline: ${message}`,
});
const refused = (message: string): Explanation => ({
  code: "unauthorized",
  message,
});

export const EXPLANATIONS: Record<Problem, Explanation> = {
  "not-set-up": {
    code: "missing_key",
    message: `No home box yet. Set it up ${PAGE}.`,
  },
  revoked: refused(
    `The home box's machine was revoked. Set the home box up again ${PAGE}.`,
  ),
  "no-answer": offline("it did not answer."),
  tunnel: offline(
    "its Cloudflare Tunnel is down. Check that the box is on and that cloudflared runs.",
  ),
  serve: offline("agent-tools serve isn't running on it."),
  access: refused(
    `Cloudflare refused the home box's service token. Replace it ${PAGE}.`,
  ),
  token: refused(
    `The home box doesn't have the current agent-tools token. Restart agent-tools serve, or replace the token ${PAGE}.`,
  ),
  old: refused(
    "The home box refused the request because of its time. The box's clock may be wrong, or it was just started: then try again.",
  ),
  repeated: refused("The home box refused the request as a repeat."),
  version: {
    code: "home_box_outdated",
    message: `The home box runs an older agent-tools CLI than this app. To update it, run this there: ${UPGRADE_BOX}`,
  },
  stranger: {
    code: "upstream",
    message: `Something other than agent-tools serve answered at the home box's address. Check the address ${PAGE}.`,
  },
};
