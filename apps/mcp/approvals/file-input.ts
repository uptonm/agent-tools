import type { Tool } from "@agent-tools/internal";

/** Whether an input takes a file, as one made with `fileInput` does. */
export const isFileInput = (
  { properties = {} }: Tool["inputSchema"],
  name: string,
): boolean => Object(properties[name]).contentEncoding === "base64";
