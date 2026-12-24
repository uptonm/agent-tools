/**
 * A link that the page may show under an ending, or undefined. The kind that
 * returns one can have it from a service, and one that leads anywhere else
 * would stand among Agent Tools' own words. So it's checked where it's saved,
 * and once more where it's shown.
 *
 * It returns the address as it was read here, and not as it came in, so nobody
 * can read it another way.
 */
export function linkToGitHub(link: string | undefined): string | undefined {
  const url = link === undefined ? null : URL.parse(link);
  if (!url) return undefined;
  const { protocol, host, username, password, href } = url;
  // `host` has the port in it, if there's one.
  const isGitHub =
    protocol === "https:" && host === "github.com" && !username && !password;
  return isGitHub ? href : undefined;
}
