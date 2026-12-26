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

/** What the caller gave, without what nobody may see. */
function givenIn(
  input: unknown,
  { inputSchema, secretInputs }: Tool,
): [string, unknown][] {
  const { confirm: _, ...given } = Object(input) as Record<string, unknown>;
  return Object.entries(given).map(([key, value]) => {
    if (secretInputs?.includes(key)) return [key, secretOf(textOf(value))];
    if (isFileInput(inputSchema, key)) return [key, fileOf(textOf(value))];
    return [key, value];
  });
}

/** As many characters of one input as a line has room for, so that a long one leaves room for the others. */
const MOST_OF_ONE = 80;

const cut = (text: string) => {
  const characters = Array.from(text);
  return characters.length > MOST_OF_ONE
    ? `${characters.slice(0, MOST_OF_ONE).join("")}…`
    : text;
};

/**
 * "issue: ENG-18, limit: 5", for a tool that has no `action`, such as every
 * read. A private text is only there with its length, as in the activity log.
 * Undefined without any input.
 */
export function inputsOf(
  { input }: Pick<SavedRequest, "input">,
  tool: Tool,
): string | undefined {
  const parts = givenIn(input, tool).map(([key, value]) => {
    const { notShown } = Object(value) as { notShown?: string };
    const isPrivate = tool.privateInputs?.includes(key);
    const { length } = textOf(value);
    const shown = isPrivate ? `${length} characters` : cut(textOf(value));
    return `${key}: ${notShown ?? shown}`;
  });
  return parts.length > 0 ? parts.join(", ") : undefined;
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
