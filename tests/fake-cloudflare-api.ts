const HOSTS = ["dash.cloudflare.com", "api.cloudflare.com"];
/** Addresses that the home box's setup is tried with. */
const HOME_BOX = /^home-(box|connection)[a-z0-9-]*\.example\.com$/;

/** Sends everything meant for Cloudflare to the server in fake-cloudflare-server.ts. Returns the way back. */
export function rerouteCloudflare(fakeUrl: string): () => void {
  const realFetch = globalThis.fetch;
  const reroute = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (HOME_BOX.test(url.hostname)) {
      const edge = `/edge/${url.hostname}${url.pathname}`;
      const response = await realFetch(new URL(edge, fakeUrl), init);
      if (response.status === 599) throw new TypeError("getaddrinfo ENOTFOUND");
      return response;
    }
    if (!HOSTS.includes(url.host)) return realFetch(input, init);
    return realFetch(new URL(url.pathname + url.search, fakeUrl), init);
  };
  globalThis.fetch = Object.assign(reroute, realFetch);
  return () => {
    globalThis.fetch = realFetch;
  };
}

// Set when this is preloaded into the hosted app's server.
const { FAKE_CLOUDFLARE_URL } = process.env;
if (FAKE_CLOUDFLARE_URL) rerouteCloudflare(FAKE_CLOUDFLARE_URL);
