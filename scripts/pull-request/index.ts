import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { withAddresses } from "./blocks";
import { problemsOf } from "./check";
import {
  changePullRequest,
  findPullRequest,
  openPullRequest,
  pushBranch,
} from "./github";
import { attachLink, readIssue } from "./issues";
import { keepFiles, removeOld } from "./keep";
import { findSection, issuesIn, placesIn, writeLinks } from "./links";
import { makeCoverage, makePictures } from "./proof";
import { fill, isEmpty, readText, writeText } from "./template";
import { findHead, findVersions, newWork } from "./versions";
import { count } from "./words";

const HELP = `bun run pull-request: makes the text of this branch's pull request, and opens or updates it.

  --spec <file#section>    What it makes true: docs/specs/agent-identities.md#presets. Again for more.
  --issue <UPT-1,UPT-2>    The issues it belongs to.
  --what <file>            "What changes", in your words. Without it, what's there stays.
  --title <text>           Needed to open one.
  --pictures <folder>      Pictures that you took, next to its own: "Agents page.before.png", "Agents page.after.png".
  --skip <part>=<why>      Leaves out its own pictures or coverage, and says why: --skip coverage="..."
  --base <branch>          Where it goes. main if you don't say.
  --queue <command>        Waits for its turn with heavy work: ~/.cache/att/heavy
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
    base: { type: "string", default: "main" },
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
  const versions = await findVersions(
    existing?.mergedAs ? `${existing.mergedAs}^` : `origin/${flags.base}`,
    commit,
  );
  const text = readText(existing?.body ?? "");
  if (flags.what) text.changes = await Bun.file(flags.what).text();

  const places = flags.spec ?? placesIn(text.links);
  const ids = flags.issue?.join(",").split(/[,\s]+/) ?? issuesIn(text.links);
  if (places.length === 0) throw new Error("Name the spec with --spec.");
  if (ids.length === 0) throw new Error("Name the issue with --issue.");
  const title = flags.title ?? existing?.title;
  if (!title) throw new Error("Give it a --title.");
  if (isEmpty(text.changes)) throw new Error("Say what changes with --what.");
  const sections = places.map(findSection);
  const issues = await Promise.all(ids.map(readIssue));
  text.links = fill(text.links, writeLinks(sections, issues, commit), commit);

  const work = await newWork();
  const folder = flags.try ? resolve(flags.try) : join(work, "files");
  await mkdir(folder, { recursive: true });
  const wishes = {
    work,
    pictures: flags.pictures,
    skip: readSkips(flags.skip),
    queue: flags.queue?.split(" ") ?? [],
  };
  const pictures = await makePictures(versions, folder, wishes);
  const coverage = await makeCoverage(versions, folder, wishes);
  const writeBody = (addressOf: (file: string) => string) => {
    const made = (part: "pictures" | "coverage", proof: string) =>
      fill(text[part], withAddresses(proof, addressOf), commit);
    const body = writeText({
      ...text,
      pictures: made("pictures", pictures),
      coverage: made("coverage", coverage),
    });
    const problems = problemsOf(body, commit);
    if (problems.length > 0) throw new Error(problems.join("\n"));
    return body;
  };
  // Before anything leaves this machine.
  const draft = writeBody((file) => file);
  if (flags.try) {
    await Bun.write(join(folder, "text.md"), draft);
    await rm(work, { recursive: true });
    return console.log(`${join(folder, "text.md")}: "${title}"`);
  }

  const kept = await keepFiles(folder, branch, commit);
  await rm(work, { recursive: true });
  const body = writeBody(kept.addressOf);
  // The text goes first: the check runs on the push, and wants a text for that commit.
  if (existing) await changePullRequest(existing.number, { title, body });
  if (!existing?.mergedAs) await pushBranch(branch);
  const { number, url } =
    existing ?? (await openPullRequest(branch, flags.base, { title, body }));
  const size = (kept.bytes / 1_000_000).toFixed(1);
  console.log(`${url}\nIt shows ${count(kept.files, "file")}, ${size} MB.`);

  const link = `Pull request ${number}: ${title}`;
  for (const { id } of issues) {
    await attachLink(id, url, link).catch(({ message }) =>
      console.log(`${id} doesn't have the link yet: ${message}`),
    );
  }
  const old = await removeOld();
  if (old.length > 0) console.log(`Removed old pictures: ${old.join(", ")}`);
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
