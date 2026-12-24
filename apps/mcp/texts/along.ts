/** What Markdown calls a space. Any other one can carry something that nobody sees. */
const SPACES = new Set([" ", "\t", "\n"]);

/** With more in a row, the lines between them look like the end of the text. */
const MOST_BREAKS = 4;

const SIGNS = {
  "end of a heading": /#+(?=[ \t]*(?:\n|$))/y,
  "line under a heading": /(?:=+|-+)(?=[ \t]*(?:\n|$))/y,
  "end of code": /`+|~+/y,
  "line that goes on": /\\(?=\n)/y,
  "side of a cell": /\|/y,
  "line under a table's first row": /[|: \t-]+(?=\n|$)/y,
} as const;

/**
 * Reads along in a paragraph as it's written, while it's being shown. Every
 * sign that isn't a space has to be the next one that a reader sees, or the
 * Markdown sign for how they see it. At the first one that's neither, it's lost,
 * and the paragraph has to be shown as it's written.
 */
export class Along {
  readonly #text: string;
  #at = 0;
  #isLost = false;
  /** How many quotes this is in. Each can have a ">" at the start of a line. */
  #quotes = 0;
  /** How many of those can still come in this line. */
  #quotesLeft = 0;
  /** How often a reader saw something. */
  #seen = 0;
  /** How many lines ended since then. */
  #breaks = 0;

  constructor(text: string) {
    this.#text = text.replaceAll("\r\n", "\n");
  }

  #skipSpaces() {
    for (;;) {
      const sign = this.#text[this.#at] ?? "";
      if (sign === ">" && this.#quotesLeft > 0) this.#quotesLeft--;
      else if (!SPACES.has(sign)) return;
      if (sign === "\n") this.#quotesLeft = this.#quotes;
      this.#at++;
    }
  }

  /** Whether everything was read. */
  get isDone(): boolean {
    this.#skipSpaces();
    return !this.#isLost && this.#at === this.#text.length;
  }

  /** For what can't be shown. */
  lose(): undefined {
    this.#isLost = true;
  }

  /** Says what a reader gets to see. */
  see(shown: string): void {
    if (!/\S/.test(shown)) return;
    this.#seen++;
    this.#breaks = 0;
  }

  /** The end of a line inside a paragraph. */
  break(): void {
    if (++this.#breaks > MOST_BREAKS) this.lose();
  }

  /** For what leaves only a gap, or nothing at all, when there's nothing to see in it. */
  notEmpty<Shown>(show: () => Shown): Shown {
    const before = this.#seen;
    const shown = show();
    if (this.#seen === before) this.lose();
    return shown;
  }

  /** What comes next. */
  take(written: string): void {
    for (const sign of written.split("")) {
      if (this.#isLost) return;
      if (SPACES.has(sign)) continue;
      this.#skipSpaces();
      // Only a table takes out the "\" in front of this one.
      if (sign === "|" && this.#text.startsWith("\\|", this.#at)) this.#at++;
      if (this.#text[this.#at] !== sign) this.lose();
      this.#quotesLeft = 0;
      this.#at++;
    }
  }

  /** The same for what can also be written in another way. If it isn't next, nothing happens. */
  tryTake(written: string): boolean {
    const [at, left, isLost] = [this.#at, this.#quotesLeft, this.#isLost];
    this.take(written);
    if (isLost || !this.#isLost) return true;
    [this.#at, this.#quotesLeft, this.#isLost] = [at, left, isLost];
    return false;
  }

  #skip(pattern: RegExp) {
    pattern.lastIndex = this.#at;
    this.#at += pattern.exec(this.#text)?.[0].length ?? 0;
  }

  /** Signs that can be there or not, such as those that end a heading. */
  skipSigns(signs: keyof typeof SIGNS): void {
    this.#skipSpaces();
    this.#skip(SIGNS[signs]);
  }

  /** What's in a quote. */
  inQuote<Shown>(show: () => Shown): Shown {
    this.take(">");
    this.#quotes++;
    const shown = show();
    // Empty lines at its end.
    const signs = `(?:[ \\t]*>){1,${this.#quotes}}[ \\t]*`;
    this.#skip(new RegExp(`[ \\t]*(?:\\n${signs}(?=\\n|$))*`, "y"));
    this.#quotes--;
    return shown;
  }
}
