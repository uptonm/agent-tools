import { ToolError } from "@agent-tools/internal";
import { emit, reportFailure } from "./emit";
import { install } from "./install";
import { jobSchema, readJob } from "./job";
import { stop } from "./stop";
import { uninstall } from "./uninstall";
import { upgrade } from "./upgrade";

/** Does one job as root, for the process that started this one through sudo. */
export async function asRoot(): Promise<void> {
  if (process.getuid?.() !== 0) {
    throw new ToolError(
      "invalid_input",
      "Only install and the others use this.",
    );
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, stop);
  }
  emit({ event: "started" });
  // Whatever the user has set: what this makes is for everyone to read, and for root to change.
  process.umask(0o022);
  await reportFailure(undefined, async () => {
    const job = await readJob(jobSchema, stop);
    switch (job.action) {
      case "install":
        return install(job, emit);
      case "upgrade":
        return upgrade(job.login, emit);
      case "uninstall":
        return uninstall(emit);
    }
  });
  // The pipe from the parent is still open.
  process.exit();
}
