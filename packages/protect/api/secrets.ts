import { API_MOST_BYTES } from "@agent-tools/internal";

/** Stream addresses can be used to watch cameras or speak through them. */
export const secretField = (path: string, name: string) =>
  /^(?:rtsps?(?:url|alias|stream|streamurl)?|stream(?:url|uri|key)|talkback(?:stream)?url|webhook(?:url|uri|id)|(?:alarm)?pin(?:codes?)?)$/i.test(
    name.replace(/[_-]/g, ""),
  ) ||
  (path.endsWith("/rtsps-stream") &&
    /^(?:high|medium|low|package)$/i.test(name));

const hideUrls = (text: string) =>
  text
    .replace(/\b(?:rtsps?|rtp|srtp):(?:\\?\/){2}[^\s"'<>]+/gi, "[hidden]")
    .replace(
      /(?:https?:\/\/[^\s/"'<>]+)?(?:\/proxy\/protect\/integration)?\/v1\/alarm-manager\/webhook\/[^\s"'<>]+/gi,
      "[hidden]",
    );

function hideInText(text: string) {
  try {
    return hideUrls(JSON.stringify(JSON.parse(text)));
  } catch {
    return hideUrls(text);
  }
}

export async function hideStreamAddresses(response: Response, path: string) {
  if (!response.body) return response;
  const { status, headers } = response;
  if (path.endsWith("/rtsps-stream") || path.endsWith("/talkback-session")) {
    // These calls can return only stream credentials or an error containing them.
    await response.body.cancel();
    return new Response(null, { status });
  }
  const type = headers.get("content-type")?.toLowerCase();
  if (type && !type.startsWith("text/") && !type.includes("json"))
    return response;
  const body = await response.bytes();
  if (body.length > API_MOST_BYTES)
    return new Response(body, { status, headers });
  const text = new TextDecoder().decode(body);
  return new Response(hideInText(text), { status, headers });
}
