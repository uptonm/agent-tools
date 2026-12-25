/** Where the fake T3 Code is. The name in it is made up, like everything there. */
export const T3_CODE = "https://prod-acme.t3-connect.example.com";

// Preloaded into the hosted app's server, this sends what's meant for that
// address to the fake in the other process. Without it, nothing changes.
const { FAKE_T3_CODE_URL } = process.env;
if (FAKE_T3_CODE_URL) {
  const realFetch = globalThis.fetch;
  const reroute = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== T3_CODE) return realFetch(input, init);
    return realFetch(
      new URL(url.pathname + url.search, FAKE_T3_CODE_URL),
      init,
    );
  };
  globalThis.fetch = Object.assign(reroute, realFetch);
}
