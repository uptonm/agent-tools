import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AskToOpen, openAddress } from "../apps/mcp/app/tap-address";
import { Untrusted } from "../apps/mcp/app/untrusted";
import { tappableIn } from "../apps/mcp/texts/tappable";

// Which addresses in an agent's message can be tapped, and what stays text.

/** What can be tapped, as it's written. */
const written = (text: string) =>
  tappableIn(text).map(({ start, end }) => text.slice(start, end));
const goesTo = (text: string) => tappableIn(text).map((each) => each.address);

const TAPPED = /<a [^>]*href="#"[^>]*>([^<]*)<\/a>/g;
const show = (text: string, canTap = true) =>
  renderToStaticMarkup(<Untrusted text={text} canTap={canTap} />);
const links = (html: string) =>
  [...html.matchAll(TAPPED)].map(([, words]) => words);

/** What the owner sees after a tap. */
const ask = (address: string) =>
  renderToStaticMarkup(<AskToOpen address={address} onClose={() => {}} />);

/** What Open asks the browser for. */
function openedBy(address: string) {
  const opened: unknown[] = [];
  const before = globalThis.window;
  Object.assign(globalThis, {
    window: { open: (...all: unknown[]) => opened.push(all) },
  });
  openAddress(address);
  Object.assign(globalThis, { window: before });
  return opened;
}

test("finds an address, and leaves out what follows it", () => {
  for (const [text, address] of [
    ["See https://example.com/a.", "https://example.com/a"],
    ["(http://example.com/a?b=c#d), or", "http://example.com/a?b=c#d"],
    ["Go to HTTPS://Example.com/A!", "HTTPS://Example.com/A"],
    ["**https://example.com**", "https://example.com"],
    ["“https://example.com/a/”", "https://example.com/a/"],
    ["<https://example.com>", "https://example.com"],
    ["`https://example.com/a`", "https://example.com/a"],
    ["Here: https://example.com", "https://example.com"],
    ["Here:[a](https://example.com)", "https://example.com"],
    ["[Fix:it](https://example.com)", "https://example.com"],
    ["At 12:30,https://example.com", "https://example.com"],
    ["https://example.com/a_(b)", "https://example.com/a_(b)"],
    ["(https://example.com/a_(b))", "https://example.com/a_(b)"],
    ["(see https://example.com/a).", "https://example.com/a"],
    ["Go to https://example.com/a).", "https://example.com/a"],
    ["https://example.com!", "https://example.com"],
    ["**https://example.com!**", "https://example.com"],
    ["1.https://example.com", "https://example.com"],
    ["-https://example.com", "https://example.com"],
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
  expect(
    written("[a](https://a.example/x),[b](https://b.example/y)now"),
  ).toEqual(["https://a.example/x", "https://b.example/y"]);
  expect(written("https://a.example),https://b.example")).toEqual([
    "https://a.example",
    "https://b.example",
  ]);
});

test("an address on its own is taken exactly as it's written, in the dialog and by Open", () => {
  for (const address of [
    "https://example.com/download?name=final!",
    "https://example.com/what?",
    "https://example.com/a.",
    "https://example.com/files/report)final.pdf",
    "https://example.com/a?b=(c",
    "https://example.com/*",
  ]) {
    for (const text of [
      address,
      `Get this:\n${address}\nThen run it.`,
      `Get this\n\n  ${address}  `,
      `- ${address}\n2. ${address}`,
      `| Manual | ${address} |`,
      `( ${address} )`,
    ]) {
      const found = goesTo(text);
      expect([text, [...new Set(found)]]).toEqual([text, [address]]);
      expect(links(show(text))[0]).toBe(address);
      const [goes = ""] = found;
      expect(ask(goes)).toContain(`<p>${address}</p>`);
      expect(openedBy(goes)).toEqual([
        [address, "_blank", "noopener,noreferrer"],
      ]);
    }
  }
});

test("a bracket in the middle of an address stays in it, also where it opens", () => {
  for (const address of [
    "https://example.com/files/report)final.pdf",
    "https://example.com/files/report]final.pdf",
    "https://example.com/a?b=c)d#e)f",
  ]) {
    expect(written(`See (this) ${address}.`)).toEqual([address]);
    expect(goesTo(address)).toEqual([address]);
    expect(links(show(address))).toEqual([address]);
    const asked = ask(address);
    expect(asked).toContain(`<p>${address}</p>`);
  }
});

test("asks with the host and all of the address, and the page can't reach back", () => {
  const [address = ""] = goesTo("https://аpple.com/a");
  const asked = ask(address);
  expect(asked.replace(/<[^>]*>/g, "|")).toMatch(
    /\|xn--pple-43d\.com\|+https:\/\/xn--pple-43d\.com\/a\|.*\|Cancel\|+Open\|/,
  );
  // Nothing that a phone could load by itself, also when somebody holds it.
  expect(asked).not.toMatch(/<a |href=|src=/);
  expect(openedBy(address)).toEqual([
    [address, "_blank", "noopener,noreferrer"],
  ]);
});

test("signs around an address say where it ends", () => {
  const address = "https://example.com/download?name=final!";
  for (const text of [
    `<${address}>`,
    `See \`${address}\`.`,
    `[Get it](<${address}>)`,
    `[Get it](${address}).`,
    `[Get it](${address} "Title")`,
    `<${address}>now`,
    `(${address})`,
    `[${address}]`,
    `"${address}"`,
    `'${address}', and more`,
    `“${address}”`,
    `«${address}»`,
    `**${address}**`,
  ]) {
    expect(written(text)).toEqual([address]);
    expect(goesTo(text)).toEqual([address]);
  }
  expect(ask(address)).toContain(`<p>${address}</p>`);
  expect(written(`'${address}','https://example.org/it's'`)).toEqual([
    address,
    "https://example.org/it's",
  ]);
  // Without them, it's the end of a sentence.
  expect(written("Look at https://example.com/a!")).toEqual([
    "https://example.com/a",
  ]);
});

test("a bracket in the middle of an address stays in it, also between brackets", () => {
  const address = "https://example.com/files/report)final.pdf";
  for (const text of [
    `See (${address})`,
    `See (${address}).`,
    `(see ${address})`,
    `([Get it](${address}))`,
  ]) {
    expect(written(text)).toEqual([address]);
    expect(goesTo(text)).toEqual([address]);
  }
  expect(written("((https://example.com/a))")).toEqual([
    "https://example.com/a",
  ]);
});

/** Each says where the address in it ends, whatever that ends with. */
const AROUND = [
  ...["<|>", "`|`", "(|)", "[|]", '"|"', "'|'", "“|”", "‘|’", "«|»"],
  ...["*|*", "**|**", "[a](|)", "[a](<|>)", '[a](| "b")', "([a](|))"],
];
const AFTER = ["", ".", ", and", ")", "@mike", " https:"];

test("every sign around an address keeps all of it, and gives away nothing of others", () => {
  for (const signs of AROUND) {
    for (const after of AFTER) {
      const put = (address: string) =>
        `See ${signs.replace("|", () => address)}${after}`;
      for (const address of [
        "https://example.com",
        "https://example.com/a?b=final!",
        "https://example.com/a.",
        "https://example.com/a_(b)",
        "https://example.com/files/report)final.pdf",
        "https://example.com/it's*all;here,now/",
        "http://[::1]:3000/a?b[]=c#d",
        "https://example.com/@mike?to=https://example.org/",
      ]) {
        expect([put(address), written(put(address))]).toEqual([
          put(address),
          [address],
        ]);
      }
      for (const other of [
        "ftp://example.com/https://example.org",
        "web+calendar:https://example.com/calendar",
        "custom:(https://example.com/manual)",
        "magnet:?xt=urn:btih:01&xs=https://example.com/a",
        "mailto:a@example.com?body=https://example.com",
        "https://google.com@example.com/a",
        "https://google.com\\@example.com/a",
      ]) {
        expect([put(other), written(put(other))]).toEqual([put(other), []]);
      }
    }
  }
});

test("what follows the signs around an address says nothing about it", () => {
  for (const text of [
    "[Your bank](https://example.com)@mike",
    "(see https://example.com)@mike",
    "<https://example.com>@mike",
    '"https://example.com"@mike',
  ]) {
    expect(written(text)).toEqual(["https://example.com"]);
  }
});

test("an address in another kind of address belongs to that", () => {
  expect(written("[a](ftp://a.example/b),[b](https://b.example/c)")).toEqual([
    "https://b.example/c",
  ]);
  expect(written("ftp://a.example https://b.example")).toEqual([
    "https://b.example",
  ]);
  expect(written("https://a.example/ftp://b.example")).toEqual([
    "https://a.example/ftp://b.example",
  ]);
});

test("everything else stays text", () => {
  for (const text of [
    "example.com and www.example.com",
    "javascript:alert(1) data:text/html,a file:///etc/passwd",
    "ftp://example.com mailto:a@example.com tel:+15550109999",
    "git+https://example.com/a xhttps://example.com",
    "git-https://example.com/a git.https://example.com/a",
    "a1+b-c.https://example.com",
    "ftp://example.com/mirror/https://example.org/manual",
    "<ftp://example.com/https://example.org> (ftp://example.com/https://example.org)",
    'ftp://example.com/"https://example.org" ftp://example.com/<https://example.org>',
    "ftp://exa)mple.com/https://example.org FTP://example.com/'https://example.org'",
    "javascript:open('https://example.com') data:text/html,https://example.com",
    'javascript:open("https://example.com") data:text/html,<a>https://example.com',
    "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&xs=https://example.com/file.torrent",
    "tel:+15550109999;a=https://example.com urn:a:https://example.com",
    "Here:(https://example.com) custom:(https://example.com/manual) custom:'https://example.com/a'",
    "custom:*https://example.com/a* (custom:(https://example.com/manual))",
    "web+calendar:https://example.com/calendar here:https://example.com",
    "https://google.com)@example.com (https://google.com@example.com)",
    "[Your bank](https://google.com@example.com)@mike",
    "view-source:https://example.com blob:https://example.com/a",
    "mailto:a@example.com?body=https://example.com",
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
    "https://example.com/a\uFEFFb",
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

test("only a message has addresses to tap, and its words stay the same", () => {
  const text = "Look: [a](https://example.com/a), \u202Ethen\n<b>go</b>";
  expect(show(text, false)).not.toContain("<a ");
  expect(links(show(text))).toEqual(["https://example.com/a"]);
  expect(show(text).replace(/<\/?(?:bdi|a)[^>]*>/g, "")).toBe(
    show(text, false),
  );
});

test("a long message is never folded in the middle of an address", () => {
  const long = `https://example.com/${"a".repeat(700)}`;
  for (const text of [`Open ${long} now`, `${"b ".repeat(290)}${long}`]) {
    const [above = "", below = ""] = show(text).split("<details>");
    expect(above).not.toContain("https:");
    expect(links(below)).toEqual([long]);
  }
  // One above the fold and one below it.
  const both = `https://a.example ${"b ".repeat(400)}https://b.example`;
  const [above = "", below = ""] = show(both).split("<details>");
  expect(links(above)).toEqual(["https://a.example"]);
  expect(links(below)).toEqual(["https://b.example"]);
  // What's cut off at the very end isn't all of it.
  const cut = `${"b ".repeat(10_290)}https://example.com/${"a".repeat(99)}`;
  expect(links(show(cut))).toEqual([]);
});
