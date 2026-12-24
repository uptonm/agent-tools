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
 * Whether notifications may go to this address. A browser names it, so without
 * this check the site would send requests to anywhere.
 */
export function isPushAddress(address: string): boolean {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || url.port) return false;
  if (url.username || url.password) return false;
  return PUSH_SERVICES.some((name) =>
    name.startsWith(".") ? url.hostname.endsWith(name) : url.hostname === name,
  );
}
