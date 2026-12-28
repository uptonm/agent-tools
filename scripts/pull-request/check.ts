import { ATTACHMENT } from "./blocks";
import { findSection, issuesIn, placesIn } from "./links";
import { isEmpty, madeFor, PARTS, readText } from "./template";

/**
 * Says which parts of a pull request's text are missing. CI pipes in what
 * GitHub knows about it now, so a corrected text only needs a new run.
 */

const MOST = 65_536;

/** In Markdown, and in HTML with either kind of quotes or none. */
const PICTURES = [
  /!\[[^\]]*\]\(\s*<?([^\s)>]+)/g,
  /<img\b[^>]*?\ssrc\s*=\s*["']?([^\s"'>]+)/gi,
  /<source\b[^>]*?\ssrcset\s*=\s*["']?([^\s"'>]+)/gi,
];

/** Pictures that aren't there for everybody who may see the pull request. */
function hiddenIn(body: string): string[] {
  // What's in a block of code or between backticks only looks like a picture.
  const text = body
    .replaceAll(/^ {0,3}(```+|~~~+)[\s\S]*?(?:^ {0,3}\1|$(?![\s\S]))/gm, "")
    .replaceAll(/`[^`\n]*`/g, "");
  const inPicture = Array.from(
    text.matchAll(/<picture\b[\s\S]*?<\/picture>/gi),
    ([all]) => all,
  ).join("\n");
  const addressesIn = (some: string) =>
    PICTURES.flatMap((picture) =>
      Array.from(some.matchAll(picture), ([, address = ""]) => address),
    );
  return [
    ...new Set([
      ...addressesIn(text).filter((address) => !ATTACHMENT.test(address)),
      // GitHub gives those no address that works without a sign-in, whatever they are.
      ...addressesIn(inPicture),
    ]),
  ];
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Everything that's wrong, in the template's own words. */
export function problemsOf(body: string, commit: string): string[] {
  return validate(body, commit).problems;
}

function validate(body: string, commit: string) {
  let stale = 0;
  const text = readText(body);
  const problems = PARTS.filter(({ id }) => isEmpty(text[id])).map(
    ({ title, hint }) => `"${title}" is missing. ${hint}`,
  );
  const links = PARTS.find(({ id }) => id === "links");
  if (!isEmpty(text.links)) {
    const places = placesIn(text.links);
    if (places.length === 0) {
      problems.push(`"${links?.title}" has no link to a section of a spec.`);
    }
    for (const place of places) {
      try {
        findSection(place);
      } catch (error) {
        problems.push(`"${links?.title}": ${messageOf(error)}`);
      }
    }
    if (issuesIn(text.links).length === 0) {
      problems.push(`"${links?.title}" has no link to an issue in Linear.`);
    }
  }
  for (const { id, title } of PARTS) {
    const made = madeFor(text[id]);
    if (made && made !== commit) {
      stale++;
      problems.push(
        `"${title}" was made for ${made.slice(0, 7)}, and this is ${commit.slice(0, 7)}. Run the command again.`,
      );
    }
  }
  const hidden = hiddenIn(body);
  if (hidden.length > 0) {
    const more = hidden.length > 1 ? `, and ${hidden.length - 1} more` : "";
    problems.push(
      `A picture only shows for somebody who's signed in to github.com: ${hidden[0]}${more}. Each one has to be an attachment, and not in <picture>. The command does that.`,
    );
  }
  if (body.length > MOST) {
    problems.push(`It's longer than the ${MOST} letters that GitHub takes.`);
  }
  return { problems, onlyStale: stale > 0 && stale === problems.length };
}

if (import.meta.main) {
  const { body, head } = JSON.parse(await Bun.stdin.text());
  const { problems, onlyStale } = validate(body ?? "", head.sha);
  if (onlyStale && process.argv.includes("--first")) {
    process.exit(75);
  }
  for (const problem of problems) {
    // GitHub shows this on the pull request itself. A line break would end it.
    console.log(`::error::${problem.replaceAll("\n", " ")}`);
  }
  if (problems.length > 0) {
    console.log("CONTRIBUTING.md says how to make each part.");
    process.exitCode = 1;
  }
}
