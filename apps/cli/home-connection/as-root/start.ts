import { realpath } from "node:fs/promises";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { rootEventSchema } from "../events";
import { SUDO } from "../look/system";
import { findOtherWriters } from "../other-writers";
import type { Report } from "../report";
import { runSelf } from "./children";
import { AS_ROOT, type Job, startedSchema } from "./job";

/**
 * Runs a job as root, in one process, so that sudo asks at most once. sudo reads
 * the password itself. Returns whether everything worked. If not, the reason
 * was reported.
 */
export async function runAsRoot(job: Job, report: Report): Promise<boolean> {
  const file = await realpath(process.execPath);
  const open = await findOtherWriters(file, process.getuid?.() ?? 0);
  if (open) {
    throw new ToolError(
      "invalid_input",
      `Other users of this machine can change ${open}, so this can't run as root. Nothing was changed.`,
    );
  }
  // Without a terminal, sudo would wait for a password that nobody can type.
  const ask = process.stdin.isTTY ? [] : ["--non-interactive"];
  let hasStarted = false;
  let hasFailed = false;
  const stopping = new AbortController();
  const stop = () => {
    if (stopping.signal.aborted) return;
    if (hasStarted) report({ event: "stopping" });
    stopping.abort();
  };
  const signals = ["SIGINT", "SIGTERM"] as const;
  for (const signal of signals) process.on(signal, stop);
  const exitCode = await runSelf(
    [SUDO, ...ask, "--", file, "home-connection", AS_ROOT],
    job,
    z.union([startedSchema, rootEventSchema]),
    (event) => {
      if (event.event === "started") {
        hasStarted = true;
        return;
      }
      hasFailed ||= event.event === "failed";
      report(event);
    },
    stopping.signal,
  );
  for (const signal of signals) process.off(signal, stop);
  if (hasStarted && stopping.signal.aborted) return false;
  if (hasFailed) return false;
  if (exitCode === 0) return true;
  throw new ToolError(
    "internal",
    hasStarted
      ? "The part that runs as root stopped before it was done. To go on from there, run the same command again."
      : "sudo didn't allow it, so nothing was changed.",
  );
}
