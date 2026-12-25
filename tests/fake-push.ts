/** Where the browsers of the four companies have their notifications sent. */
const HOSTS = [
  "web.push.apple.com",
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "wns2-db5p.notify.windows.com",
];

/** Sends every notification to the server in fake-push-server.ts. Returns the way back. */
export function reroutePush(fakeUrl: string): () => void {
  const realFetch = globalThis.fetch;
  const reroute = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!HOSTS.includes(url.host)) return realFetch(input, init);
    return realFetch(new URL(`/${url.host}${url.pathname}`, fakeUrl), init);
  };
  globalThis.fetch = Object.assign(reroute, realFetch);
  return () => {
    globalThis.fetch = realFetch;
  };
}

// Set when this is preloaded into the hosted app's server.
const { FAKE_PUSH_URL } = process.env;
if (FAKE_PUSH_URL) reroutePush(FAKE_PUSH_URL);
