/**
 * The push services of Apple, Google, Mozilla and Microsoft. A name that starts
 * with a dot stands for everything below it.
 */
const PUSH_SERVICES = [
  ".push.apple.com",
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  ".notify.windows.com",
];

/**
 * The address in the one form that it's saved and used in, or undefined when
 * notifications may not go there. A browser names it, so without this check the
 * site would send requests to anywhere.
 */
export function pushAddressOf(address: string): string | undefined {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || url.port) return undefined;
  if (url.username || url.password) return undefined;
  const isKnown = PUSH_SERVICES.some((name) =>
    name.startsWith(".") ? url.hostname.endsWith(name) : url.hostname === name,
  );
  // Whatever comes after "#" is never sent.
  url.hash = "";
  return isKnown ? url.href : undefined;
}
