import { access, readFile } from "node:fs/promises";
import { ToolError } from "@agent-tools/internal";
import type { Finding } from "../events";

export const SUDO = "/usr/bin/sudo";

export const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

const BY_HAND = "docs/setup.md has the way by hand.";

const refuse = (why: string) => {
  throw new ToolError("invalid_input", `${why} Nothing was changed.`);
};

/** Throws in one sentence what makes this machine the wrong one for any of the commands. */
export async function checkSystem(): Promise<void> {
  if (process.platform === "darwin") {
    refuse(
      "Home Connection can't be set up on a Mac: it needs Linux with systemd.",
    );
  }
  // What systemd itself says to look at: man sd_booted.
  if (process.platform !== "linux" || !(await exists("/run/systemd/system"))) {
    refuse(
      `Home Connection can't be set up here: it needs Linux with systemd. ${BY_HAND}`,
    );
  }
}

/** Throws in one sentence why nothing can be changed on this machine by whoever runs this. */
export async function checkUser(): Promise<void> {
  if (process.getuid?.() === 0) {
    refuse(
      "Run this as your own user and without sudo: it asks for sudo itself.",
    );
  }
  if (!(await exists(SUDO))) {
    refuse(`This needs sudo, which isn't on this machine. ${BY_HAND}`);
  }
}

/** Debian 13, from a file like `NAME="Debian GNU/Linux"`. */
export function nameIn(osRelease: string): string {
  const value = (key: string) =>
    osRelease.match(new RegExp(`^${key}="?([^"\n]*)"?$`, "m"))?.[1];
  return [value("NAME")?.replace(" GNU/Linux", ""), value("VERSION_ID")]
    .filter(Boolean)
    .join(" ");
}

export async function findSystem(): Promise<Finding> {
  const about = "system";
  const release = await readFile("/etc/os-release", "utf8").catch(() => "");
  const name = `${nameIn(release) || "Linux"} with systemd, ${process.arch}`;
  if (await exists("/usr/bin/apt-get")) {
    return { event: "found", about, state: "ok", text: name };
  }
  return {
    ...{ event: "found", about, state: "problem" },
    text: `${name}, but without apt, which installs cloudflared`,
    fix: BY_HAND,
  };
}
