import { readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import {
  checkFileSize,
  fileOutputSchema,
  ToolError,
} from "@agent-tools/internal";

/** Reads a file for a tool's input. */
export async function readFileFlag(
  name: string,
  path: string,
): Promise<string> {
  const bytes = await readFile(path).catch((cause) => {
    throw new ToolError("invalid_input", `--${name}: can't read ${path}.`, {
      cause,
    });
  });
  checkFileSize(path, bytes.byteLength);
  return bytes.toString("base64");
}

/** Saves the file a tool returned, and describes it. */
export async function saveFile(output: unknown, out?: string) {
  const { file, ...rest } = fileOutputSchema.parse(output);
  const bytes = Buffer.from(file.base64, "base64");
  // The service chose the name, so it can't pick a folder, hide the file or
  // replace one. Only --out can.
  const path =
    out ??
    (basename(file.name.replaceAll("\\", "/")).replace(/^\.+/, "") || "file");
  await writeFile(path, bytes, { flag: out ? "w" : "wx" }).catch((cause) => {
    const why = cause.code === "EEXIST" ? "It already exists. " : "";
    throw new ToolError(
      "invalid_input",
      `Can't write ${path}. ${why}Choose another place with --out.`,
      { cause },
    );
  });
  return { ...rest, path: resolve(path), bytes: bytes.byteLength };
}

/** The bytes alone, for --stdout. */
export function fileBytes(output: unknown): Uint8Array {
  return Buffer.from(fileOutputSchema.parse(output).file.base64, "base64");
}
