import { COMMAND, type World } from "../world";

/** The machine starts again, and nobody signs in on it. */
export async function reboot(world: World) {
  const { machine, standIn, check, mike, installAtTerminal } = world;
  await installAtTerminal();
  await machine.restart(standIn);
  const deadline = Date.now() + 90_000;
  let status = await mike(`${COMMAND} status`);
  while (status.exitCode !== 0 && Date.now() < deadline) {
    await Bun.sleep(3_000);
    status = await mike(`${COMMAND} status`);
  }
  check("it's online again by itself", status.exitCode === 0, status.stdout);
}
