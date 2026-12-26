import { TextLink } from "@agent-tools/design-kit";
import { soundTypeOf, type Tool } from "@agent-tools/internal";
import type { ReactNode } from "react";
import { isFileInput } from "../../../approvals/file-input";
import type { SavedRequest } from "../../../db/approvals";
import { wordsOf } from "../../../services/words";
import { isFolded, Untrusted } from "../../untrusted";

/** Longer than this, or with a second line, a value gets a card of its own. */
const SHORT_CHARACTERS = 80;

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value);

const isShort = (text: string) =>
  text.length <= SHORT_CHARACTERS && !text.includes("\n");

export interface Inputs {
  /** One line each. */
  short: { label: string; value: ReactNode }[];
  /** Such as a message. */
  long: { name: string; text: string }[];
  /** The names of what can't be seen in full without opening it. */
  outOfSight: string[];
  leftOut: { name: string; description?: string }[];
}

/** "comment on issue ENG-18". Undefined once its values are deleted, or when the tool wouldn't take them any more. */
export function actionOf(
  { input }: SavedRequest,
  tool: Tool | undefined,
): string | undefined {
  if (input === undefined) return undefined;
  try {
    return tool?.actionOf?.(input);
  } catch {
    return undefined;
  }
}

/** What the agent called the tool with, and what the tool has for the rest. */
export function readInputs(
  { id, input }: SavedRequest,
  { inputSchema, secretInputs, inputForApproval }: Tool,
): Inputs {
  const { confirm: _, ...given } = Object(input) as Record<string, unknown>;
  const inputs: Inputs = { short: [], long: [], outOfSight: [], leftOut: [] };
  for (const [key, value] of Object.entries(given)) {
    const name = wordsOf(key);
    const secret = secretInputs?.includes(key);
    const text = textOf(
      !secret && inputForApproval ? inputForApproval(key, value, given) : value,
    );
    if (secret) {
      inputs.short.push({
        label: name,
        value: `A secret with ${text.length} ${text.length === 1 ? "character" : "characters"}. Nobody gets to see it here.`,
      });
    } else if (isFileInput(inputSchema, key)) {
      const path = `/approvals/${id}/file/${key}`;
      inputs.short.push({
        label: name,
        value: <File path={path} text={text} />,
      });
      inputs.outOfSight.push(name);
    } else if (isShort(text)) {
      inputs.short.push({ label: name, value: <Untrusted text={text} /> });
    } else {
      inputs.long.push({ name, text });
      if (isFolded(text)) inputs.outOfSight.push(name);
    }
  }
  for (const [key, property] of Object.entries(inputSchema.properties ?? {})) {
    if (key === "confirm" || key in given) continue;
    const name = wordsOf(key);
    const { default: value, description } = Object(property);
    if (value === undefined) inputs.leftOut.push({ name, description });
    else inputs.short.push({ label: name, value: <Default value={value} /> });
  }
  return inputs;
}

const Default = ({ value }: { value: unknown }) => (
  <span>
    {textOf(value)}{" "}
    <span className="ls-help">
      The agent left this out, so it's the default.
    </span>
  </span>
);

function File({ path, text }: { path: string; text: string }) {
  const bytes = Buffer.from(text, "base64");
  const { extension } = soundTypeOf(bytes) ?? {};
  return (
    <span>
      A file of {Math.ceil(bytes.length / 1000).toLocaleString("en")} KB.{" "}
      {extension ? `Its type is ${extension}.` : "Its type is unknown."}{" "}
      <TextLink href={path} download inline>
        Download it to check
      </TextLink>
    </span>
  );
}
