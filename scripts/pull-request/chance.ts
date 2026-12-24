/**
 * What's another one each time, although nothing changed: a pattern, and what
 * stands there instead. For pages and for what the CLI prints.
 */
export const CHANCE: readonly (readonly [string, string])[] = [
  // The fakes listen wherever there's room.
  ["(localhost|127\\.0\\.0\\.1):\\d{4,5}", "$1:8000"],
  // The end of a key that Agent Tools made up.
  ["••••[\\w-]{4}", "••••abcd"],
  // What the setup makes on Cloudflare has a name of its own each time.
  ["(agent-tools-[a-z-]*)[0-9a-f]{16}\\b", "$1abcdef0123456789"],
  ["[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", "<id>"],
  // It all happens in the same minute, but not in the same second.
  ["(\\dT\\d\\d:\\d\\d):\\d\\d(\\.\\d+)?", "$1:00"],
  // The same as a number of milliseconds.
  ["(?<=\\b1[789]\\d{6})\\d{5}\\b", "00000"],
];

export const withoutChance = (text: string) =>
  CHANCE.reduce(
    (all, [pattern, same]) => all.replaceAll(new RegExp(pattern, "g"), same),
    text,
  );

/** A path on this machine is nobody's business in a pull request. Only its end stays. */
export const withoutPaths = (text: string) =>
  text.replaceAll(
    /(?<![\w.:/])\/(?:home|root|tmp|var|Users|private)\/[^\s"'`<>(),:]*/g,
    (path) => `…/${path.split("/").at(-1)}`,
  );
