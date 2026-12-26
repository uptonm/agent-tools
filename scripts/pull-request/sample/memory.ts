const LIMITS = [
  "--user",
  "--scope",
  "--quiet",
  "--collect",
  "-p",
  "MemoryMax=3G",
  "-p",
  "MemorySwapMax=0",
];

export async function previewMemory(): Promise<string[]> {
  const choom = Bun.which("choom");
  const command = choom ? [choom, "-n", "800", "--"] : [];
  const systemd = Bun.which("systemd-run");
  if (systemd) {
    const probe = Bun.spawn([systemd, ...LIMITS, "true"], {
      stdio: ["ignore", "ignore", "ignore"],
    });
    if ((await probe.exited) === 0) {
      // An enclosing scope may already have the default name.
      command.push(
        systemd,
        `--unit=agent-tools-preview-${process.pid}`,
        ...LIMITS,
      );
    }
  }
  return command;
}
