import type { Event, Step } from "./events";
import type { Present } from "./look/present";
import {
  CLI_FILE,
  CLOUDFLARE_HOST,
  CLOUDFLARE_KEYRING,
  CLOUDFLARE_SOURCE,
  RECORD_FILE,
  SERVICE,
  UNIT_FILE,
  USER,
  USER_FOLDER,
} from "./names";

/** The steps that are still to do, in order. What is there and right isn't touched. */
export function planOf(present: Present, isOnline: boolean): Step[] {
  const { cli, user, hasFolder, cloudflared, unit, isUnitCurrent, service } =
    present;
  const steps: Step[] = [];
  if (cli === "missing") steps.push("cli");
  if (user === "missing" || (user === "ours" && !hasFolder)) steps.push("user");
  if (!cloudflared) steps.push("cloudflared");
  // An older install made it, and nobody has changed it since.
  const isOldUnit = unit === "ours" && !isUnitCurrent;
  if (unit === "missing" || isOldUnit) steps.push("unit");
  // Only its user can see whether the sign-in works. And after half an hour
  // without a tunnel, `serve` only looks for one again when it's restarted.
  const isDone = service.isActive && service.isEnabled && isOnline;
  if (steps.length > 0 || !isDone) steps.push("sign-in", "start");
  return steps;
}

const WRITES: Partial<Record<Step, string[]>> = {
  cloudflared: [CLOUDFLARE_SOURCE, CLOUDFLARE_KEYRING],
  unit: [UNIT_FILE],
};

/** All that will change, for the user to agree to. */
export function describePlan(steps: Step[], release: number): Event {
  const has = (step: Step) => steps.includes(step);
  const lines: { name: string; text: string }[] = [];
  const add = (name: string, text: string) => lines.push({ name, text });

  if (has("cli")) add(`agent-tools v${release}`, CLI_FILE);
  if (has("user"))
    add("A user for it", `${USER}, with the folder ${USER_FOLDER}`);
  if (has("cloudflared")) {
    add("cloudflared", `from Cloudflare's own packages, ${CLOUDFLARE_HOST}`);
  }
  if (has("unit")) add("A service", `${SERVICE}, starts with the machine`);
  if (has("user")) add("A sign-in", "you open a link and press Connect");
  else add("The sign-in", "checked, and made again if it doesn't work");
  if (!has("unit")) add("The service", "started again");

  const files = steps.flatMap((step) => WRITES[step] ?? []);
  return {
    event: "planned",
    title: has("cli") && has("user") ? "This will be made:" : "Still to do:",
    lines,
    notes: [
      "It writes these files too. The last one lists what was made, for uninstall:",
      ...[...files, RECORD_FILE].map((path) => `  ${path}`),
      "",
      "This needs sudo, which may ask for your password.",
    ],
  };
}
