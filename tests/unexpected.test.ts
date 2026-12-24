import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { ToolError } from "@agent-tools/internal";
import { attempt } from "../apps/mcp/server/attempt";

// What the hosted app's log says about an error that nobody expected.

const SECRET = "lin_api_secret";

let log: ReturnType<typeof spyOn<Console, "error">>;
beforeEach(() => {
  log = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => log.mockRestore());

/** What the log gets when a tool fails with this. */
async function logOf(error: unknown): Promise<string> {
  const run = () => Promise.reject(error);
  expect(await attempt(run, "linear_get_issue")).toEqual({
    ok: false,
    error: {
      code: "internal",
      message: "The hosted app failed. Its logs say why.",
    },
  });
  expect(log).toHaveBeenCalledTimes(1);
  const [text, ...rest] = log.mock.calls[0] ?? [];
  expect(rest).toEqual([]);
  return String(text);
}

test("it says which tool failed, how and where, and never with which values", async () => {
  const cause = Object.assign(new RangeError(`"${SECRET}" is too long`), {
    code: "22001",
    detail: SECRET,
  });
  const error = new TypeError(`Failed query, params: ${SECRET}`, { cause });
  const text = await logOf(Object.assign(error, { params: [SECRET] }));
  expect(text).toStartWith(
    "linear_get_issue failed: TypeError (22001)\n    at ",
  );
  expect(text).toContain("\nCaused by RangeError (22001)\n    at ");
  expect(text).toContain("unexpected.test.ts:");
  expect(text).not.toContain(SECRET);
});

test.each([
  [
    "has lines like those of a stack",
    `No.\n    at ${SECRET} (/a.ts:1:2)\nNo.\n    at ${SECRET}`,
  ],
  ["is empty", ""],
])("a message that %s doesn't get through", async (_, message) => {
  const text = await logOf(new Error(message));
  expect(text).toContain("unexpected.test.ts:");
  expect(text).not.toContain(SECRET);
});

test.each([
  ["another one", "Something else."],
  ["none", ""],
  ["a part of it", "No"],
  ["its first line", "No."],
])(
  "a message that became %s after the stack was made doesn't get through",
  async (_, message) => {
    const error = new Error(`No.\nNo.\n    at ${SECRET} (/a.ts:1:2)`);
    expect(error.stack).toContain(SECRET);
    error.message = message;
    expect(await logOf(error)).toBe("linear_get_issue failed: Error (no code)");
  },
);

test("a name and a code that a service made up don't get through", async () => {
  const cause = Object.assign(new Error("No."), { name: SECRET });
  const error = Object.assign(new Error("No.", { cause }), {
    name: `${SECRET}Error`,
    code: SECRET,
  });
  const text = await logOf(error);
  expect(text).toContain("failed: an error with a name of its own (no code)");
  expect(text).toContain("Caused by an error with a name of its own (no code)");
  expect(text).not.toContain(SECRET);
});

test.each(["22021", "P0001", "ECONNREFUSED", "ERR_INVALID_URL", "TOO_SLOW"])(
  "the code %s gets through",
  async (code) => {
    const text = await logOf(Object.assign(new Error("No."), { code }));
    expect(text).toStartWith(
      `linear_get_issue failed: Error (${code})\n    at `,
    );
  },
);

test("an error that caused itself is only followed for a while", async () => {
  const error = new Error("No.");
  error.cause = new Error("No.", { cause: error });
  expect((await logOf(error)).match(/Caused by/g)).toHaveLength(5);
});

test("something thrown that isn't an error doesn't get through", async () => {
  expect(await logOf(SECRET)).toBe(
    "linear_get_issue failed: something that isn't an error",
  );
});

test("an error that a tool expected isn't logged", async () => {
  const run = () => Promise.reject(new ToolError("not_found", "No issue."));
  expect(await attempt(run)).toMatchObject({ error: { code: "not_found" } });
  expect(log).not.toHaveBeenCalled();
});
