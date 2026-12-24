export const LOG_HOST = "productionresultssa1.blob.core.windows.net";

/** Sends everything meant for GitHub's API to the server in fake-github-server.ts. Returns the way back. */
export function rerouteGithub(fakeUrl: string): () => void {
  const realFetch = globalThis.fetch;
  const reroute = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const path = url.pathname + url.search;
    // GitHub keeps the logs of builds somewhere else.
    if (url.host === LOG_HOST) {
      return realFetch(new URL(`/log-storage${path}`, fakeUrl), init);
    }
    if (url.host !== "api.github.com") return realFetch(input, init);
    return realFetch(new URL(path, fakeUrl), init);
  };
  globalThis.fetch = Object.assign(reroute, realFetch);
  return () => {
    globalThis.fetch = realFetch;
  };
}

// Set when this is preloaded into the hosted app's server.
const { FAKE_GITHUB_URL } = process.env;
if (FAKE_GITHUB_URL) rerouteGithub(FAKE_GITHUB_URL);
