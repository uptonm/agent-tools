import { fileOutputSchema, type ToolResult } from "@agent-tools/internal";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

function text(value: string) {
  return { type: "text" as const, text: value };
}

/** A returned file goes in a block of its own, so agents see images as images. */
export function toMcp(result: ToolResult): CallToolResult {
  if (!result.ok) {
    const { code, message } = result.error;
    return { isError: true, content: [text(`${code}: ${message}`)] };
  }
  const withFile = fileOutputSchema.safeParse(result.output);
  if (!withFile.success) {
    return { isError: false, content: [text(JSON.stringify(result.output))] };
  }
  const { file, ...rest } = withFile.data;
  const { name, mimeType, base64 } = file;
  const uri = `file:///${encodeURIComponent(name)}`;
  return {
    isError: false,
    content: [
      text(JSON.stringify({ ...rest, file: { name, mimeType } })),
      mimeType.startsWith("image/")
        ? { type: "image", data: base64, mimeType }
        : { type: "resource", resource: { uri, mimeType, blob: base64 } },
    ],
  };
}
