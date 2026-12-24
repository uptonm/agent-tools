// Takes every picture. Run it with build.sh, which starts it through the shared lock.
import { chromium } from "playwright-core";
const [out, browserPath] = process.argv.slice(2);
/** Page, file, and how high a phone's picture is, where 844 px don't show all of it. */
const PHONE = [
  ["list", "messages/1-list"], ["opened", "messages/2-conversation", 1130], ["empty", "messages/3-empty"], ["stuck", "messages/4-stuck"], ["talked", "messages/5-talked-into"],
  ["both", "approvals/1-both-waiting"], ["nothing", "approvals/2-nothing-waiting"], ["request", "approvals/3-after-a-message", 1130],
  ["lock", "notifications/1-lock-screen"], ["tapped", "notifications/2-after-the-tap"], ["answered", "notifications/3-answered"], ["devices", "notifications/4-notifications", 960], ["turnon", "notifications/5-turn-on"], ["stopped", "notifications/6-stopped-working"],
];
const DESKTOP = [["opened", "messages/2-conversation", 960], ["stuck", "messages/4-stuck"], ["request", "approvals/3-after-a-message", 960], ["devices", "notifications/4-notifications"]];
const only = process.env.ONLY?.split(",");
const browser = await chromium.launch({ executablePath: browserPath, args: ["--allow-file-access-from-files"] });
for (const [width, usual, list] of [[390, 844, PHONE], [1280, 800, DESKTOP]]) {
  for (const [page, file, height = usual] of list) {
    if (only && !only.includes(page)) continue;
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: "dark" });
    tab.on("pageerror", (error) => console.log(page, width, error.message));
    await tab.goto(`file://${process.cwd()}/index.html?p=${page}`);
    // Without any font on the machine, the browser draws no text at all and says nothing.
    const fonts = await tab.evaluate(async () => {
      await Promise.all(["450 13px 'Inter Variable'", "450 13px 'JetBrains Mono Variable'"].map((font) => document.fonts.load(font)));
      const word = document.createElement("span");
      word.textContent = "Messages";
      document.body.append(word);
      const { width } = word.getBoundingClientRect();
      word.remove();
      return { loaded: document.fonts.check("450 13px 'Inter Variable'"), width };
    });
    if (!fonts.loaded || fonts.width === 0) throw new Error(`No text in ${page}. Set FONTCONFIG_FILE to a file that names a folder with a font.`);
    // What scrolls has content that the picture doesn't show.
    const hidden = await tab.evaluate(() => [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => `${e.className}: ${e.scrollHeight - e.clientHeight} px`));
    const wide = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (hidden.length || wide > 0) console.log(page, width, "out of sight:", hidden.join("; "), "too wide:", wide);
    const cut = await tab.evaluate(() => [...document.querySelectorAll("*")].filter((e) => getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.slice(0, 50)));
    if (cut.length) console.log(page, width, "cut with an ellipsis:", cut.join(" | "));
    // The kit doesn't cut a long title in the header: it runs under the button.
    const under = await tab.evaluate(() => {
      const right = (e) => { const range = document.createRange(); range.selectNodeContents(e); return range.getBoundingClientRect().right; };
      const crumbs = document.querySelector(".ls-crumbs"), button = crumbs?.closest("header, .ls-header, .head")?.querySelector(".ls-btn");
      return crumbs && button ? right(crumbs) - button.getBoundingClientRect().left : 0;
    });
    if (under > 0) console.log(page, width, "title runs under the button:", under);
    await tab.screenshot({ path: `${out}/${file}-${width}.png` });
    await tab.close();
  }
}
await browser.close();
