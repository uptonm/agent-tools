/**
 * What each address of the site gives to each kind of sign-in. A machine's
 * sign-in used to open all of them. An agent's opens only what's written here.
 *
 * `auth/caller.ts` answers by this table and by nothing else, and a route only
 * ever gets a caller that its row lets in. An address that isn't here takes no
 * sign-in of ours. Asking to be connected and asking for the answer need none:
 * that's POST and GET /api/machines.
 */

/** Whose a sign-in is. Its token alone says that, never a name that comes with a call. */
export const SIGN_INS = [
  /** The owner's own CLI, on one of their machines. As before: no limits. */
  "owner",
  /** The one that `serve` runs with. It's neither the owner nor an agent. */
  "homeConnection",
  /** An agent on a machine that the owner hasn't allowed yet. */
  "waiting",
  /** An allowed agent whose tool access the owner has paused. */
  "paused",
  /** An agent that's allowed. */
  "allowed",
  /** An agent that the owner removed, or a machine that they signed out. It's the same as no sign-in, so this column can only say "out". */
  "removed",
  /** A helper that reports whether one registered queue machine is available. */
  "workerPower",
] as const;
export type SignIn = (typeof SIGN_INS)[number];

export type Gets =
  /** Everything there, with no limits, because it's the owner. */
  | "all"
  /** What the owner set for this agent. `access/may-call.ts` decides that call by call, and it's nothing while the agent waits or is paused. */
  | "own"
  /** The same as everybody who gets it. Nothing there depends on who asks. */
  | "same"
  /** 403, and why. The sign-in works, for something else. */
  | "no"
  /** 401, as without any sign-in. */
  | "out";

/** One address, in the order of `SIGN_INS`. */
const row = <
  Owner extends Gets,
  HomeConnection extends Gets,
  Waiting extends Gets,
  Paused extends Gets,
  Allowed extends Gets,
>(
  owner: Owner,
  homeConnection: HomeConnection,
  waiting: Waiting,
  paused: Paused,
  allowed: Allowed,
  removed: "out",
) => ({
  owner,
  homeConnection,
  waiting,
  paused,
  allowed,
  removed,
  workerPower: "out" as const,
});

// The columns: owner, Home Connection, waiting, paused, allowed, removed, helper.
export const REACH = {
  "POST /api/daemons": row("all", "no", "no", "no", "no", "out"),
  "POST /api/daemons/heartbeat": row("out", "same", "out", "out", "out", "out"),
  /** The tools that the CLI makes its commands of. An agent gets the ones that it may call. */
  "GET /api/tools": row("all", "no", "own", "own", "own", "out"),
  /** One call. An agent's goes the way of an agent's over MCP: refused, asked or run, and logged as its own. Also how it gets the answer to a call that its owner had to approve, as `get_approval_result` over MCP. */
  "POST /api/tools/[name]": row("all", "no", "own", "own", "own", "out"),
  /** The answer to a service's own question, typed at the terminal. Only the owner sits there. For an agent's call, that question goes to Approvals. */
  "POST /api/tools/[name]/answer": row("all", "no", "no", "no", "no", "out"),
  /** Whether each connector works. */
  "GET /api/connectors": row("all", "no", "no", "no", "no", "out"),
  /** The newest release of the CLI, and where to download it. Not for one that waits: it may do nothing yet. */
  "GET /api/cli/release": row("same", "same", "no", "same", "same", "out"),
  "POST /api/cli/release": row("same", "same", "no", "same", "same", "out"),
  /** Home Connection's tokens. Whichever sign-in asks is Home Connection's from then on, so it's never an agent's. */
  "POST /api/home-box/token": row("same", "same", "no", "no", "no", "out"),
  /** Whether Home Connection works. */
  "GET /api/home-box/status": row("same", "same", "no", "no", "no", "out"),
  /** Whose the sign-in is, for `agent-tools who` and for what the CLI says when something is refused. It opens nothing. */
  "GET /api/who": row("same", "same", "same", "same", "same", "out"),
  /** MCP with a token of ours instead of Clerk's. An agent is the same agent there. */
  "GET /api/mcp": row("all", "no", "own", "own", "own", "out"),
  "POST /api/mcp": row("all", "no", "own", "own", "own", "out"),
  /** A scoped helper reports for the machine that the owner paired it with. */
  "POST /api/worker-power": {
    ...row("out", "out", "out", "out", "out", "out"),
    workerPower: "same",
  },
} as const satisfies Record<string, Record<SignIn, Gets>>;

export type Address = keyof typeof REACH;

/** The sign-ins that an address lets in. */
export type LetInAt<At extends Address> = {
  [Each in SignIn]: (typeof REACH)[At][Each] extends "no" | "out"
    ? never
    : Each;
}[SignIn];

export const getsAt = (address: Address, signIn: SignIn): Gets =>
  REACH[address][signIn];
