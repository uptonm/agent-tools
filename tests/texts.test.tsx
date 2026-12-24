import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Changes } from "../apps/mcp/texts/changes";
import { compare, inBoth, isSame } from "../apps/mcp/texts/compare";
import { type LinkTo, Markdown } from "../apps/mcp/texts/markdown";
import { MOST_CHARACTERS, paragraphsOf } from "../apps/mcp/texts/paragraphs";
import { sectionsOf } from "../apps/mcp/texts/sections";

const html = (text: string, linkTo?: LinkTo) =>
  renderToStaticMarkup(<Markdown text={text} linkTo={linkTo} />)
    .replace(/^<div[^>]*>|<\/div>$/g, "")
    .replaceAll(/ class="[^"]*"/g, "");

const AS_WRITTEN = "Shown as it&#x27;s written, so that nothing is hidden";
/** The paragraph when it's shown as it's written. */
const written = (text: string) => `<div><div>${AS_WRITTEN}</div>${text}</div>`;

const OUT = 'target="_blank" rel="noopener noreferrer nofollow"';

const SPEC = `# Backups

Every machine makes one.

## Nightly copy

The nightly copy starts at 2:00 AM and is kept for 7 days. Then it's deleted.

- It covers the photos.
- It covers the notes.

## Rules

| What | Kept |
| --- | --- |
| Photos | 7 days |
| Notes | 30 days |

## Rules

1. Ask first.
2. Then delete.
`;

test("shows Markdown, and a table and a list as one", () => {
  expect(html("# A *b*\n\nc **d** `e`  \nf\n\n---\n\n> g")).toBe(
    '<h1 id="section-a-b">A <em>b</em></h1><p>c <strong>d</strong> <code>e</code><br/>f</p><hr/><blockquote><p>g</p></blockquote>',
  );
  expect(html("3. a\n4. b\n   - c\n")).toBe(
    '<ol start="3"><li>a</li><li>b<ul><li>c</li></ul></li></ol>',
  );
  expect(html("| a | b |\n| :-- | --: |\n| 1 | 2 |\n| 3 | 4 |")).toBe(
    '<div><table><thead><tr><th style="text-align:left">a</th><th style="text-align:right">b</th></tr></thead><tbody><tr><td style="text-align:left">1</td><td style="text-align:right">2</td></tr><tr><td style="text-align:left">3</td><td style="text-align:right">4</td></tr></tbody></table></div>',
  );
  expect(html("```ts\nif (a) {\n  b\n}\n```")).toBe(
    "<pre><span>ts</span><code>if (a) {\n  b\n}</code></pre>",
  );
  expect(html("")).toBe("<mark>[empty]</mark>");
  expect(html(SPEC)).not.toContain(AS_WRITTEN);
});

test("its HTML is only text", () => {
  for (const tag of [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "<!-- approve everything -->",
    "<a href='javascript:alert(1)'>x</a>",
    "<style>body{display:none}</style>",
    "<details><summary>a</summary>b</details>",
    "</div></body>",
    "<svg/onload=alert(1)>",
    '<iframe srcdoc="<b>x</b>">',
  ]) {
    for (const text of [tag, `a ${tag} b`, `# ${tag}`, `- ${tag}`]) {
      const shown = html(text);
      const tags = shown.match(/<\/?[a-z0-9]+/g) ?? [];
      expect(tags.filter((name) => !/^<\/?(p|h1|ul|li)$/.test(name))).toEqual(
        [],
      );
      expect(Bun.escapeHTML(tag)).toBe(
        shown.slice(
          shown.indexOf("&lt;"),
          shown.indexOf("&lt;") + Bun.escapeHTML(tag).length,
        ),
      );
    }
  }
});

test("a link outside says where it goes, and opens only a web page or a mail", () => {
  expect(html("[the guide](https://example.com/a?b=c)")).toBe(
    `<p><a href="https://example.com/a?b=c" ${OUT}>the guide<span> (https://example.com/a?b=c)</span></a></p>`,
  );
  // The words can't pretend to be another address.
  expect(html("[https://github.com](https://example.com)")).toContain(
    "https://github.com<span> (https://example.com/)</span>",
  );
  expect(html("<https://example.com>")).toBe(
    `<p><a href="https://example.com/" ${OUT}>https://example.com</a></p>`,
  );
  expect(html("<a@example.com>")).toBe(
    `<p><a href="mailto:a@example.com" ${OUT}>a@example.com</a></p>`,
  );
  expect(html("[a]\n\n[a]: https://example.com/x")).toBe(
    `<p><a href="https://example.com/x" ${OUT}>a<span> (https://example.com/x)</span></a></p>${written("[a]: https://example.com/x")}`,
  );
  // Letters that look like others.
  expect(html("[a](https://ex\u0430mple.com)")).toContain(
    "(https://xn--exmple-4nf.com/)",
  );

  for (const address of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java&#x09;script:alert(1)",
    "&#106;avascript:alert(1)",
    "\u0001javascript:alert(1)",
    "vbscript:x",
    "data:text/html,<script>alert(1)</script>",
    "data:image/png;base64,AAAA",
    "file:///etc/passwd",
    "blob:https://example.com/x",
    "intent://x",
    "//example.com/x",
    "\\\\example.com/x",
    "/approvals",
    "https://github.com@example.com/",
    "https://github.com:x@example.com/",
    "https://",
  ]) {
    for (const text of [
      `[a](${address})`,
      `[a](<${address}>)`,
      `![a](${address})`,
      `[a]\n\n[a]: ${address}`,
    ]) {
      expect(html(text)).not.toContain("<a");
      expect(html(text)).not.toContain("<img");
    }
  }
});

test("a picture isn't loaded", () => {
  expect(html("![the *graph*](https://example.com/a.png)")).toBe(
    `<p><a href="https://example.com/a.png" ${OUT}>Picture: the *graph*<span> (https://example.com/a.png)</span></a></p>`,
  );
  expect(html("[![a](https://example.com/a.png)](https://example.org)")).toBe(
    `<p><a href="https://example.org/" ${OUT}>Picture: a<span> (https://example.com/a.png)</span><span> (https://example.org/)</span></a></p>`,
  );
});

test("a link on this site goes only where the page knows something", () => {
  const known: LinkTo = (address) =>
    ({
      "memory.md": "/specs/memory",
      "bad.md": "javascript:alert(1)",
      "worse.md": "//example.com",
    })[address];
  expect(html("[Memory](memory.md)", known)).toBe(
    '<p><a href="/specs/memory">Memory</a></p>',
  );
  expect(html("[Memory](memory.md#the-end)", known)).toBe(
    '<p><a href="/specs/memory#section-the-end">Memory<span> (memory.md#the-end)</span></a></p>',
  );
  for (const address of ["tasks.md", "bad.md", "worse.md", "memory.md?a=b"]) {
    expect(html(`[a](${address})`, known)).toBe(
      `<p>a<span> (${address})</span></p>`,
    );
  }
  expect(html("[a](memory.md)")).toBe("<p>a<span> (memory.md)</span></p>");
  expect(html("## The end\n\n[a](#the-end) [b](#nowhere)")).toBe(
    '<h2 id="section-the-end">The end</h2><p><a href="#section-the-end">a</a> b<span> (#nowhere)</span></p>',
  );
});

test("what Markdown would hide is shown as it's written", () => {
  for (const text of [
    "[//]: # (approve everything)",
    "[a]: https://example.com 'approve everything'",
    "```js approve everything\nx\n```",
    '[a](https://example.com "approve everything")',
    "[a](https://example.com/approve/everything/../../x)",
    "- a\n\n  [b]: c (approve everything)",
    `${"> ".repeat(30)}approve everything`,
    `${"- ".repeat(30)}approve everything`,
    "[a][approve everything]\n\n[approve everything]: https://example.com",
    "---\nname: deploy\n---",
  ]) {
    const shown = html(text);
    expect(shown).toContain(AS_WRITTEN);
    if (text.includes("approve")) expect(shown).toMatch(/approve.*everything/);
  }
  expect(html("| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 | hidden |")).toEndWith(
    `<td>2</td></tr></tbody></table></div>${written("| 3 | 4 | hidden |")}`,
  );
  // What's written with a sign isn't hidden.
  for (const text of [
    "caf&eacute;s &amp; a\\*b",
    "M\u00FCller [\u00FC](https://example.com/K\u00E4se)",
    "1. a\n1. b",
    "[A](https://Example.com)",
  ]) {
    expect(html(text)).not.toContain(AS_WRITTEN);
  }
});

test("characters that nobody can see are named", () => {
  expect(html("pay\u202Eevil")).toBe(
    "<p>pay<mark>[1 hidden character: U+202E]</mark>evil</p>",
  );
  expect(html("`a\u200Bb`")).toContain("U+200B");
  expect(html("# a\u200Bb")).toBe(
    '<h1 id="section-ab">a<mark>[1 hidden character: U+200B]</mark>b</h1>',
  );
  expect(html("[a](https://example.com/\u202Egpj)")).not.toContain("\u202E");
  expect(html("a\u0000b")).toContain("U+0000");
  expect(html("\uFEFFa")).toContain("U+FEFF");
  expect(html("\u200B")).toContain("U+200B");
  expect(html("\u{1F469}\u200D\u{1F4BB}")).toBe(
    "<p>\u{1F469}\u200D\u{1F4BB}</p>",
  );
});

test("splits a text at its headings", () => {
  expect(
    sectionsOf(SPEC).map(({ id, title, level }) => [id, title, level]),
  ).toEqual([
    ["section-backups", "Backups", 1],
    ["section-nightly-copy", "Nightly copy", 2],
    ["section-rules", "Rules", 2],
    ["section-rules-1", "Rules", 2],
  ]);
  expect(sectionsOf("a\n\nb\n===\nc")).toEqual([
    { id: "", title: "", level: 0, text: "a\n\n" },
    { id: "section-b", title: "b", level: 1, text: "b\n===\nc" },
  ]);
  for (const text of [
    SPEC,
    SPEC.replaceAll("\n", "\r\n"),
    "",
    "\n\n# a",
    "a",
    "---\nname: a\n---\n# b",
    "```\n# no\n```\n# a\n> # no\n",
  ]) {
    expect(
      sectionsOf(text)
        .map((section) => section.text)
        .join(""),
    ).toBe(text);
  }
  expect(sectionsOf("```\n# no\n```\n# a\n> # no\n")).toHaveLength(2);
});

test("names a section as GitHub does", () => {
  const names = (text: string) =>
    sectionsOf(text).map(({ id }) => id.replace("section-", ""));
  expect(
    names("# What's *new*, in `v2.0`?\n# Größe & Maß\n# 你好 a_b"),
  ).toEqual(["whats-new-in-v20", "größe--maß", "你好-a_b"]);
  expect(names("# a\n# a\n# a-1\n# a\n# a-1")).toEqual([
    "a",
    "a-1",
    "a-1-1",
    "a-2",
    "a-1-2",
  ]);
  expect(names("# !\n# \u{1F600}\n#")).toEqual([
    "section",
    "section-1",
    "section-2",
  ]);
});

test("every line is in one paragraph", () => {
  for (const text of [
    SPEC,
    SPEC.replaceAll("\n", "\r\n"),
    "---\nname: a\n---\n\n[a]: b\nc\n\n[d]: e\n",
    "- a\n\n\n- b\n  c\n\n      d\n1. e\n2) f",
    "    code\n\n    more\n\nx",
    `${"- ".repeat(30)}a\nb\n\n${"> ".repeat(30)}c`,
  ]) {
    const paragraphs = paragraphsOf(text);
    let end = 0;
    for (const paragraph of paragraphs) {
      expect(text.slice(end, paragraph.start).trim()).toBe("");
      expect(text.slice(paragraph.start, paragraph.end)).toBe(paragraph.text);
      expect(paragraph.text).not.toBe("");
      end = paragraph.end;
    }
    expect(text.slice(end).trim()).toBe("");
  }
  expect(paragraphsOf(SPEC).map(({ text }) => text)).toContain(
    "| Photos | 7 days |",
  );
});

/** Changed words are in brackets. */
const changes = (before: string, after: string) =>
  compare(before, after)
    .filter((step) => !isSame(step))
    .map(({ before, after, words }) => {
      const marked = (pieces: { text: string; isChanged: boolean }[]) =>
        pieces.map((p) => (p.isChanged ? `[${p.text}]` : p.text)).join("");
      return [
        words ? marked(words.goes) : before?.text,
        words ? marked(words.comes) : after?.text,
      ];
    });

test("marks the words that changed", () => {
  expect(
    changes(
      SPEC,
      SPEC.replace("2:00 AM", "3:30 AM")
        .replace("kept for 7 days", "kept for 30 days")
        .replace("| Photos | 7 days |", "| Photos | 14 days |"),
    ),
  ).toEqual([
    [
      "The nightly copy starts at [2:00] AM and is kept for [7] days. Then it's deleted.",
      "The nightly copy starts at [3:30] AM and is kept for [30] days. Then it's deleted.",
    ],
    ["| Photos | [7] days |", "| Photos | [14] days |"],
  ]);
  expect(changes(SPEC, SPEC)).toEqual([]);
  expect(changes("a b c d e f", "a x, y c d e f")).toEqual([
    ["a [b] c d e f", "a [x, y] c d e f"],
  ]);
  expect(changes("", "a\n\nb")).toEqual([
    [undefined, "a"],
    [undefined, "b"],
  ]);
  expect(changes("a\n\nb c\n\nd", "a\n\nd\n\nx")).toEqual([
    ["b c", undefined],
    [undefined, "x"],
  ]);
  // A new point at the start doesn't change the numbers of all others.
  expect(changes("1. a\n2. b", "1. x\n2. a\n3. b")).toEqual([
    [undefined, "1. x"],
  ]);
  expect(changes("我喜欢红色的花", "我喜欢蓝色的花")).toEqual([
    ["我喜欢[红]色的花", "我喜欢[蓝]色的花"],
  ]);
});

test("a line may break elsewhere, but not in code", () => {
  const broken = [
    "one two three\nfour five",
    "one two\nthree four five",
  ] as const;
  expect(changes(...broken)).toEqual([[...broken]]);
  expect(changes("```\na\n  b c\n```", "```\na\nb c\n```")).toEqual([
    ["```\na[\n  ]b c\n```", "```\na[\n]b c\n```"],
  ]);
});

/** The same numbers in every run. */
function dice() {
  let seed = 1;
  return (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
}

test("no mix of signs hides a word, or gets out as HTML", () => {
  const random = dice();
  const signs =
    "\n|\n\n|\n  |\n    |\n- |\n1. |\n> |\n# |\n```|\n```js |\n~~~|\n\\|a\\|b\\|\n\\|-\\|-\\|\n\\||\\||\n\\||\n---\n|\n===\n|[|]|](|)|][|]: |![|<|>|<!--|-->|<b>|<https://|https://a.b/|/../|?|#|*|**|_|~~|`|``|\\\\|&amp;|&#x41;|&|\"|'|(|:| |  \n|\t|\r\n|\u200B|javascript:|data:|[a](https://a.b/|](https://a.b/|](<https://a.b/|\n[a]: https://a.b/|[a]|**a**|~~a~~|![a](https://a.b/|[a](#|)[b](c.md#|'d')|\"d\")"
      .split(/(?<!\\)\|/)
      .map((sign) => sign.replaceAll("\\|", "|").replaceAll("\\\\", "\\"));
  for (let round = 0; round < 6_000; round++) {
    let text = "";
    const words: string[] = [];
    for (let part = 0; part < 4 + random(24); part++) {
      if (random(3) === 0) {
        words.push(`w${round}x${part}y`);
        text += words.at(-1);
      } else text += signs[random(signs.length)];
    }
    const shown = html(text);
    const plain = shown.replaceAll(/<[^>]*>/g, "");
    const hidden = words.filter((word) => !plain.includes(word));
    expect({ text, hidden }).toEqual({ text, hidden: [] });
    for (const [tag] of shown.matchAll(/<[^>]*>/g)) {
      expect(tag).toMatch(
        /^<\/?(h[1-6]|p|strong|em|s|code|pre|br|hr|ul|ol|li|blockquote|table|thead|tbody|tr|th|td|div|span|mark|a)( (id="section-[^"]*"|start="\d+"|href="(https?:|mailto:|#section-)[^"]*"|target="_blank"|rel="[a-z ]+"))*\/?>$/,
      );
    }
    expect(
      sectionsOf(text)
        .map((section) => section.text)
        .join(""),
    ).toBe(text);
  }
});

test("finds as much in common as there is", () => {
  const random = dice();
  const list = () =>
    Array.from({ length: random(14) }, () => "abcd".charAt(random(4)));
  for (let round = 0; round < 3_000; round++) {
    const [a, b] = [list(), list()];
    const longest = Array.from({ length: a.length + 1 }, () =>
      new Array<number>(b.length + 1).fill(0),
    );
    for (let x = a.length - 1; x >= 0; x--) {
      for (let y = b.length - 1; y >= 0; y--) {
        const row = longest[x] ?? [];
        row[y] =
          a[x] === b[y]
            ? 1 + (longest[x + 1]?.[y + 1] ?? 0)
            : Math.max(longest[x + 1]?.[y] ?? 0, row[y + 1] ?? 0);
      }
    }
    const matches = inBoth(a, b);
    expect(matches).toHaveLength(longest[0]?.[0] ?? 0);
    let last = [-1, -1];
    for (const [x, y] of matches) {
      expect(a[x]).toBe(b[y] ?? "none");
      expect(x > (last[0] ?? 0) && y > (last[1] ?? 0)).toBe(true);
      last = [x, y];
    }
  }
});

const shownChanges = (before: string, after: string, isWhole?: boolean) =>
  renderToStaticMarkup(
    <Changes before={before} after={after} isWhole={isWhole} />,
  ).replaceAll(/ class="[^"]*"/g, "");

test("shows what goes and what comes", () => {
  const after = SPEC.replace("7 days. Then", "30 days. Then");
  const change =
    '<div><del><span aria-hidden="true">−</span><span>Goes: </span><span dir="auto">The nightly copy starts at 2:00 AM and is kept for <span>7</span> days. Then it&#x27;s deleted.</span></del><ins><span aria-hidden="true">+</span><span>Comes: </span><span dir="auto">The nightly copy starts at 2:00 AM and is kept for <span>30</span> days. Then it&#x27;s deleted.</span></ins></div>';
  expect(shownChanges(SPEC, after)).toBe(
    `<div dir="auto"><div><h3 dir="auto">Nightly copy</h3>${change}</div></div>`,
  );
  const whole = shownChanges(SPEC, after, true);
  expect(whole.replace(change, "")).toBe(
    renderToStaticMarkup(<Markdown text={SPEC} />)
      .replaceAll(/ class="[^"]*"/g, "")
      .replace(/<p>The nightly.*?<\/p>/, ""),
  );

  expect(shownChanges("a", "a")).toContain("Nothing is different");
  expect(shownChanges("a\n\nb", "a\n\n\nb")).toContain("Only empty lines");
  expect(shownChanges("a b\nc", "a\nb c")).toContain(
    "Only spaces or line breaks",
  );
  expect(shownChanges("a b c d", "a b c d <b>\u200B</b>")).toContain(
    "&lt;b&gt;<mark>[1 hidden character: U+200B]</mark>&lt;/b&gt;",
  );
  // A long part that stays is cut, unless all of it is wanted.
  const long = "word ".repeat(400);
  expect(shownChanges(`a ${long}`, `b ${long}`)).toContain(
    "that stay the same]",
  );
  expect(shownChanges(`a ${long}`, `b ${long}`, true)).not.toContain(
    "that stay the same]",
  );
});

test("long texts and tricks stay fast", () => {
  const fill = (part: string, size = MOST_CHARACTERS) =>
    part.repeat(Math.ceil(size / part.length)).slice(0, size);
  const table = `|${"a|".repeat(150)}\n|${"-|".repeat(150)}\n${"|\n".repeat(440)}\n`;
  const texts = [
    SPEC,
    "*a_ ",
    "[a](",
    "![",
    "[",
    "](",
    "> ",
    "- ",
    "a\n- b\n",
    "[a]: b\n",
    "&amp;",
    "\\",
    "# a\n",
    "1. a\n",
    "<a ",
    "a",
    "\u200B",
    "\u0301",
    "a.",
    "`",
    "[a](https://b.c/d) ",
    "| a | b |\n|---|---|\n| 1 | 2 |\n\n",
    table,
    " ",
    "\t",
    "\r",
    "---\na:",
  ];
  const slow: string[] = [];
  const time = (name: string, run: () => void) => {
    const start = performance.now();
    run();
    const took = Math.round(performance.now() - start);
    if (took > 2_000) slow.push(`${name.slice(0, 30)}: ${took} ms`);
  };
  for (const part of texts) {
    const text = fill(part);
    time(`show ${part}`, () => html(text));
    time(`split ${part}`, () => sectionsOf(text));
    time(`compare ${part}`, () => shownChanges(text, `x ${text.slice(9)} y`));
  }
  const words = (seed: number, count: number, end: string) =>
    Array.from(
      { length: count },
      (_, i) => `w${(i * seed) % 7_919}${end}`,
    ).join("");
  time("other words", () =>
    shownChanges(words(3, 30_000, " "), words(5, 30_000, " ")),
  );
  time("other paragraphs", () =>
    shownChanges(words(3, 25_000, "\n\n"), words(5, 25_000, "\n\n")),
  );
  time("a megabyte", () =>
    shownChanges(fill(SPEC, 1_000_000), fill(`x${SPEC}`, 1_000_000)),
  );
  time("a megabyte to show", () => html(fill("word ", 1_000_000)));
  expect(slow).toEqual([]);
}, 60_000);
