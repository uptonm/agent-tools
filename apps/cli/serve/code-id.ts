declare const SERVE_CODE_ID: string | undefined;

/**
 * Names the code this `serve` runs, so the hosted app can tell that the box
 * was built from other code than its own. Filled in by the build, from
 * print-code-id.ts.
 */
export const codeId =
  typeof SERVE_CODE_ID === "string" ? SERVE_CODE_ID : "not-built";
