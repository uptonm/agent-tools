import type { Tool } from "@agent-tools/internal";
import { z } from "zod";

/** Whether an input takes a file, as one made with `fileInput` does. */
export const isFileInput = (
  { properties = {} }: Tool["inputSchema"],
  name: string,
): boolean => Object(properties[name]).contentEncoding === "base64";

/** The bytes of a file that a call sends. Only of what the tool calls a file: a password can look like one, and nobody gets to see that. */
export function fileIn(
  { inputSchema, secretInputs }: Tool,
  input: unknown,
  name: string,
) {
  if (!isFileInput(inputSchema, name) || secretInputs?.includes(name)) return;
  const { data: file } = z.base64().safeParse(Object(input)[name]);
  return file ? Buffer.from(file, "base64") : undefined;
}
