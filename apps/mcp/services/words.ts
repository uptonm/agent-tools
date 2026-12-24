import type { Service } from "@agent-tools/internal";

const SPELLINGS = new Map([
  ..."AP APs DNS DPI EQ ID IDs NVR TTL TV URI URL WLAN WLANs"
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
  ["run", "ran"],
  ["seek", "jumped"],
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
const shortName = (service: Service, tool: string) => {
  const start = `${service}_`;
  return tool.startsWith(start) ? tool.slice(start.length) : tool;
};

/** "targetDate" and "target_date" as "Target date". */
export function wordsOf(name: string): string {
  return capitalized(spelled(name).join(" "));
}

/** "cloudflare_delete_dns_record" as "Delete DNS record". */
export const titleOf = (service: Service, tool: string): string =>
  wordsOf(shortName(service, tool));

/** "cloudflare_delete_dns_record" as "delete", "deleted" and "DNS record". */
export function deedOf(service: Service, tool: string) {
  const words = spelled(shortName(service, tool));
  const part = PARTS.includes(words[0] ?? "") ? words.shift() : undefined;
  const pair = words.slice(0, 2).join(" ");
  const verb = PAST.has(pair) ? pair : (words[0] ?? "");
  const rest = words.slice(verb.split(" ").length);
  if (part) rest.unshift(capitalized(part));
  return {
    verb,
    past: PAST.get(verb) ?? `${verb}${verb.endsWith("e") ? "d" : "ed"}`,
    what: rest.join(" "),
  };
}
