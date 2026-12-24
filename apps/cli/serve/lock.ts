import {
  type HomeBoxRefusal,
  type HomeBoxRequest,
  openRequest,
} from "@agent-tools/internal";

/** How old a request may be, and how far apart the two clocks. */
const MAX_AGE_MS = 60_000;
/** Junk can't make the box ask for its token more often than this. */
const REFETCH_MS = 1_000;

type Opened =
  { request: HomeBoxRequest; token: string } | { refused: HomeBoxRefusal };

/**
 * Decides which requests get in. The token is only ever in memory, and comes
 * from the hosted app: again when a request doesn't open, because it may have
 * been replaced.
 */
export function createLock(fetchToken: () => Promise<string | undefined>) {
  // Anything sent before this may have been answered by an earlier `serve`.
  const startedAt = Date.now();
  const answered = new Map<string, number>();
  let token: string | undefined;
  let fetchedAt = Number.NEGATIVE_INFINITY;
  let fetching: Promise<void> | undefined;

  function refreshToken(): Promise<void> {
    fetching ??= (async () => {
      if (Date.now() - fetchedAt < REFETCH_MS) return;
      fetchedAt = Date.now();
      token = await fetchToken();
    })().finally(() => {
      fetching = undefined;
    });
    return fetching;
  }

  function tryToOpen(text: string) {
    const request = token && openRequest(token, text);
    return token && request ? { request, token } : undefined;
  }

  return {
    /** Whether the hosted app has a token for this machine. */
    async isSetUp(): Promise<boolean> {
      await refreshToken();
      return token !== undefined;
    },
    async open(text: string): Promise<Opened> {
      let opened = tryToOpen(text);
      if (!opened) {
        // Keeps the old token when the hosted app can't be reached.
        await refreshToken().catch(() => {});
        opened = tryToOpen(text);
      }
      if (!opened) return { refused: "token" };

      const now = Date.now();
      const { id, sentAt } = opened.request;
      if (sentAt < startedAt || Math.abs(now - sentAt) > MAX_AGE_MS) {
        return { refused: "old" };
      }
      if (answered.has(id)) return { refused: "repeated" };
      answered.set(id, sentAt);
      for (const [each, time] of answered) {
        if (now - time > MAX_AGE_MS) answered.delete(each);
      }
      return opened;
    },
  };
}
