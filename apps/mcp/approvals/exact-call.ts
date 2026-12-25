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

/**
 * A call exactly as it would run, for an agent that the owner lets read
 * Approvals. Of a secret there's only its length, as on the owner's own page.
 * What's there now isn't in it: that would be a look into the service.
 */
export function exactCall(
  { service, input, question }: SavedRequest,
  { name, inputSchema, secretInputs }: Tool,
) {
  const { confirm: _, ...given } = Object(input) as Record<string, unknown>;
  const shown = Object.entries(given).map(([key, value]) => {
    if (secretInputs?.includes(key)) return [key, secretOf(textOf(value))];
    if (isFileInput(inputSchema, key)) return [key, fileOf(textOf(value))];
    return [key, value];
  });
  const defaults = Object.entries(inputSchema.properties ?? {}).flatMap(
    ([key, property]) => {
      const { default: value } = Object(property);
      return key in given || key === "confirm" || value === undefined
        ? []
        : [[key, value]];
    },
  );
  return {
    ...{ service, tool: name, input: Object.fromEntries(shown) },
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
