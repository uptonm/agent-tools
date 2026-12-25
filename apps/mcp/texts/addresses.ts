import type { Token } from "markdown-it";
import { namesForLinks, sectionNamed } from "./link-names";
import { lookAlikesIn } from "./look-alikes";
import { readable, withoutSigns } from "./paragraphs";

/**
 * Where a link such as `memory.md` or `../setup.md` goes, as a path on this
 * site. Undefined for what isn't there: that's then only text. It gets what
 * somebody wrote, so look that up, and never build a path from it.
 */
export type LinkTo = (address: string) => string | undefined;

export interface Page {
  readonly linkTo?: LinkTo;
  /** Whether it's in a request, where nothing leads anywhere and nothing may be out of sight. */
  readonly isInRequest?: boolean;
  /** The names of the sections that a link can go to. */
  readonly names: ReadonlySet<string>;
}

const OUTSIDE = new Set(["https:", "http:", "mailto:"]);
/** Only to see whether a path leaves this site. */
const HERE = "https://here.invalid";

/** A full address that's safe to open, as the browser reads it. */
function outside(address: string): string | undefined {
  const url = URL.parse(address);
  if (!url || !OUTSIDE.has(url.protocol)) return;
  // "https://github.com@example.com" doesn't go to GitHub.
  if (url.username || url.password) return;
  return url.href;
}

/** A path on this site, for another text or for a section of this one. */
function inside(address: string, { linkTo, names }: Page): string | undefined {
  const [, path = "", name] = /^([^#]*)(?:#(.*))?$/s.exec(address) ?? [];
  const section = name ? sectionNamed(readable(name)) : undefined;
  if (!path) return section && names.has(section) ? `#${section}` : undefined;
  if (/^[/\\]{2}/.test(path) || URL.canParse(path)) return;
  const found = linkTo?.(readable(path));
  // As the browser reads it: for that, "/\t/example.com" is another site.
  const url = found?.startsWith("/") ? URL.parse(found, HERE) : undefined;
  // And "/.//example.com" is a path here, but what's left of it isn't.
  if (url?.origin !== HERE || url.pathname.startsWith("//")) return;
  // It throws at half a character, which a text can have.
  const hash = section && `#${encodeURIComponent(section.toWellFormed())}`;
  return `${url.pathname}${url.search}${hash ?? url.hash}`;
}

/** With "ü" for "%C3%BC". Everything but letters and digits stays, and so does what looks like another one. */
function withLetters(address: string): string {
  const plain = address.replaceAll(/(?:%[\da-f]{2})+/gi, (codes) => {
    let text: string;
    try {
      text = decodeURIComponent(codes);
    } catch {
      return codes;
    }
    let at = 0;
    return Array.from(text, (sign) => {
      const start = at;
      at += 3 * new TextEncoder().encode(sign).length;
      return /[\p{L}\p{M}\d]/u.test(sign) ? sign : codes.slice(start, at);
    }).join("");
  });
  // Such as "𝟏", which is a "1" for everybody who reads it.
  const isPlain = plain === plain.normalize("NFKC");
  return isPlain && lookAlikesIn(plain).length === 0 ? plain : address;
}

/** What `paragraphs.ts` keeps of an address or a title, without the signs around it and in it. */
const unwrap = (written: string) => withoutSigns(written.slice(1, -1));

export interface Destination {
  /** Undefined when nobody should open it. */
  readonly href: string | undefined;
  readonly isOutside: boolean;
  /** What a reader gets to see of it, next to the words. */
  readonly notes: readonly string[];
  /** Both as they're written, to read along. */
  readonly written: { readonly address: string; readonly title: string };
}

/**
 * Where a link or a picture goes. `words` are what's in the link, if that's only
 * text. The address is always a note, unless the words are exactly that. When
 * it's written in another way than a browser reads it, that's one too, because
 * whatever is between the two could be meant for an agent.
 */
export function destinationOf(
  token: Token,
  words: string | undefined,
  page: Page,
): Destination {
  const attribute = (name: string) => String(token.attrGet(name) ?? "");
  const written = {
    address: attribute(token.type === "image" ? "src" : "href"),
    title: attribute("title"),
  };
  const isPlain = token.markup === "autolink";
  const address = isPlain
    ? written.address
    : written.address.startsWith("<")
      ? unwrap(written.address)
      : withoutSigns(written.address);

  const own = inside(address, page);
  const there = own ? undefined : outside(address);
  const goesTo = there ? withLetters(there) : address;
  const same = [goesTo];
  if (there) {
    same.push(there);
    // "https://example.com" and "a@example.com", as everybody writes them.
    if (there === `${URL.parse(there)?.origin}/`) same.push(there.slice(0, -1));
    if (there.startsWith("mailto:")) same.push(there.slice("mailto:".length));
  }

  // "https://GitHub.com" says the same words.
  const isSame = same.some(
    (one) => one.toLowerCase() === address.toLowerCase(),
  );
  // In a list of contents, `#nightly-copy` says nothing that "Nightly copy" doesn't.
  const ownName = namesForLinks()(words ?? "");
  const isContents =
    own === `#${ownName}` && own === `#${sectionNamed(address.slice(1))}`;
  const title = unwrap(written.title).replaceAll(/[ \t]*\n[ \t]*/g, " ");
  const notes = [
    ...(words !== undefined && (same.includes(words) || (isContents && !title))
      ? []
      : [goesTo]),
    ...(isSame ? [] : [`written as ${address}`]),
    ...(title ? [`“${title}”`] : []),
  ];
  return { href: own ?? there, isOutside: !own, notes, written };
}
