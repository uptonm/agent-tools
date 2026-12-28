import { github } from "@agent-tools/github";
import { GITHUB_PAT_SCOPES } from "@agent-tools/internal";
import { loadApi } from "../../../../access/api-catalog";
import { notificationsCredential } from "../../../../calls/github-credentials";
import {
  personalMetadata,
  personalTokenExpired,
} from "../../../../db/github-personal";
import { PasswordField } from "../../../../design/field";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import styles from "./fields-form.module.css";
import { disconnectPersonal, savePersonal } from "./personal-actions";

export async function PersonalToken({ userId }: { userId: string }) {
  const [saved, credential, catalog] = await Promise.all([
    personalMetadata(userId),
    notificationsCredential(userId),
    loadApi(github),
  ]);
  const tools = catalog?.tools ?? [];
  const count = (route: string) =>
    tools.filter((tool) => tool.apiDetails?.authentication === route).length;
  return (
    <div id="personal-access-token">
      <TitledCard title="Personal access token">
        <div className={styles.fields}>
          <p>
            <strong>Repository notifications · {credential.state}</strong>
          </p>
          <p>{saved ? credential.reason : "Needs GitHub PAT."}</p>
          <p className="ls-help">
            Repository notifications, stargazers, subscribers, user Codespaces,
            user Projects, Packages and user billing reports use this token.
            Changes appear on GitHub as yours. Check each agent’s access under
            Who may use it. A notifications read checks only that request.
          </p>
          <p className="ls-help">
            Of {github.tools.length + tools.length} tools,{" "}
            {github.tools.length + count("GitHub App installation")} use the
            GitHub App and {count("Personal access token")} use the personal
            token. GitHub retired the {count("Retired")} Source Imports tools.
            No scope can enable them.
          </p>
          {saved && (
            <form
              action={disconnectPersonal.bind(null, saved.version)}
              className={styles.fields}
            >
              <p>
                {saved.scopes ? (
                  <>
                    Agent Tools dual auth · {saved.length} characters ·{" "}
                    {saved.expiry === null
                      ? "No expiry"
                      : `${personalTokenExpired(saved.expiry) ? "Expired" : "Expires"} ${saved.expiry}`}{" "}
                    · Verified scopes <code>{saved.scopes}</code>
                  </>
                ) : (
                  "Replace this token to verify its scopes and expiry."
                )}
              </p>
              <div>
                <SubmitButton variant="danger" working="Disconnecting…">
                  Disconnect personal token
                </SubmitButton>
              </div>
            </form>
          )}
          <p>
            In GitHub Settings → Developer settings → Personal access tokens →
            Tokens (classic), choose Generate new token (classic). Enter{" "}
            <strong>Agent Tools dual auth</strong> in Note. Expiration is
            optional. Select only <code>{GITHUB_PAT_SCOPES}</code>. Paste the
            token only here. We check the account, scopes and expiry with
            GitHub.
          </p>
          <p className="ls-help">
            Replacing a token or disconnecting the token or GitHub only removes
            the saved copy. To revoke the token on GitHub, delete it under
            Tokens (classic).
          </p>
          <form
            className={styles.fields}
            action={savePersonal.bind(null, saved?.version)}
          >
            <PasswordField
              label="Personal access token"
              name="token"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              required
            />
            <div>
              <SubmitButton working="Saving…">
                {saved ? "Replace token" : "Add token"}
              </SubmitButton>
            </div>
          </form>
        </div>
      </TitledCard>
    </div>
  );
}
