/**
 * In front of every name, because the page has names of its own. Without it, a
 * heading could take one of those and stop the page from working.
 */
const IN_FRONT = "section-";
/** Longer names make addresses that nobody can send. */
const MOST_CHARACTERS = 200;

/** All but letters, numbers, spaces, "-" and "_", as GitHub does it. */
const NOT_IN_A_NAME =
  /[[^\p{L}\p{M}\p{N}\p{Pc}\- ]\p{Default_Ignorable_Code_Point}]/gv;

/** What a link such as `memory.md#who-sees-what` calls `section-who-sees-what`. */
export const sectionNamed = (name: string) => IN_FRONT + name;

/**
 * Names the sections of one text, in their order: "Who sees what" is
 * `section-who-sees-what`, and the second one with those words is
 * `section-who-sees-what-1`. What follows "section-" is the name that GitHub
 * gives it, so a link that was written for GitHub works here too.
 */
export function namesForLinks(): (words: string) => string {
  const used = new Map<string, number>();
  return (words) => {
    const name =
      words
        .toLowerCase()
        .replace(NOT_IN_A_NAME, "")
        .slice(0, MOST_CHARACTERS)
        .toWellFormed()
        .replaceAll(" ", "-") || "section";
    let free = name;
    let times = used.get(name) ?? 0;
    while (used.has(free)) free = `${name}-${++times}`;
    used.set(name, times);
    used.set(free, used.get(free) ?? 0);
    return sectionNamed(free);
  };
}
