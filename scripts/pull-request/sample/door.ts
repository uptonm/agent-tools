import { APP_HOST } from "../../../tests/fake-clerk";

/** The way into a sample that stays open. It signs a browser in, and ends every redirect that leads out of the sample. */

export const SIGN_IN = "/sample/sign-in";
const OUTSIDE = "/sample/outside";

export interface Site {
  /** Where it runs. */
  app: string;
  /** What a browser has that's signed in. */
  cookies: string[];
  /** Where it sends one that isn't. */
  signInPage: string;
}

const pathOf = ({ pathname, search }: URL) => pathname + search;

/** The same place as a path in the sample, for a browser that knows the sample by this host. */
function placeIn(
  { app, signInPage }: Site,
  address: string,
  host: string,
): string {
  const to = new URL(address, app);
  if ([host, new URL(app).host, APP_HOST].includes(to.host)) return pathOf(to);
  const signIn = new URL(signInPage);
  if (to.origin === signIn.origin && to.pathname === signIn.pathname) {
    const back = new URL(to.searchParams.get("redirect_url") ?? "/", app);
    return `${SIGN_IN}?${new URLSearchParams({ to: pathOf(back) })}`;
  }
  return `${OUTSIDE}?${new URLSearchParams({ to: to.origin })}`;
}

const page = (words: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Sample</title><body style="font:16px/1.5 system-ui;margin:20vh auto;max-width:28rem;padding:0 1rem">
<p>${words}</p><p><a href="/">Back to the sample</a></p>`,
    { headers: { "content-type": "text/html" } },
  );

/** Next.js names the place after an action in a header of its own, with how to go there. */
const ACTION = "x-action-redirect";

/** Passes everything on to the site, for whoever comes to this socket. */
export function openDoor(site: Site, socket: string) {
  async function pass(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const answer = await fetch(site.app + pathOf(url), {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: "manual",
      decompress: false,
    });
    const headers = new Headers(answer.headers);
    // Whoever sends it on divides it up again.
    headers.delete("transfer-encoding");
    const to = headers.get("location");
    if (to) headers.set("location", placeIn(site, to, url.host));
    const [, after = "", how] = headers.get(ACTION)?.match(/^(.*);(.*)$/) ?? [];
    if (after) headers.set(ACTION, `${placeIn(site, after, url.host)};${how}`);
    return new Response(answer.body, { status: answer.status, headers });
  }
  return Bun.serve({
    unix: socket,
    // The first look at a page can take a while on a busy machine.
    idleTimeout: 120,
    routes: {
      [SIGN_IN]: (request) => {
        const { host, searchParams } = new URL(request.url);
        const to = searchParams.get("to") ?? "/";
        const headers = new Headers({ location: placeIn(site, to, host) });
        for (const cookie of site.cookies) {
          headers.append("set-cookie", `${cookie}; Path=/; SameSite=Lax`);
        }
        return new Response(null, { status: 302, headers });
      },
      [OUTSIDE]: ({ url }) =>
        page(
          `Here, the real site leads to ${Bun.escapeHTML(new URL(url).searchParams.get("to") ?? "another site")}. The sample reaches no real service, so it ends here.`,
        ),
    },
    fetch: pass,
  });
}
