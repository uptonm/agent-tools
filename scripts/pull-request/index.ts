import { cp, mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { withAddresses } from "./blocks";
import { problemsOf } from "./check";
import {
  changePullRequest,
  findPullRequest,
  needsPush,
  openPullRequest,
  pushBranch,
} from "./github";
import { attachLink, readIssue } from "./issues";
import { addressIn, commitFiles, removeOld, sendFiles } from "./keep";
import { findSection, issuesIn, placesIn, writeLinks } from "./links";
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
  const sections = places.map(findSection);
  const issues = await Promise.all(ids.map(readIssue));

  const work = await newWork();
  const folder = join(work, "files");
  await mkdir(folder);
  const wishes = {
    work,
    pictures: flags.pictures,
    skip: readSkips(flags.skip),
    queue: findQueue(work, flags.queue),
  };
  const made = {
    links: writeLinks(sections, issues, commit),
    pictures: await makePictures(versions, folder, wishes),
    coverage: await makeCoverage(versions, folder, wishes),
  };

  // As it is now, because somebody may have written in it in the meantime.
  const now = await findPullRequest(branch, commit);
  if (now && now.base !== base) {
    throw new Error(`${now.url} goes into ${now.base} by now. Run this again.`);
  }
  const text = readText(now?.body ?? "");
  if (words) text.changes = replaceWords(text.changes, words);
  const writeBody = (addressOf: (file: string) => string) => {
    const put = (part: keyof typeof made) =>
      fill(text[part], withAddresses(made[part], addressOf), commit);
    return writeText({
      ...text,
      links: put("links"),
      pictures: put("pictures"),
      coverage: put("coverage"),
    });
  };
  const kept = await commitFiles(folder, `Pictures of ${branch} at ${commit}`);
  const body = writeBody((file) => addressIn(kept.at ?? "", file));
  // Before anything leaves this machine.
  const problems = problemsOf(body, commit);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const title = flags.title ?? now?.title ?? "";

  if (flags.try) {
    const out = resolve(flags.try);
    await cp(folder, out, { recursive: true });
    await Bun.write(
      join(out, "text.md"),
      writeBody((file) => file),
    );
    await rm(work, { recursive: true });
    return console.log(`${join(out, "text.md")}: "${title}"`);
  }
  if (kept.at) await sendFiles(kept.at, branch);
  // Before the text, or that would be about a commit that isn't there.
  if (!now?.mergedAs) await pushBranch({ commit, branch, base });
  if (now) await changePullRequest(now.number, { title, body });
  const { number, url } =
    now ?? (await openPullRequest(branch, base, { title, body }));
  await rm(work, { recursive: true });
  const size = (kept.bytes / 1_000_000).toFixed(1);
  console.log(`${url}\nIt shows ${count(kept.files, "file")}, ${size} MB.`);

  const link = `Pull request ${number}: ${title}`;
  for (const { id } of issues) {
    await attachLink(id, url, link).catch(({ message }) =>
      console.log(`${id} doesn't have the link yet: ${message}`),
    );
  }
  const gone = await removeOld();
  if (gone.length > 0) console.log(`Removed old pictures: ${gone.join(", ")}`);
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // At once, so that nothing it started goes on.
  process.exit(1);
}
