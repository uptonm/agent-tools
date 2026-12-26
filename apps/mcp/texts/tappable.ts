import { hasHidden } from "./hidden";

/** An address in a plain text that's safe to offer. */
export interface Tappable {
  /** Where it stands in the text. */
  readonly start: number;
  readonly end: number;
  /** Where it goes, as a browser reads it: only plain letters, with "xn--" for all others. */
  readonly address: string;
}

/**
 * An address of any kind, up to the next gap. What's in another kind belongs to
 * it, as in "ftp://a.example/https://b.example" or "magnet:?xs=https://…", and
 * "git-https://" is one too. A kind starts with a letter, so "1.https://" isn't.
 * A word right before an address on the web is only a word, as in
 * "Here:https://…", unless it's a kind that stands before a whole address.
 */
const START =
  /(?:(?:blob|data|feed|filesystem|jar|javascript|mailto|view-source):|[a-z][a-z\d+.-]*:(?![(<["'`“‘«*]*https?:\/\/))\S+/giu;
const WEB = /^https?:\/\//i;
/**
 * "https://google.com@example.com" goes to example.com. Some programs read
 * "https://google.com\@example.com" like that too, and a browser takes
 * "https:///example.com" for one with two of them.
 */
const LOOKS_LIKE_ANOTHER = /^https?:\/\/(?:\/|[^/?#]*[@\\])/i;
const HOST = /^https?:\/\/[^/?#]*/i;
/** No address on the web has one of these. */
const NEVER_IN_WEB = /[<>"`]/;
/** Signs right before an address, and what then says exactly where it ends. */
const AROUND: Readonly<Record<string, string>> = {
  ...{ "(": ")", "[": "]", "<": ">", "«": "»" },
  ...{ '"': '"', "'": "'", "`": "`", "“": "”", "‘": "’", "*": "*" },
};
/** What ends a sentence, a quote or a bold word, and not the address before it. */
const AFTER = /[[\p{Po}\p{Ps}\p{Pi}\p{Pf}]--[\/#%&@]]+$/v;
const BRACKETS = ["()", "[]"] as const;

/** Where a bracket closes that didn't open in this text, and how many didn't close in it. */
function unpaired(text: string, [open, close]: string) {
  const closes: number[] = [];
  let opened = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === open) opened++;
    else if (text[at] !== close) continue;
    else if (opened > 0) opened--;
    else closes.push(at);
  }
  return { closes, opened };
}

/**
 * All that's between two signs, as in "[Get it](https://example.com/?name=final!)".
 * Undefined when nothing closes it. An address can have a "'" or a "*" in it,
 * so those only close it at the end of a word.
 */
function between(token: string, before: string): string | undefined {
  const open = before.at(-1) ?? "";
  const close = AROUND[open];
  if (close === undefined) return;
  const pair = BRACKETS.find((each) => each === open + close);
  let at: number | undefined;
  if (pair) at = unpaired(token, pair).closes[0];
  else if (NEVER_IN_WEB.test(close)) at = token.indexOf(close);
  else {
    const ends = token.matchAll(/[^\p{L}\p{N}](?![\p{L}\p{N}])/gu);
    at = Array.from(ends).find(([sign]) => sign === close)?.index;
  }
  // In '[Get it](https://example.com "Title")', the gap ends it.
  if (at === undefined && before.endsWith("](")) return token;
  return at === undefined || at < 0 ? undefined : token.slice(0, at);
}

/**
 * Without what follows it, as in "[Your bank](https://example.com)." A bracket
 * ends it when it closes one from before the address, or when it's in the host,
 * which can't have one. In "https://example.com/a)b", it's a part of it.
 */
function trimmed(run: string, before: string): string {
  const host = HOST.exec(run)?.[0].length ?? 0;
  const ends = BRACKETS.flatMap((pair) => {
    const isAround = unpaired(before, pair).opened > 0;
    return unpaired(run, pair).closes.filter((at) => isAround || at < host);
  });
  let written = run.slice(0, Math.min(run.length, ...ends));
  for (;;) {
    written = written.replace(AFTER, "");
    const last = written.length - 1;
    if (!BRACKETS.some((pair) => unpaired(written, pair).closes.includes(last)))
      return written;
    written = written.slice(0, last);
  }
}

/** What a browser opens for it, or undefined when it stays text. */
function addressOf(written: string): string | undefined {
  if (hasHidden(written)) return;
  const url = URL.parse(written);
  if (!url || !/^https?:$/.test(url.protocol)) return;
  return url.username || url.password ? undefined : url.href;
}

/**
 * The addresses with http or https in a plain text, in their order. Whatever
 * could look like another place than it is stays text as a whole.
 */
export function tappableIn(text: string): Tappable[] {
  const found: Tappable[] = [];
  START.lastIndex = 0;
  for (let match = START.exec(text); match; match = START.exec(text)) {
    const { 0: token, index: start } = match;
    const isWeb = WEB.test(token);
    const [run = ""] = isWeb ? token.split(NEVER_IN_WEB, 1) : [token];
    if (LOOKS_LIKE_ANOTHER.test(run)) {
      START.lastIndex = start + run.length;
      continue;
    }
    const before = text.slice(text.lastIndexOf("\n", start) + 1, start);
    const whole = between(token, before);
    const written =
      whole !== undefined && whole.length <= run.length
        ? whole
        : trimmed(run, before);
    const end = start + written.length;
    // Another one can follow without a gap, as in "[https://…](https://…)".
    START.lastIndex = end;
    const address = isWeb ? addressOf(written) : undefined;
    if (address) found.push({ start, end, address });
  }
  return found;
}
