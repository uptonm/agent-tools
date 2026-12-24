import { ToolError } from "@agent-tools/internal";
import { readFlags } from "../args";
import { asRoot } from "./as-root";
import { asService } from "./as-root/as-service";
import { AS_ROOT, AS_SERVICE } from "./as-root/job";
import { EXIT } from "./commands/exit";
import { install } from "./commands/install";
import { logs } from "./commands/logs";
import { status } from "./commands/status";
import { uninstall } from "./commands/uninstall";
import { upgrade } from "./commands/upgrade";
import { FLAGS, isCommand, usage } from "./help";
import { checkSystem } from "./look/system";
import { createReport } from "./report";

/** `agent-tools home-connection <command>`: Home Connection on this machine. */
export async function homeConnection([name, ...argv]: string[]): Promise<void> {
  if (name === AS_ROOT) return asRoot();
  if (name === AS_SERVICE) return asService();
  if (!name || name === "--help") return console.log(usage());
  if (!isCommand(name)) {
    throw new ToolError(
      "invalid_input",
      `There's no home-connection ${name}.\n\n${usage()}`,
    );
  }
  if (argv.includes("--help")) return console.log(usage(name));
  const flags = readFlags(
    argv,
    Object.fromEntries(
      FLAGS[name].map((flag) => [flag, { type: "boolean" } as const]),
    ),
  );
  const report = createReport(flags.json === true);
  const commands = {
    install: () => install(flags, report),
    status: () => status(report),
    upgrade: () => upgrade(report),
    logs: () => logs(flags),
    uninstall: () => uninstall(flags, report),
  };
  try {
    await checkSystem();
    process.exitCode = await commands[name]();
  } catch (error) {
    if (!flags.json || !(error instanceof ToolError)) throw error;
    report({ event: "failed", code: error.code, message: error.message });
    process.exitCode = EXIT.failed;
  }
}
