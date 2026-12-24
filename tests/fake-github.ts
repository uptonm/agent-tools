/** Sends everything meant for api.github.com to the server in fake-github-server.ts. Returns the way back. */
export function rerouteGithub(fakeUrl: string): () => void {
  const realFetch = globalThis.fetch;
  const reroute = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.host !== "api.github.com") return realFetch(input, init);
    return realFetch(new URL(url.pathname + url.search, fakeUrl), init);
  };
  globalThis.fetch = Object.assign(reroute, realFetch);
  return () => {
    globalThis.fetch = realFetch;
  };
}

// Set when this is preloaded into the hosted app's server.
const { FAKE_GITHUB_URL } = process.env;
if (FAKE_GITHUB_URL) rerouteGithub(FAKE_GITHUB_URL);
