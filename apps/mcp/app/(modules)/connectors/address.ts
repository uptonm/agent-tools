import { type Connector, type Found, ToolError } from "@agent-tools/internal";
import { lookOnHomeBox, searchFor } from "../../../home-box/find";

/**
 * What somebody may mean by the address they typed: maybe without https://, or
 * copied from their browser with the page they were on. The best guess is first.
 */
export function meantBy(
  typed: string,
  addressOn: (host: string) => string,
): string[] {
  const text = typed.trim();
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(text);
  const guesses = (hasScheme ? [""] : ["https://", "http://"]).flatMap(
    (scheme) => {
      const url = URL.parse(scheme + text);
      if (!url || !/^https?:$/.test(url.protocol)) return [];
      return [url.origin + url.pathname.replace(/\/+$/, ""), url.origin];
    },
  );
  const [first] = guesses;
  if (!first) return [];
  const { hostname, port } = new URL(first);
  const usual = addressOn(hostname);
  return [
    ...new Set(hasScheme || port ? [...guesses, usual] : [usual, ...guesses]),
  ];
}

/** Where the service answers on the machine that the user typed the address of. */
export async function locate(
  userId: string,
  connector: Connector,
  typed: string,
): Promise<Found[number]> {
  const { label } = connector;
  const search = searchFor(connector);
  if (!search) throw new Error(`${label} has no address.`);
  const guesses = meantBy(typed, search.addressOn);
  const [first] = guesses;
  if (!first) {
    throw new ToolError(
      "invalid_input",
      `That isn't an address. Type it like this: ${search.addressOn("192.168.1.1")}`,
    );
  }
  const looks = guesses.map((address) =>
    lookOnHomeBox(userId, connector, address),
  );
  // One that is right ends this before the others have failed.
  for (const look of looks) look.catch(() => {});
  let isSomething = false;
  for (const [at, address] of guesses.entries()) {
    const looked = await looks[at];
    if (looked?.is === "it") return { address, isTrusted: looked.isTrusted };
    isSomething ||= looked?.is === "something-else";
  }
  throw new ToolError(
    "not_found",
    isSomething
      ? `Something answers at ${first}, but it isn't ${label}. Check the address, or have it found for you.`
      : `Nothing answers at ${first}. Check that ${label} is on and that the address is right, or have it found for you.`,
  );
}
