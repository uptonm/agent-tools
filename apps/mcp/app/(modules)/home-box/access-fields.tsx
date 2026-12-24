/** Cloudflare's service token, as its page shows it. */
export function AccessFields() {
  return (
    <>
      <p>
        <label>
          Cloudflare service token: client ID{" "}
          <input name="accessId" autoComplete="off" required />
        </label>
      </p>
      <p>
        <label>
          Cloudflare service token: client secret{" "}
          <input
            type="password"
            name="accessSecret"
            autoComplete="off"
            required
          />
        </label>
      </p>
      <p>
        <label>
          Expires (optional) <input type="date" name="accessExpiresOn" />
        </label>{" "}
        <small>Cloudflare shows this next to the token. Only a reminder.</small>
      </p>
    </>
  );
}
