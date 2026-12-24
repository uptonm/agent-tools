/** As classes of errors are called. A service can make up any other name. */
const NAME = /^[a-z]{0,40}(Error|Exception)$/i;
/** As Postgres and Node write them: `22021`, `ECONNREFUSED`, `ERR_INVALID_URL`. */
const CODE = /^([0-9A-Z]{5}|E[A-Z]{3,20}|[A-Z]+(_[A-Z0-9]+)+)$/;
/** A line of a stack that names a place in the code. */
const FRAME = /^\s+at .+$/;

/** An error and what caused it. Only a few, because one can be its own cause. */
function withCauses(error: unknown, left = 5): unknown[] {
  const { cause } = Object(error);
  if (cause === undefined || left === 0) return [error];
  return [error, ...withCauses(cause, left - 1)];
}

/** What kind of error it is, without its message, which can hold the values that were to be saved. */
export function codeOf(error: unknown): string {
  const codes = withCauses(error).map((each) => Object(each).code);
  const isCode = (code: unknown) => typeof code === "string" && CODE.test(code);
  return codes.find(isCode) ?? "no code";
}

/**
 * Where an error comes from. A stack starts with a name and the message, and
 * any message can have lines that look like places. So it's all or nothing:
 * without exactly that start, or with anything else after it, there are none.
 */
function framesOf({ stack = "", message }: Error): string[] {
  const [name] = stack.split(/[:\n]/, 1);
  const start = message ? `${name}: ${message}\n` : `${name}\n`;
  if (!stack.startsWith(start)) return [];
  const lines = stack.slice(start.length).split("\n").filter(Boolean);
  return lines.every((line) => FRAME.test(line)) ? lines : [];
}

function kindAndPlace(error: unknown): string {
  if (!(error instanceof Error)) return "something that isn't an error";
  const kind = NAME.test(error.name)
    ? error.name
    : "an error with a name of its own";
  return [`${kind} (${codeOf(error)})`, ...framesOf(error)].join("\n");
}

/**
 * An unexpected error for the server's log: its name, its code and where it
 * happened, and the same for what caused it. Never a message, because it can
 * hold a key or what somebody sent.
 */
export function traceOf(error: unknown): string {
  return withCauses(error).map(kindAndPlace).join("\nCaused by ");
}
