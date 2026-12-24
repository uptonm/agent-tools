import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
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
import { useReady } from "./pictures/write";
import { fill, readText, writeText } from "./template";
import { CACHE, findVersions } from "./versions";

const HELP = `bun run pull-request: makes the text of this branch's pull request, and opens or updates it.

  --spec <file#section>    What it makes true: docs/specs/agent-identities.md#presets. Again for more.
  --issue <UPT-1,UPT-2>    The issues it belongs to.
  --what <file>            "What changes", in your words. Without it, what's there stays.
  --title <text>           Needed to open one.
  --pictures <folder>      Pictures that you took, next to its own: "Agents page.before.png", "Agents page.after.png".
  --skip <part>=<why>      Leaves out its own pictures or coverage, and says why: --skip coverage="..."
  --base <branch>          Where it goes. main if you don't say.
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

/** Everything that the text shows, and its files in a folder. */
async function makeProof(folder: string) {
  const skips = readSkips(flags.skip);
  const own = flags.pictures
    ? await useReady(resolve(flags.pictures), folder)
    : undefined;
  if (!skips.pictures || !skips.coverage) {
    throw new Error(
      "It can't take pictures or measure coverage yet. Skip both, and say why.",
    );
  }
  return (addressOf: (file: string) => string) => ({
    pictures: [
      own?.(addressOf),
      `${own ? "These were taken by hand. " : ""}The command took none itself: ${skips.pictures}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    coverage: `Not measured: ${skips.coverage}`,
  });
}

async function run() {
  if (flags.help) return console.log(HELP);
  const { after: commit, branch } = await findVersions(`origin/${flags.base}`);
  const existing = await findPullRequest(branch);
  const text = readText(existing?.body ?? "");
  if (flags.what) text.changes = await Bun.file(flags.what).text();

  const places = flags.spec ?? placesIn(text.links);
  const ids = flags.issue?.join(",").split(/[,\s]+/) ?? issuesIn(text.links);
  if (places.length === 0) throw new Error("Name the spec with --spec.");
  if (ids.length === 0) throw new Error("Name the issue with --issue.");
  const title = flags.title ?? existing?.title;
  if (!title) throw new Error("Give it a --title.");
  const sections = places.map(findSection);
  const issues = await Promise.all(ids.map(readIssue));
  text.links = fill(text.links, writeLinks(sections, issues, commit), commit);

  const folder = flags.try ? resolve(flags.try) : await newFolder();
  await mkdir(folder, { recursive: true });
  const write = await makeProof(folder);
  const writeBody = (addressOf: (file: string) => string) => {
    const { pictures, coverage } = write(addressOf);
    const body = writeText({
      ...text,
      pictures: fill(text.pictures, pictures, commit),
      coverage: fill(text.coverage, coverage, commit),
    });
    const problems = problemsOf(body, commit);
    if (problems.length > 0) throw new Error(problems.join("\n"));
    return body;
  };
  // Before anything leaves this machine.
  const draft = writeBody((file) => encodeURIComponent(file));
  if (flags.try) {
    await Bun.write(join(folder, "text.md"), draft);
    return console.log(`${join(folder, "text.md")}: "${title}"`);
  }

  const kept = await keepFiles(folder, branch, commit);
  await rm(folder, { recursive: true });
  const body = writeBody(kept.addressOf);
  // The text goes first: the check runs on the push, and wants a text for that commit.
  if (existing) await changePullRequest(existing.number, { title, body });
  await pushBranch(branch);
  const { number, url } =
    existing ?? (await openPullRequest(branch, flags.base, { title, body }));
  console.log(url);

  const link = `Pull request ${number}: ${title}`;
  for (const { id } of issues) {
    await attachLink(id, url, link).catch(({ message }) =>
      console.log(`${id} doesn't have the link yet: ${message}`),
    );
  }
  const old = await removeOld();
  if (old.length > 0) console.log(`Removed old pictures: ${old.join(", ")}`);
}

const newFolder = async () => {
  await mkdir(CACHE, { recursive: true });
  return mkdtemp(join(CACHE, "text-"));
};

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
