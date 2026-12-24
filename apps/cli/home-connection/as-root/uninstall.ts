import { rm } from "node:fs/promises";
import type { RootEvent } from "../events";
import { lookAtPresent } from "../look/present";
import { USER } from "../names";
import { planRemoval, type Removal } from "../removal";
import { runSystem, trySystem } from "../system-program";
import { UNIT_NAME } from "../unit";
import { reportFailure } from "./emit";
import { forgetAll } from "./notes";
import { toItsEnd } from "./stop";

const SYSTEMCTL = "/usr/bin/systemctl";

async function stopService(): Promise<string> {
  await runSystem(SYSTEMCTL, ["disable", "--now", "--quiet", UNIT_NAME]);
  return "The service is stopped";
}

async function removeUser(): Promise<string> {
  await runSystem("/usr/sbin/userdel", ["--remove", USER]);
  return `The user ${USER} is gone`;
}

async function removeCloudflared(): Promise<string> {
  const { exitCode } = await trySystem("/usr/bin/dpkg-query", [
    "--show",
    "cloudflared",
  ]);
  // Unlike apt, dpkg refuses when another package needs it.
  if (exitCode === 0)
    await runSystem("/usr/bin/dpkg", ["--remove", "cloudflared"]);
  return "cloudflared is gone";
}

/** Deletes names, never what a link leads to. Only root can write in these folders. */
async function removeFiles(files: string[]): Promise<string> {
  for (const path of files) await rm(path, { force: true });
  await runSystem(SYSTEMCTL, ["daemon-reload"]);
  return "The files are gone";
}

const NAMES: { [step in Removal]: string } = {
  service: "The service",
  user: "The user",
  cloudflared: "cloudflared",
  files: "The files",
};

/** Takes away what `install` made. The list goes last, so a second run finishes what this one can't. */
export async function uninstall(
  emit: (event: RootEvent) => void,
): Promise<void> {
  const { steps, files } = planRemoval(await lookAtPresent());
  const removers: { [step in Removal]: () => Promise<string> } = {
    service: stopService,
    user: removeUser,
    cloudflared: removeCloudflared,
    files: () => removeFiles(files),
  };
  for (const step of steps) {
    const worked = await reportFailure(NAMES[step], async () =>
      emit({ event: "done", step, text: await toItsEnd(removers[step]) }),
    );
    if (!worked) return;
  }
  await forgetAll();
}
