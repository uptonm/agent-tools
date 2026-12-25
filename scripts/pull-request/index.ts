import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { attach } from "./attachments";
import { ANY_ATTACHMENT, filesIn, withAddresses } from "./blocks";
import { problemsOf } from "./check";
import {
  changePullRequest,
  checkAgain,
  findPullRequest,
  needsPush,
  openPullRequest,
  pushBranch,
} from "./github";
import { attachLink, readIssue } from "./issues";
import { findSection, issuesIn, placesIn, writeLinks } from "./links";
import { PAGES } from "./pictures/pages";
import { makeCoverage, makePictures } from "./proof";
import { findQueue } from "./runs";
import { fill, isEmpty, readText, replaceWords, writeText } from "./template";
import { findHead, findVersions, newWork } from "./versions";
import { count } from "./words";

const HELP = `bun run pull-request: makes the text of this branch's pull request, and opens or updates it.

  --spec <file#section>    What it makes true: docs/specs/agent-identities.md#presets. Again for more.
  --issue <UPT-1,UPT-2>    The issues it belongs to.
  --what <file>            "What changes", in your words. Without it, what's there stays.
  --title <text>           Needed to open one.
  --pictures <folder>      Pictures that you took, above its own: "Agents.before.png", "Agents, phone.after.png".
  --show <page>            A page that the change is about: "Agents". Again for more. Others that differ are only named.
                           Without it, the text has the new ones and those that differ most.
  --skip <part>=<why>      Leaves out its own pictures or coverage, and says why: --skip coverage="..."
  --base <branch>          Where it goes, such as main or next. Needed to open one.
  --queue <command>        What says whose turn it is with heavy work, if not this machine's own.
  --try <folder>           Only writes the text and its files there. Nothing goes to GitHub or Linear.

The next time, --spec and --issue are only needed when they change. CONTRIBUTING.md has the rest.`;

const { values: flags } = parseArgs({
  options: {
    spec: { type: "string", multiple: true },
    issue: { type: "string", multiple: true },
    what: { type: "string" },
    title: { type: "string" },
    pictures: { type: "string" },
    show: { type: "string", multiple: true },
    skip: { type: "string", multiple: true, default: [] },
    base: { type: "string" },
    queue: { type: "string" },
    try: { type: "string" },
    help: { type: "boolean", default: false },
  },
});

/** Why a part is left out, in the words of whoever did. */
function readSkips(skips: string[]) {
  const reasons: { pictures?: string; coverage?: string } = {};
  for (const skip of skips) {
    const [, part, why] = skip.match(/^(pictures|coverage)=(.*\S.*)$/s) ?? [];
    if (!part || !why) {
      throw new Error(
        `Say why: --skip pictures="..." or --skip coverage="..."`,
      );
    }
    reasons[part as keyof typeof reasons] = why.trim();
  }
  return reasons;
}

/** More pictures than anybody looks at. */
const MOST_PICTURES = 100;

function checkPages(names: string[] = []) {
  const all = PAGES.map(({ name }) => name);
  const unknown = names.filter((name) => !all.includes(name));
  if (unknown.length === 0) return;
  throw new Error(
    `There's no page "${unknown.join('", "')}" in scripts/pull-request/pictures/pages.ts. It has: ${all.join("; ")}.`,
  );
}

async function run() {
  if (flags.help) return console.log(HELP);
  const { commit, branch } = await findHead();
  const existing = await findPullRequest(branch, commit);
  const base = existing?.base ?? flags.base;
  if (!base) throw new Error("Say where it goes: --base main or --base next.");
  if (flags.base && flags.base !== base) {
    throw new Error(
      `${existing?.url} goes into ${base}. Change that on GitHub first, or leave out --base.`,
    );
  }
  // At once, and not after all the work.
  if (!flags.try && !existing?.mergedAs) {
    await needsPush({ commit, branch, base });
  }
  const versions = await findVersions(base, commit, existing?.mergedAs);
  const words = flags.what && (await Bun.file(flags.what).text());
  const old = readText(existing?.body ?? "");
  if (isEmpty(words || old.changes)) {
    throw new Error("Say what changes with --what.");
  }
  const places = flags.spec ?? placesIn(old.links);
  const ids = flags.issue?.join(",").split(/[,\s]+/) ?? issuesIn(old.links);
  if (places.length === 0) throw new Error("Name the spec with --spec.");
  if (ids.length === 0) throw new Error("Name the issue with --issue.");
  if (!flags.title && !existing) throw new Error("Give it a --title.");
  checkPages(flags.show);
  const sections = places.map(findSection);
  const issues = await Promise.all(ids.map(readIssue));

  const work = await newWork();
  const folder = join(work, "files");
  await mkdir(folder);
  const wishes = {
    work,
    pictures: flags.pictures,
    show: flags.show,
    skip: readSkips(flags.skip),
    queue: findQueue(work, flags.queue),
  };
  const made = {
    links: writeLinks(sections, issues, commit),
    pictures: await makePictures(versions, folder, wishes),
    coverage: await makeCoverage(versions, folder, wishes),
  };

  const files = await readdir(folder);
  const shown = filesIn(Object.values(made).join("\n")).filter((file) =>
    files.includes(file),
  );
  if (shown.length > MOST_PICTURES) {
    throw new Error(
      `That's ${count(shown.length, "picture")}, and nobody looks at more than ${MOST_PICTURES}. Name the pages that the change is about with --show.`,
    );
  }
  /** The text as it is now, because somebody may have written in it in the meantime, and the new parts in it. */
  const putTogether = async (addressOf: (file: string) => string) => {
    const now = await findPullRequest(branch, commit);
    if (now && now.base !== base) {
      throw new Error(
        `${now.url} goes into ${now.base} by now. Run this again.`,
      );
    }
    const text = readText(now?.body ?? "");
    if (words) text.changes = replaceWords(text.changes, words);
    const put = (part: keyof typeof made) =>
      fill(text[part], withAddresses(made[part], addressOf), commit);
    const body = writeText({
      ...text,
      links: put("links"),
      pictures: put("pictures"),
      coverage: put("coverage"),
    });
    return { now, body, title: flags.title ?? now?.title ?? "" };
  };
  const check = (body: string) => {
    const problems = problemsOf(body, commit);
    if (problems.length > 0) throw new Error(problems.join("\n"));
  };
  // Before anything leaves this machine.
  check((await putTogether(() => ANY_ATTACHMENT)).body);

  if (flags.try) {
    const out = resolve(flags.try);
    await cp(folder, out, { recursive: true });
    const { body, title } = await putTogether((file) => file);
    await Bun.write(join(out, "text.md"), body);
    await rm(work, { recursive: true });
    return console.log(`${join(out, "text.md")}: "${title}"`);
  }
  const addresses = await attach(shown.map((file) => join(folder, file)));
  const { now, body, title } = await putTogether(
    (file) => addresses.get(join(folder, file)) ?? `kept:${file}`,
  );
  check(body);
  // Before the text, or that would be about a commit that isn't there.
  if (!now?.mergedAs) await pushBranch({ commit, branch, base });
  if (now) await changePullRequest(now.number, { title, body });
  const { number, url } =
    now ?? (await openPullRequest(branch, base, { title, body }));
  await rm(work, { recursive: true });
  console.log(`${url}\nIt shows ${count(shown.length, "picture")}.`);
  if (now && !now.mergedAs) {
    const isStarted = await checkAgain(commit).catch(({ message }) =>
      console.log(`CI may have to be started again by hand: ${message}`),
    );
    if (isStarted)
      console.log("CI had stopped at the old text. It runs again.");
  }

  const link = `Pull request ${number}: ${title}`;
  for (const { id } of issues) {
    await attachLink(id, url, link).catch(({ message }) =>
      console.log(`${id} doesn't have the link yet: ${message}`),
    );
  }
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // At once, so that nothing it started goes on.
  process.exit(1);
}
