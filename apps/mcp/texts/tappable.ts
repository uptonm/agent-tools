import { hasHidden } from "./hidden";

/** An address in a plain text that's safe to offer. */
export interface Tappable {
  /** Where it stands in the text. */
  readonly start: number;
  readonly end: number;
  /** Where it goes, as a browser reads it: only plain letters, with "xn--" for all others. */
  readonly address: string;
}

/** Up to the next gap, or to a sign that no address has. "git+https://" is another kind of address. */
const START = /(?<![a-z\d+])https?:\/\/(?!\/)[^\s<>"`]+/giu;
/**
 * "https://google.com@example.com" goes to example.com. Some programs read
 * "https://google.com\@example.com" like that too.
 */
const LOOKS_LIKE_ANOTHER = /^https?:\/\/[^/?#]*[@\\]/i;
/** What ends a sentence, a quote or a bold word, and not the address before it. */
const AFTER = /[[\p{Po}\p{Ps}\p{Pi}\p{Pf}]--[\/#%&@]]+$/v;
const OPENS: Readonly<Record<string, string>> = { ")": "(", "]": "[" };

/** Without what follows it, as in "[Your bank](https://example.com)." A bracket that opens in it can close in it. */
function trimmed(written: string): string {
  const open: string[] = [];
  let end = 0;
  for (const sign of written) {
    if (sign === "(" || sign === "[") open.push(sign);
    else if (sign in OPENS && open.pop() !== OPENS[sign]) break;
    end += sign.length;
  }
  return written.slice(0, end).replace(AFTER, "");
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
    const written = trimmed(run);
    const end = start + written.length;
    // Another one can follow without a gap, as in "[https://…](https://…)".
    START.lastIndex = end;
    const address = addressOf(written);
    if (address) found.push({ start, end, address });
  }
  return found;
}
