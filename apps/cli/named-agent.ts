import {
  agentNameSchema,
  isUnnamedName,
  ToolError,
  UNNAMED_AGENT,
} from "@agent-tools/internal";

/**
 * Which agent a call says it's from. An agent's app sets this for the commands
 * that it runs, and `--as <name>` before a command sets it for that one.
 *
 * A name decides nothing by itself: the hosted app goes by the sign-in alone.
 * Here it only narrows which saved sign-in a call may use, to that agent's own.
 */
export const SETTING = "AGENT_TOOLS_AGENT";

const FLAG = "--as";

/** A name that's set but can't be one is an error, and never "no name": that would be the owner. */
export function checked(name: string | undefined, from: string): string {
  if (name !== undefined && isUnnamedName(name)) {
    throw new ToolError("invalid_input", `${UNNAMED_AGENT} Nothing was done.`);
  }
  const { data } = agentNameSchema.safeParse(name);
  if (data) return data;
  throw new ToolError(
    "invalid_input",
    `${from} has to name an agent: lower-case letters, digits and dashes, at most 40. Nothing was done.`,
  );
}

/** What `--as` said, for as long as this command runs. */
let asked: string | undefined;

/** Takes `--as <name>` off the front, and makes it count for everything that this command does. It wins over the setting. */
export function takeNamedAgent(argv: string[]): string[] {
  const [first = "", second, ...rest] = argv;
  if (first !== FLAG && !first.startsWith(`${FLAG}=`)) return argv;
  const isOne = first !== FLAG;
  asked = checked(isOne ? first.slice(FLAG.length + 1) : second, FLAG);
  return isOne ? argv.slice(1) : rest;
}

const isFlag = (word: string) => word === FLAG || word.startsWith(`${FLAG}=`);

/**
 * Ends a command that has `--as` anywhere but the front, before anything is
 * sent. There it would name nobody, and the call would go out with whatever
 * sign-in is saved, such as the owner's. `words` is what's left once
 * `takeNamedAgent` took the front.
 */
export function refuseLateName(words: readonly string[]): void {
  const at = words.findIndex(isFlag);
  const flag = words[at];
  if (flag === undefined) return;
  const isOne = flag !== FLAG;
  const { data: name = "<name>" } = agentNameSchema.safeParse(
    isOne ? flag.slice(FLAG.length + 1) : words[at + 1],
  );
  const rest = words.filter(
    (_, index) => index !== at && (isOne || index !== at + 1),
  );
  throw new ToolError(
    "invalid_input",
    `${FLAG} goes before the command: agent-tools ${[FLAG, name, ...rest].join(" ")}\nNothing was sent.`,
  );
}

/** Undefined when the call names nobody. */
export function namedAgent(): string | undefined {
  if (asked) return asked;
  // biome-ignore lint/plugin: not a key. It's how an agent's app says whose commands these are.
  const name = process.env[SETTING];
  return name === undefined ? undefined : checked(name, SETTING);
}
