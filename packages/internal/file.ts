import { z } from "zod";
import { ToolError } from "./errors";

/** Vercel caps a request and a response at 4.5 MB, and base64 adds a third. */
const MAX_BYTES = 3_000_000;
const MAX_BASE64 = Math.ceil(MAX_BYTES / 3) * 4;

const fileSchema = z.object({
  name: z.string().min(1),
  mimeType: z.string().min(1),
  base64: z.base64(),
});

/** What a tool with `returnsFile` returns: the file, next to any other fields. */
export const fileOutputSchema = z.looseObject({ file: fileSchema });

/** An input field for a file's bytes. On the CLI, its flag takes a path. */
export const fileInput = () => z.base64().max(MAX_BASE64);

export function checkFileSize(name: string, bytes: number): void {
  if (bytes <= MAX_BYTES) return;
  const size = Math.ceil(bytes / 100_000) / 10;
  throw new ToolError(
    "invalid_input",
    `${name} is ${size} MB. The limit is ${MAX_BYTES / 1_000_000} MB.`,
  );
}

/** A file for a tool to return. */
export function toolFile(
  name: string,
  mimeType: string,
  bytes: Uint8Array,
): z.output<typeof fileSchema> {
  checkFileSize(name, bytes.byteLength);
  return { name, mimeType, base64: Buffer.from(bytes).toString("base64") };
}
