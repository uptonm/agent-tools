import { type NextRequest, NextResponse } from "next/server";
import { ownAddress } from "./own-address";
import { signInPage } from "./settings";

/**
 * When a page is opened, Clerk itself makes the session, and not a script on
 * the page. Then the session names no site, or the one that the owner came
 * from. That opens nothing here, see requireOwner. But /renew can get a fresh
 * one from Clerk, which names this site, and go on.
 *
 * https://github.com/clerk/javascript/issues/9249
 */
const PAGE = "/renew";

/** Anyone may read these two, and they never read a session. So none is renewed for them. */
const PUBLIC_PAGES = ["/terms", "/privacy"];

/** In the address of the page it goes on to. So it happens once, and never in circles. */
const MARK = "renewed";

/** Two slashes at the start of a path would lead to another site. */
const onePath = ({ pathname }: URL) => pathname.replace(/^\/+/, "/");

/**
 * Where to go instead, if it's somebody opening a page with a session that
 * wasn't made for this site. Anything else is refused by the page itself.
 */
export function detourFor(
  request: NextRequest,
  madeFor: string | undefined,
): NextResponse | undefined {
  const isPageLoad =
    request.method === "GET" &&
    // Browsers from before 2023 don't say it.
    (request.headers.get("sec-fetch-dest") ?? "document") === "document";
  const asked = new URL(request.url);
  const wasRenewed = asked.searchParams.has(MARK);
  const isOurs = madeFor === ownAddress();
  if (!isPageLoad || asked.pathname === PAGE) return undefined;
  if (PUBLIC_PAGES.includes(asked.pathname)) return undefined;
  if (isOurs && !wasRenewed) return undefined;

  asked.pathname = onePath(asked);
  for (const name of [...asked.searchParams.keys()]) {
    // Clerk's own work only once.
    if (name === MARK || name.startsWith("__clerk")) {
      asked.searchParams.delete(name);
    }
  }
  if (isOurs) return NextResponse.redirect(asked);
  const page = new URL(PAGE, asked);
  if (wasRenewed) {
    page.searchParams.set("failed", "1");
    return NextResponse.redirect(page);
  }
  page.searchParams.set("to", `${asked.pathname}${asked.search}`);
  // Another site's session is only replaced when the owner says so.
  if (madeFor && madeFor !== signInPage()?.origin) {
    page.searchParams.set("ask", "1");
  }
  return NextResponse.redirect(page);
}

/** Where to go on, with the mark and without: only ever a page of ours. */
export function wayBack(to: string | string[] | undefined) {
  const own = ownAddress();
  const isAddress = typeof to === "string" && URL.canParse(to, own);
  const url = new URL(isAddress ? to : "/", own);
  const isOurs = url.origin === own && url.pathname !== PAGE;
  const target = isOurs ? url : new URL(own);
  const path = onePath(target);
  const page = `${path}${target.search}`;
  target.searchParams.set(MARK, "1");
  return { page, markedPage: `${path}${target.search}` };
}
