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
