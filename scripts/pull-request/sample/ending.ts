import { rm } from "node:fs/promises";
import type { Subprocess } from "bun";

const STOPS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

interface Ways {
  /** Ends the command and all that it follows, and deletes its folder. */
  end: (words: string) => Promise<never>;
  /** Ends this program with the command, and all that it started. It needs a group of its own: `detached`. */
  follow: <Child extends Subprocess>(child: Child) => Child;
}

/** Does something that ends as a whole, also with Ctrl+C. When it fails, its folder stays, for whoever reads the log. */
export async function endAsOne(
  folder: string,
  run: (ways: Ways) => Promise<void>,
): Promise<void> {
  const running = new Set<Subprocess>();
  let ending: Promise<never> | undefined;

  async function finish(words: string): Promise<never> {
    console.log(words);
    const children = [...running];
    for (const { pid } of children) process.kill(-pid, "SIGKILL");
    await Promise.all(children.map(({ exited }) => exited));
    // What they had started may take a moment longer to be gone.
    await rm(folder, { recursive: true, maxRetries: 20, retryDelay: 100 });
    process.exit(0);
  }

  /** The first call counts. Ctrl+C comes twice: from the terminal, and from `bun run`. */
  function end(words: string): Promise<never> {
    ending ??= finish(words);
    return ending;
  }
  for (const signal of STOPS) process.on(signal, () => void end("Stopped."));
  try {
    await run({
      end,
      follow(child) {
        running.add(child);
        // Its number may be another program's by the time this ends.
        child.exited.then(() => running.delete(child));
        return child;
      },
    });
  } catch (error) {
    // Whatever fails because it was ended isn't a failure.
    if (ending) await ending;
    throw error;
  }
}
