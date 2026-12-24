export const TOOL_ERROR_CODES = [
  "invalid_input",
  "confirmation_required",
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

  constructor(code: ToolErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ToolError";
    this.code = code;
  }
}
