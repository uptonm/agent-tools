import { ToolError, type ToolErrorCode } from "@agent-tools/internal";
import { z } from "zod";

const refusalSchema = z.object({
  error: z.object({ message: z.string(), reason: z.string().optional() }),
});

export const signInEnded = () =>
  new ToolError(
    "unauthorized",
    "The sign-in at Spotify has ended. Connect it again on the Connectors page.",
  );

/** Spotify said no, and it could be to this one thing or to the whole app. */
export class Forbidden extends ToolError {
  constructor(message: string) {
    super("unauthorized", message);
  }
}

/**
 * Why the player didn't do something. Spotify no longer documents these, and
 * still sends them.
 */
const PLAYER: Record<string, [ToolErrorCode, string]> = {
  NO_ACTIVE_DEVICE: [
    "not_found",
    "Spotify isn't in use on any device. Open it on one, or name one that spotify_list_devices shows.",
  ],
  PREMIUM_REQUIRED: [
    "not_allowed",
    "Spotify only lets an account with Premium control what's playing.",
  ],
  VOLUME_CONTROL_DISALLOW: [
    "not_allowed",
    "That device doesn't let Spotify set its volume.",
  ],
};

/** Spotify's refusal in words for the caller, or undefined when it gave none. */
export function explain(body: unknown, status: number): ToolError | undefined {
  const { message = "", reason = "" } =
    refusalSchema.safeParse(body).data?.error ?? {};
  if (reason === "QUOTA_EXCEEDED") {
    return new ToolError(
      "rate_limited",
      "The Spotify account's quota is used up. Trying again soon won't help. If this lasts longer than a day, Spotify has probably blocked the app: https://developer.spotify.com/dashboard shows it. Everything else in Agent Tools goes on working.",
    );
  }
  const known = PLAYER[reason];
  if (known) return new ToolError(...known);
  if (/restriction violated/i.test(message)) {
    return new ToolError(
      "not_allowed",
      "Spotify can't do that right now. It says so when it's already that way, such as pausing what's already paused, or when the device or what's playing doesn't allow it.",
    );
  }
  if (/insufficient client scope/i.test(message)) {
    return new ToolError(
      "unauthorized",
      "Spotify wasn't asked for this when it was connected, so nothing was done. Connect it again on the Connectors page.",
    );
  }
  switch (status) {
    case 400:
      return message
        ? new ToolError("invalid_input", `Spotify: ${message}`)
        : undefined;
    case 401:
      return signInEnded();
    case 403:
      return new Forbidden(`Spotify: ${message || "Forbidden"}`);
    case 404:
      return /device/i.test(message)
        ? new ToolError(
            "not_found",
            "Spotify doesn't reach that device any more. spotify_list_devices shows those that it does.",
          )
        : new ToolError(
            "not_found",
            "Spotify has no such item, or doesn't show it to apps.",
          );
    default:
      return undefined;
  }
}
