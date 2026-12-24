import { PasswordField, TextField } from "../../../design/field";

/** Cloudflare's service token, as its page shows it. */
export function AccessFields() {
  return (
    <>
      <TextField
        label="Service token: client ID"
        name="accessId"
        mono
        autoComplete="off"
        spellCheck={false}
        required
      />
      <PasswordField
        label="Service token: client secret"
        name="accessSecret"
        autoComplete="off"
        required
      />
      <TextField
        label="Expires"
        type="date"
        name="accessExpiresOn"
        optional
        help="Cloudflare shows this next to the token. Only a reminder."
      />
    </>
  );
}
