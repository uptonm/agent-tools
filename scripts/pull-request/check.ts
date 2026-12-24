import { findSection, issuesIn, placesIn } from "./links";
import { isEmpty, madeFor, PARTS, readText } from "./template";

/**
 * Says which parts of a pull request's text are missing. CI pipes in what
 * GitHub knows about it now, so a corrected text only needs a new run.
 */

const MOST = 65_536;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Everything that's wrong, in the template's own words. */
export function problemsOf(body: string, commit: string): string[] {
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
      problems.push(
        `"${title}" was made for ${made.slice(0, 7)}, and this is ${commit.slice(0, 7)}. Run the command again.`,
      );
    }
  }
  if (body.length > MOST) {
    problems.push(`It's longer than the ${MOST} letters that GitHub takes.`);
  }
  return problems;
}

if (import.meta.main) {
  const { body, head } = JSON.parse(await Bun.stdin.text());
  const problems = problemsOf(body ?? "", head.sha);
  for (const problem of problems) {
    // GitHub shows this on the pull request itself. A line break would end it.
    console.log(`::error::${problem.replaceAll("\n", " ")}`);
  }
  if (problems.length > 0) {
    console.log("CONTRIBUTING.md says how to make each part.");
    process.exitCode = 1;
  }
}
