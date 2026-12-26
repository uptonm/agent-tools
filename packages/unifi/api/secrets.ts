const hotspot = /\/hotspot\/(?:guests|vouchers)(?:\/|$)/i;
const vpnOrRadius = /\/(?:vpn|radius)\//i;

export function secretField(path: string, name: string): boolean {
  const field = name.replace(/[_-]/g, "").toLowerCase();
  return (
    (hotspot.test(path) &&
      /^(?:code|vouchercode|guestcode|personalwifipassword)$/.test(field)) ||
    (vpnOrRadius.test(path) &&
      /^(?:key|psk|vpnkey|tlskey|clientconfiguration|configurationfile)$/.test(
        field,
      ))
  );
}

export async function hideCredentialReplies(response: Response, path: string) {
  if (!response.body) return response;
  const mayHaveCredentials =
    hotspot.test(path) ||
    vpnOrRadius.test(path) ||
    /\/wifi\/broadcasts(?:\/|$)/.test(path);
  if (!mayHaveCredentials) return response;
  if (
    response.ok &&
    response.headers.get("content-type")?.toLowerCase().includes("json")
  ) {
    const bytes = await response.clone().bytes();
    if (bytes.length > API_MOST_BYTES) return response;
    try {
      const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (value && typeof value === "object") return response;
    } catch {
      // The field filter needs a structured response.
    }
  }
  // An error or malformed response can echo a credential as bare text.
  await response.body.cancel();
  return new Response(null, { status: response.status });
}

import { API_MOST_BYTES } from "@agent-tools/internal";
