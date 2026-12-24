import { open } from "node:fs/promises";

/** Runs other programs, for a while and so that they end with this command. */

/**
 * Ends its whole group once this command isn't there any more, however it
 * ended: then nobody holds the other end of what `cat` reads. So nothing runs
 * on, or waits for a turn that nobody wants.
 */
const ENDS_WITH_US = `exec 3<&0
"$@" 3<&- &
work=$!
(cat <&3 >/dev/null; kill -TERM 0) &
guard=$!
wait $work
code=$?
kill $guard
exit $code`;

/** Runs something and writes all that it says into a file. Returns its exit code. */
export async function runLogged(
  argv: string[],
  { log, cwd }: { log: string; cwd: string },
): Promise<number> {
  // Opened once, or what it prints and its errors would write over each other.
  const file = await open(log, "w");
  const child = Bun.spawn(["sh", "-c", ENDS_WITH_US, "sh", ...argv], {
    ...{ cwd, detached: true },
    stdio: ["pipe", file.fd, file.fd],
  });
  const code = await child.exited;
  child.stdin.end();
  await file.close();
  return code;
}

/** The end of a log says what went wrong. */
export async function failedWith(log: string) {
  const end = (await Bun.file(log).text()).trim().split("\n").slice(-15);
  return new Error(`This failed, and ${log} has it all:\n${end.join("\n")}`);
}
