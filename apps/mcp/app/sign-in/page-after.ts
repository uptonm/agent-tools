export type Query = Record<string, string | string[] | undefined>;

/**
 * The page that somebody wanted when they had to sign in first. Clerk hands it
 * over as `redirect_url`, but anyone can make a link to our sign-in page. So
 * only the part after the host counts, and it always leads to a page of ours.
 */
export function pageAfter({ redirect_url: wanted }: Query): string {
  const base = "https://this.site";
  if (typeof wanted !== "string" || !URL.canParse(wanted, base)) return "/";
  const { pathname, search } = new URL(wanted, base);
  // Two slashes at the start would make a browser read a host.
  const path = `/${pathname.replace(/^[/\\]+/, "")}`;
  return path.startsWith("/sign-in") ? "/" : path + search;
}

/** The same page again, after signing in went wrong on the way. */
export const backToSignIn = (next: string, problem: string) =>
  `/sign-in?${new URLSearchParams({ redirect_url: next, problem })}`;
