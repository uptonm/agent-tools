import { ToolError } from "./errors";

/**
 * Makes a value safe to be one part of an address's path. Escaping leaves `.`
 * and `..` alone, and an address with those, or with an empty part, leads
 * somewhere else.
 */
export function pathPart(value: string): string {
  if (value === "" || value === "." || value === "..") {
    throw new ToolError("invalid_input", `"${value}" is not a valid ID.`);
  }
  return encodeURIComponent(value);
}
