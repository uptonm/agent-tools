import { ToolError } from "@agent-tools/internal";

/** A download that sends nothing for this long has stopped. */
const STALLED_MS = 30_000;

/** The bytes at an address. The address is a key while it lasts, so no error may name it. */
export async function* download(url: string): AsyncGenerator<Uint8Array> {
  const stalled = new AbortController();
  const timer = setTimeout(() => stalled.abort(), STALLED_MS).unref();
  try {
    const response = await fetch(url, { signal: stalled.signal });
    if (!response.ok || !response.body) throw new Error();
    for await (const chunk of response.body) {
      timer.refresh();
      yield chunk;
    }
  } catch {
    throw new ToolError(
      "upstream",
      "The download stopped before it was complete, so nothing was changed. Try again.",
    );
  } finally {
    clearTimeout(timer);
  }
}
