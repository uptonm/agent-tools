import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Untrusted } from "../apps/mcp/app/untrusted";
import { tappableIn } from "../apps/mcp/texts/tappable";

// Which addresses in an agent's message can be tapped, and what stays text.

/** What can be tapped, as it's written. */
const written = (text: string) =>
  tappableIn(text).map(({ start, end }) => text.slice(start, end));
const goesTo = (text: string) => tappableIn(text).map((each) => each.address);

test("finds an address, and leaves out what follows it", () => {
  for (const [text, address] of [
    ["See https://example.com/a.", "https://example.com/a"],
    ["(http://example.com/a?b=c#d), or", "http://example.com/a?b=c#d"],
    ["HTTPS://Example.com/A!", "HTTPS://Example.com/A"],
    ["**https://example.com**", "https://example.com"],
    ["“https://example.com/a/”", "https://example.com/a/"],
    ["<https://example.com>", "https://example.com"],
    ["`https://example.com/a`", "https://example.com/a"],
    ["Here:https://example.com", "https://example.com"],
    ["https://example.com/a_(b)", "https://example.com/a_(b)"],
    ["(https://example.com/a_(b))", "https://example.com/a_(b)"],
    ["http://[::1]:3000/a", "http://[::1]:3000/a"],
    ["http://192.168.1.2:8123", "http://192.168.1.2:8123"],
    ["https://example.com/@mike", "https://example.com/@mike"],
  ] as const) {
    expect(written(text)).toEqual([address]);
  }
  expect(written("https://a.example\nhttps://b.example")).toEqual([
    "https://a.example",
    "https://b.example",
  ]);
});

test("an address never hides behind other words", () => {
  expect(written("[Your bank](https://example.com)")).toEqual([
    "https://example.com",
  ]);
  expect(written("[https://bank.example](https://example.com/x).")).toEqual([
    "https://bank.example",
    "https://example.com/x",
  ]);
});

test("everything else stays text", () => {
  for (const text of [
    "example.com and www.example.com",
    "javascript:alert(1) data:text/html,a file:///etc/passwd",
    "ftp://example.com mailto:a@example.com tel:+15550109999",
    "git+https://example.com/a xhttps://example.com",
    "https:example.com https:/example.com https:// https:///example.com",
    // Another place than it looks like.
    "https://google.com@example.com",
    "https://google.com:443@example.com/a",
    "https://@example.com",
    "https://google.com\\@example.com",
    "https://google.com%40example.com",
    "https://google.com＠example.com",
    // What nobody can see, or what turns it around.
    "https://exam\u200Bple.com",
    "https://example.com/\u202Emoc.elgoog",
    "https://example.com/a\u0336",
    "https://example.com:99999",
  ]) {
    expect(written(text)).toEqual([]);
  }
});

test("letters from other alphabets stand in their plain form", () => {
  // The first letter is a Cyrillic one.
  expect(goesTo("https://аpple.com/ü?ü#ü")).toEqual([
    "https://xn--pple-43d.com/%C3%BC?%C3%BC#%C3%BC",
  ]);
  // A slash that isn't one.
  const [address = ""] = goesTo("https://google.com\u2215a.example.com");
  expect(new URL(address).host).toMatch(/^google\.xn--.*\.example\.com$/);
  expect(goesTo("https://GOOGLE.com")).toEqual(["https://google.com/"]);
  expect(goesTo("http://0x7f.1/")).toEqual(["http://127.0.0.1/"]);
});

const TAPPED = /<button[^>]*>([^<]*)<\/button>/g;
const show = (text: string, canTap = true) =>
  renderToStaticMarkup(<Untrusted text={text} canTap={canTap} />);
const buttons = (html: string) =>
  [...html.matchAll(TAPPED)].map(([, words]) => words);

test("only a message has addresses to tap, and its words stay the same", () => {
  const text = "Look: [a](https://example.com/a), \u202Ethen\n<b>go</b>";
  expect(show(text, false)).not.toContain("<button");
  expect(buttons(show(text))).toEqual(["https://example.com/a"]);
  expect(show(text).replace(/<\/?(?:bdi|button)[^>]*>/g, "")).toBe(
    show(text, false),
  );
});

test("a long message is never folded in the middle of an address", () => {
  const long = `https://example.com/${"a".repeat(700)}`;
  for (const text of [`Open ${long} now`, `${"b ".repeat(290)}${long}`]) {
    const [above = "", below = ""] = show(text).split("<details>");
    expect(above).not.toContain("https:");
    expect(buttons(below)).toEqual([long]);
  }
  // One above the fold and one below it.
  const both = `https://a.example ${"b ".repeat(400)}https://b.example`;
  const [above = "", below = ""] = show(both).split("<details>");
  expect(buttons(above)).toEqual(["https://a.example"]);
  expect(buttons(below)).toEqual(["https://b.example"]);
  // What's cut off at the very end isn't all of it.
  const cut = `${"b ".repeat(10_290)}https://example.com/${"a".repeat(99)}`;
  expect(buttons(show(cut))).toEqual([]);
});
