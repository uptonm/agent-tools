import type { OwnPart, Service } from "@agent-tools/internal";
import { toolboxes } from "../toolboxes";

/** What a tool belongs to: a service, or a part of Agent Tools itself. */
type Name = Service | OwnPart;

const SPELLINGS = new Map([
  ..."AP APs DNS DPI EQ ID IDs IP NVR R2 RADIUS TTL TV URI URL WLAN WLANs"
    .split(" ")
    .map((word) => [word.toLowerCase(), word] as const),
  ["pr", "pull request"],
  ["prs", "pull requests"],
]);

/** Where adding "ed" is wrong, or says too little. */
const PAST = new Map([
  ["control", "controlled"],
  ["get", "read"],
  ["leave", "left"],
  ["modify", "changed"],
  ["notify", "notified"],
  ["power cycle", "power cycled"],
  ["read", "read"],
  ["run", "ran"],
  ["seek", "jumped in"],
  ["send", "sent"],
  ["set", "set"],
  ["take", "took"],
  ["turn off", "turned off"],
  ["turn on", "turned on"],
]);
/** Some tools begin with the part of the service that they are for. */
const PARTS = ["gmail", "calendar", "drive"];

const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const spelled = (name: string) =>
  name
    .replace(/(?<=[a-z])(?=[A-Z])/g, "_")
    .toLowerCase()
    .split("_")
    .map((word) => SPELLINGS.get(word) ?? word);

/** A tool's name without its service. */
const shortName = (service: Name, tool: string) => {
  const start = `${service}_`;
  if (tool.startsWith(start)) return tool.slice(start.length);
  return namedTool(service, tool)?.title?.replaceAll(" ", "_") ?? tool;
};

const toolboxOf = (service: Name) =>
  toolboxes.find((each) => each.service === service);

const namedTool = (service: Name, tool: string) =>
  toolboxOf(service)?.tools.find(({ name }) => name === tool);

const labelOf = (service: Name) => toolboxOf(service)?.label ?? service;

/** "targetDate" and "target_date" as "Target date". */
export function wordsOf(name: string): string {
  return capitalized(spelled(name).join(" "));
}

/** "cloudflare_delete_dns_record" as "delete", "deleted" and "DNS record". A tool that's only a verb is about its service. */
export function deedOf(service: Name, tool: string) {
  const words = spelled(shortName(service, tool));
  const part = PARTS.includes(words[0] ?? "") ? words.shift() : undefined;
  const pair = words.slice(0, 2).join(" ");
  const verb = PAST.has(pair) ? pair : (words[0] ?? "");
  const rest = words.slice(verb.split(" ").length);
  // Not "Calendar calendars".
  if (part && !rest[0]?.startsWith(part)) rest.unshift(capitalized(part));
  return {
    verb,
    past: PAST.get(verb) ?? `${verb}${verb.endsWith("e") ? "d" : "ed"}`,
    what: rest.join(" ") || labelOf(service),
  };
}

/** What the tool calls itself, otherwise "google_gmail_delete_filter" as "Delete Gmail filter". */
export function titleOf(service: Name, tool: string): string {
  const { verb, what } = deedOf(service, tool);
  const own = namedTool(service, tool);
  return own?.title ?? capitalized(`${verb} ${what}`);
}
