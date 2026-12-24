export const TOOL_ERROR_CODES = [
  "invalid_input",
  "confirmation_required",
  "approval_required",
  "not_allowed",
  "not_found",
  "ambiguous",
  "missing_key",
  "unauthorized",
  "rate_limited",
  "home_box_offline",
  "home_box_outdated",
  "upstream",
  "signed_out",
  "internal",
] as const;

export type ToolErrorCode = (typeof TOOL_ERROR_CODES)[number];

/** A failure the caller can act on. Its message is shown as is, so never put a key in it. */
export class ToolError extends Error {
  readonly code: ToolErrorCode;
  /** More for the caller, such as what a service answered. Never logged. */
  readonly preview: string | undefined;

  constructor(
    code: ToolErrorCode,
    message: string,
    options?: ErrorOptions & { preview?: string | undefined },
  ) {
    super(message, options);
    this.name = "ToolError";
    this.code = code;
    this.preview = options?.preview;
  }
}

/**
 * A service's clear no to this server's own app. It stops a deploy, so throw it
 * only for the service's own words. A bare 403 may come from a firewall, and
 * says nothing about the app.
 */
export class AppRefused extends ToolError {
  constructor(message: string) {
    super("unauthorized", message);
  }
}

/** What the caller sees of a failure, in the CLI and over MCP alike. */
export const describeError = ({
  code,
  message,
  preview,
}: Pick<ToolError, "code" | "message"> & { preview?: string | undefined }) =>
  `${code}: ${message}${preview ? `\n${preview}` : ""}`;
