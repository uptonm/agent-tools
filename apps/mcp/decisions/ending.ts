/**
 * A pull request or a commit, and nothing after it. It's the whole address as
 * `URL` writes it, so there's no other host, port, name or password in it.
 * Whoever needs a link to something else on GitHub adds that here, but nothing
 * that does something when it's opened, such as a sign-in or a download.
 */
const ON_GITHUB =
  /^https:\/\/github\.com\/[\w-]{1,39}\/[\w.-]{1,100}\/(pull\/\d{1,10}|commit\/[0-9a-f]{40})$/;

/**
 * A link that the page may show under an ending, or undefined. The kind that
 * returns one can have it from a service, and one that leads anywhere else
 * would stand among Agent Tools' own words. So it's checked where it's saved,
 * and once more where it's shown.
 *
 * It returns the address as it was read here, and not as it came in, so nobody
 * can read it another way.
 */
export function linkToGitHub(link: unknown): string | undefined {
  const href = typeof link === "string" ? URL.parse(link)?.href : undefined;
  return href !== undefined && ON_GITHUB.test(href) ? href : undefined;
}
