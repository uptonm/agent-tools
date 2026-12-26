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
 * An address of any kind, up to the next gap or to a sign that no address has.
 * What's in another kind belongs to it, as in "ftp://a.example/https://b.example",
 * and "git-https://" is one too. A kind starts with a letter, so "1.https://"
 * isn't. Those without "//" are the ones that can have an address in them, also
 * in quotes. Any others, such as "Here:", are only words.
 */
const START =
  /[a-z][a-z\d+.-]*:\/\/[^\s<>"`]+|(?:blob|data|feed|filesystem|javascript|mailto|view-source):\S+/giu;
const WEB = /^https?:\/\//i;
/**
 * "https://google.com@example.com" goes to example.com. Some programs read
 * "https://google.com\@example.com" like that too, and a browser takes
 * "https:///example.com" for one with two of them.
 */
const LOOKS_LIKE_ANOTHER = /^https?:\/\/(?:\/|[^/?#]*[@\\])/i;
const HOST = /^[^:]*:\/\/[^/?#]*/;
/** Signs around an address that say exactly where it ends. */
const AROUND = ["<>", "``"];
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
    const { 0: run, index: start } = match;
    if (LOOKS_LIKE_ANOTHER.test(run)) continue;
    const line = text.lastIndexOf("\n", start) + 1;
    const around = `${text[start - 1]}${text[start + run.length]}`;
    const written = AROUND.includes(around)
      ? run
      : trimmed(run, text.slice(line, start));
    const end = start + written.length;
    // Another one can follow without a gap, as in "[https://…](https://…)".
    START.lastIndex = end;
    const address = WEB.test(written) ? addressOf(written) : undefined;
    if (address) found.push({ start, end, address });
  }
  return found;
}
