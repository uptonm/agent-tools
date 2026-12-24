import type { HomeBox } from "../../../db/home-box";
import { AccessFields } from "./access-fields";
import { replaceAccess, replaceToken } from "./actions";

const lastFour = (text: string) => `••••${text.slice(-4)}`;

/** The two locks. Only their last four characters are ever shown. */
export function Tokens(props: {
  box: HomeBox & { accessExpiresOn: string | null };
}) {
  const { accessId, accessExpiresOn, token } = props.box;
  return (
    <table>
      <thead>
        <tr>
          <th>Protected by</th>
          <th>Token</th>
          <th>Expires</th>
          <th />
        </tr>
      </thead>
      <tbody>
        <tr>
          <th>Cloudflare service token</th>
          <td>
            <code>{lastFour(accessId.replace(/\.access$/, ""))}</code>
          </td>
          <td>{accessExpiresOn ?? "Not noted"}</td>
          <td>
            <details>
              <summary>Replace</summary>
              <form action={replaceAccess}>
                <AccessFields />
                <p>
                  We check the new one first and keep the old one until it
                  works.
                </p>
                <button type="submit">Check and replace</button>
              </form>
            </details>
          </td>
        </tr>
        <tr>
          <th>agent-tools token</th>
          <td>
            <code>{lastFour(token)}</code>
          </td>
          <td>Never</td>
          <td>
            <form action={replaceToken}>
              <button type="submit" aria-label="Replace agent-tools token">
                Replace
              </button>
            </form>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
