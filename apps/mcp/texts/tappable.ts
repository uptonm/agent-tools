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
 * it, as in "ftp://a.example/https://b.example" or "web+cal:https://a.example".
 * A kind starts with a letter, so "1.https://" isn't one. After its colon, it
 * can't go on with a sign that no address has there, as in
 * "Here:[a](https://a.example)", so that's a word. Only some kinds are often
 * written with such signs anyway. U+FEFF counts as a gap in JavaScript, and
 * nobody sees it, so it belongs to the address and makes it stay text.
 */
const START =
  /(?:(?:blob|data|feed|filesystem|jar|javascript|mailto|sms|tel|view-source):|[a-z][a-z\d+.-]*:(?![<["`“‘«]))[\S\uFEFF]+/giu;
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
const QUOTES: Readonly<Record<string, string>> = {
  ...{ "<": ">", "«": "»", "“": "”", "‘": "’" },
  ...{ '"': '"', "'": "'", "`": "`", "*": "*" },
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

/** What stands around an address on its line. */
interface Around {
  readonly before: string;
  readonly after: string;
}

/**
 * Where a bracket from before the address closes. With more of them than
 * opened, the first ones are a part of it, as in "(https://example.com/a)b)".
 * In "(https://example.com/a))" none is, because nothing follows the first.
 * Undefined also when it closes after a gap, as in '(https://example.com "b")'.
 */
function bracketEnd(token: string, { before, after }: Around, pair: string) {
  const { opened } = unpaired(before, pair);
  if (opened === 0) return;
  const { closes } = unpaired(token, pair);
  const next = /^\s+(?:"[^"]*"\s*)?([)\]])/.exec(after)?.[1];
  const many = closes.length + (next === pair[1] ? 1 : 0);
  let at = Math.max(0, many - opened);
  while (
    at > 0 &&
    !/[\p{L}\p{N}]/u.test(token.slice(closes[at - 1], closes[at]))
  ) {
    at--;
  }
  return closes[at];
}

/** An address can have a "'" or a "*" in it, so those only close it at the end of a word. */
function quoteEnd(token: string, close: string): number | undefined {
  const ends = NEVER_IN_WEB.test(close)
    ? token.matchAll(/[>"`]/g)
    : token.matchAll(/[^\p{L}\p{N}](?![\p{L}\p{N}])/gu);
  return Array.from(ends).find(([sign]) => sign === close)?.index;
}

/**
 * What the signs around an address leave of it. All of that is the address when
 * they stand right around it, as in "[Get it](https://example.com/?name=final!)".
 * Undefined when nothing around it closes.
 */
function between(token: string, around: Around) {
  const { before } = around;
  const open = before.at(-1) ?? "";
  const own = BRACKETS.find((pair) => pair.startsWith(open) && open !== "");
  const close = QUOTES[open];
  let end: number | undefined;
  if (own) end = bracketEnd(token, around, own);
  else if (close) end = quoteEnd(token, close);
  // In '[Get it](https://example.com "Title")', the gap ends it.
  if (end === undefined && before.endsWith("](")) end = token.length;
  if (end !== undefined) return { inside: token.slice(0, end), isAll: true };
  const ends = BRACKETS.flatMap(
    (pair) => bracketEnd(token, around, pair) ?? [],
  );
  if (ends.length === 0) return;
  return { inside: token.slice(0, Math.min(...ends)), isAll: false };
}

/**
 * Whether nothing but it is on its line, but for the sign of a list, or in its
 * cell of a table or its brackets. Then no sentence ends with it.
 */
const isAlone = ({ before, after }: Around) =>
  !/\p{L}[^|([]*$/u.test(before) && /^\s*(?:[|)\]]|$)/.test(after);

const hostOf = (run: string) => HOST.exec(run)?.[0] ?? "";

/** Without what follows it in the sentence. A host can't have a bracket, so one ends it there. */
function trimmed(run: string): string {
  const host = hostOf(run).length;
  const ends = BRACKETS.flatMap((pair) =>
    unpaired(run, pair).closes.filter((at) => at < host),
  );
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
    const before = text.slice(text.lastIndexOf("\n", start) + 1, start);
    const [after = ""] = text.slice(start + token.length).split("\n", 1);
    const around = { before, after };
    const signs = between(token, around);
    // One that closes after the end of it isn't around it.
    const isClosed = signs !== undefined && signs.inside.length <= run.length;
    const inside = isClosed ? signs.inside : run;
    const isAll = isClosed ? signs.isAll : run === token && isAlone(around);
    // No host ends with a "!", so one that does is in a sentence after all.
    const host = hostOf(inside);
    const isExact = isAll && trimmed(host) === host;
    const written = isExact ? inside : trimmed(inside);
    // Judged by all that's inside: "https://google.com)@example.com" stays text.
    const isOther = !isWeb || LOOKS_LIKE_ANOTHER.test(inside);
    const end = start + (isOther ? inside : written).length;
    // Another one can follow without a gap, as in "[https://…](https://…)".
    START.lastIndex = Math.max(end, start + 1);
    const address = isOther ? undefined : addressOf(written);
    if (address) found.push({ start, end, address });
  }
  return found;
}
