/** For a program that may be interrupted when the user stops. */
const stopping = new AbortController();
export const { signal: stopSignal } = stopping;

let unfinished: Promise<unknown> | undefined;

/**
 * Ends this process, because the user pressed ctrl-c or is gone. Something that
 * would leave a mess is finished first, and nothing after it starts.
 */
export async function stop(): Promise<never> {
  stopping.abort();
  await unfinished?.catch(() => {});
  process.exit(1);
}

/** Runs something that would leave a mess when it's cut off. */
export async function toItsEnd<T>(run: () => Promise<T>): Promise<T> {
  // `stop` is about to end the process.
  if (stopSignal.aborted) await new Promise(() => {});
  const running = run();
  unfinished = running;
  return running;
}
