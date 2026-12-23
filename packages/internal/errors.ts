export type ToolErrorCode =
  "invalid_input" | "missing_key" | "unauthorized" | "upstream";

/** A failure the caller can act on. Its message is shown as is, so never put a key in it. */
export class ToolError extends Error {
  readonly code: ToolErrorCode;

  constructor(code: ToolErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ToolError";
    this.code = code;
  }
}
