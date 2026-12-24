import { ToolError } from "./errors";

/**
 * A later step of a change that takes several. When it fails, what the ones
 * before it did stays, so the error says that too. Otherwise a refusal would
 * read as if nothing had happened. `stays` is undefined for a first step.
 */
export async function withWhatStays<T>(
  stays: string | undefined,
  step: () => Promise<T>,
): Promise<T> {
  try {
    return await step();
  } catch (error) {
    if (!stays || !(error instanceof ToolError)) throw error;
    const { code, message, preview } = error;
    throw new ToolError(code, `${message} ${stays}`, { cause: error, preview });
  }
}
