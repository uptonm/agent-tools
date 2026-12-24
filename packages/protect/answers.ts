import {
  type DeviceAnswer,
  type DeviceRequest,
  hideSecrets,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

/** What both of Protect's APIs answer, and how they refuse. */

const itemSchema = z.looseObject({
  id: z.string(),
  name: z.string().nullish(),
});
export type ProtectItem = z.output<typeof itemSchema>;
export const itemsSchema = z.array(itemSchema);

/** The console itself, as the part of it that records. */
export const recorderSchema = z.looseObject({
  name: z.string().nullish(),
  version: z.unknown().optional(),
});
export type Recorder = z.output<typeof recorderSchema>;

/** A JPEG, or it wasn't a picture. */
export function readPicture({ bytes }: DeviceAnswer): Uint8Array {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return bytes;
  throw new ToolError("upstream", "UniFi Protect didn't send a picture.");
}

/** Checks an answer in JSON, and hides every secret in it. */
export function readAnswer<Schema extends z.ZodType>(
  { bytes }: DeviceAnswer,
  schema: Schema,
): z.output<Schema> {
  const parsed = schema.safeParse(hideSecrets(readJson(bytes)));
  if (parsed.success) return parsed.data;
  throw new ToolError("upstream", "UniFi Protect sent an unexpected answer.", {
    cause: parsed.error,
  });
}

function readJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

const MAYBE_CHANGED =
  " The change may have been made, so check before trying again.";

/** `who` is whom Protect refuses. */
export function refuse(
  status: number,
  effect: DeviceRequest["effect"],
  who: "user" | "API key",
): void {
  if (status >= 200 && status < 300) return;
  if (status === 401 && who === "API key") {
    throw new ToolError(
      "unauthorized",
      "UniFi Protect rejected the API key. Make a new one on the console, and save it on the Connectors page.",
    );
  }
  if (status === 401 || status === 403) {
    throw new ToolError(
      "unauthorized",
      `UniFi Protect doesn't let this ${who} do that.`,
    );
  }
  if (status === 400 || status === 422) {
    throw new ToolError(
      "invalid_input",
      "UniFi Protect refused that. This device may not be able to do it.",
    );
  }
  if (status === 404) {
    throw new ToolError(
      "not_found",
      "UniFi Protect doesn't have that, or this version of it can't do that.",
    );
  }
  if (status === 429) {
    throw new ToolError(
      "rate_limited",
      "UniFi Protect is limiting requests. Wait before trying again.",
    );
  }
  const caution = effect === "write" && status >= 500 ? MAYBE_CHANGED : "";
  throw new ToolError(
    "upstream",
    `UniFi Protect answered with status ${status}.${caution}`,
  );
}
