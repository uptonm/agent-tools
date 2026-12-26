/** Cloudflare's signed links and the values of stored variables. */
export function secretField(path: string, name: string): boolean {
  if (["signed_url", "signedUrl", "webhook_url", "webhookUrl"].includes(name))
    return true;
  if (
    /\/(?:stream|media)\/live_inputs\b/.test(path) &&
    /^(?:stream_?key|url)$/i.test(name)
  )
    return true;
  if (/\/gateway\/audit_ssh_settings\b/.test(path) && name === "seed")
    return true;
  if (/\/sippy$/.test(path) && /^(?:account_?key|private_?key)$/i.test(name))
    return true;
  if (
    ["text", "key_base64", "key_jwk"].includes(name) &&
    /\/workers\/(?:scripts|workers|dispatch)\//.test(path)
  )
    return true;
  if (name !== "value") return false;
  return /\/(?:pages\/projects|workers\/(?:scripts|workers|dispatch)|secrets_store|environment_variables)\b/.test(
    path,
  );
}
