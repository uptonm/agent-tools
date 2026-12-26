import { isUtf8 } from "node:buffer";
import { soundTypeOf, type Tool } from "@agent-tools/internal";
import type { SavedRequest } from "../db/approvals";
import { isFileInput } from "./file-input";

/** What stands for a value that isn't shown as it is. */
const hidden = (what: string) => ({ notShown: what });

const secretOf = ({ length }: string) =>
  hidden(
    `A secret with ${length} ${length === 1 ? "character" : "characters"}.`,
  );

function fileOf(base64: string) {
  const bytes = Buffer.from(base64, "base64");
  const { extension = "unknown" } = soundTypeOf(bytes) ?? {};
  const size = Math.ceil(bytes.length / 1000).toLocaleString("en");
  return hidden(`A file of ${size} KB. Its type: ${extension}.`);
}

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value);

/** Shorter than this, it's no file. */
const LEAST_OF_A_FILE = 100;

/** An API's tool takes a file, such as a picture, as a plain text. So only what's in it says that it's one. */
const isFileText = ({ fromApi }: Tool, value: unknown): value is string =>
  !!fromApi &&
  typeof value === "string" &&
  value.length >= LEAST_OF_A_FILE &&
  /^[\w+/-]+=*\s*$/.test(value) &&
  !isUtf8(Buffer.from(value, "base64"));

/** Whoever names a run first can report for it, so another agent never gets to know one. The owner's own page has it. */
const isRun = ({ name }: Tool, key: string) =>
  name.startsWith("tasks_") && key === "run";

/** What the caller gave, without what nobody may see. */
function givenIn(input: unknown, tool: Tool): [string, unknown][] {
  const { inputSchema, secretInputs } = tool;
  const { confirm: _, ...given } = Object(input) as Record<string, unknown>;
  return Object.entries(given).map(([key, value]) => {
    if (secretInputs?.includes(key)) return [key, secretOf(textOf(value))];
    if (isRun(tool, key)) return [key, hidden("Only the owner sees it.")];
    if (isFileInput(inputSchema, key) || isFileText(tool, value)) {
      return [key, fileOf(textOf(value))];
    }
    return [key, value];
  });
}

/** As many characters of one input as a line has room for. With many inputs, each gets less, so that none is missing. */
const MOST_OF_ONE = [80, 30, 10];
const MOST_OF_ALL = 600;

const cut = (text: string, most: number) => {
  const characters = Array.from(text);
  return characters.length > most
    ? `${characters.slice(0, most).join("")}…`
    : text;
};

/**
 * "issue: ENG-18, priority: 1": every input by its name. A tool's `action` can
 * leave out what the call changes, and a read has none. A private text is only
 * there with its length, as in the activity log. Undefined without any input.
 */
export function inputsOf(
  { input }: Pick<SavedRequest, "input">,
  tool: Tool,
): string | undefined {
  const given = givenIn(input, tool);
  if (given.length === 0) return undefined;
  const lines = MOST_OF_ONE.map((most) =>
    given
      .map(([key, value]) => {
        const { notShown } = Object(value) as { notShown?: string };
        const isPrivate = tool.privateInputs?.includes(key);
        const { length } = textOf(value);
        const shown = isPrivate
          ? `${length} characters`
          : cut(textOf(value), most);
        return `${key}: ${notShown ?? shown}`;
      })
      .join(", "),
  );
  return lines.find(({ length }) => length <= MOST_OF_ALL) ?? lines.at(-1);
}

/**
 * A call exactly as it would run, for an agent that the owner lets read
 * Approvals. Of a secret there's only its length, as on the owner's own page.
 * What's there now isn't in it: that would be a look into the service.
 */
export function exactCall(
  { service, input, question }: SavedRequest,
  tool: Tool,
) {
  const { name, inputSchema } = tool;
  const shown = Object.fromEntries(givenIn(input, tool));
  const defaults = Object.entries(inputSchema.properties ?? {}).flatMap(
    ([key, property]) => {
      const { default: value } = Object(property);
      return key in shown || key === "confirm" || value === undefined
        ? []
        : [[key, value]];
    },
  );
  return {
    ...{ service, tool: name, input: shown },
    ...(defaults.length > 0 && { defaults: Object.fromEntries(defaults) }),
    ...(question && {
      serviceAsks: {
        ...{ from: question.from, title: question.title },
        message: question.message,
        answers: question.choices.map(({ label }) => label),
      },
    }),
  };
}
