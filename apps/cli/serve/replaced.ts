import { stat } from "node:fs/promises";

const CHECK_MS = 5_000;
/** Longer than any call may take. */
const FINISH_MS = 60_000;

/** Which file is at a path, and whether it's still being written. Undefined when there's none. */
async function identify(path: string) {
  const file = await stat(path).catch(() => undefined);
  return (
    file && {
      id: `${file.dev}:${file.ino}`,
      state: `${file.size}:${file.mtimeMs}`,
    }
  );
}

async function untilReplaced(path: string): Promise<void> {
  const own = await identify(path);
  let last = own;
  for (;;) {
    await Bun.sleep(CHECK_MS);
    const now = await identify(path);
    const isSettled = now?.id === last?.id && now?.state === last?.state;
    if (now && now.id !== own?.id && isSettled) return;
    last = now;
  }
}

/** systemd names the process it started itself. A shell that inherits this has another ID. */
const isStartedBySystemd = () =>
  // biome-ignore lint/plugin: not a key, and only systemd can say this.
  process.env.SYSTEMD_EXEC_PID === String(process.pid);

/**
 * After an upgrade, this process still runs the old CLI. Under systemd it ends,
 * once its running calls are done, and systemd starts the new one.
 */
export async function restartWhenReplaced(server: {
  stop(): Promise<void>;
}): Promise<void> {
  await untilReplaced(process.execPath);
  if (!isStartedBySystemd()) {
    console.log("This CLI was replaced. Restart agent-tools serve to use it.");
    return;
  }
  console.log("This CLI was replaced. Restarting.");
  await Promise.race([server.stop(), Bun.sleep(FINISH_MS)]);
  process.exit(0);
}
