/** Linear's own page for a task, or undefined: an address from a service could lead anywhere. */
export function linkToLinear(link: string): string | undefined {
  const url = URL.parse(link);
  if (!url) return undefined;
  const { protocol, host, username, password, href } = url;
  const isLinear =
    protocol === "https:" && host === "linear.app" && !username && !password;
  return isLinear ? href : undefined;
}
