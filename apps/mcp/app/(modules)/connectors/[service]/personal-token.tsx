import { GITHUB_PAT_SCOPES } from "@agent-tools/internal";
import { notificationsCredential } from "../../../../calls/github-credentials";
import {
  expiryRange,
  personalMetadata,
  personalTokenExpired,
} from "../../../../db/github-personal";
import { PasswordField, TextField } from "../../../../design/field";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import styles from "./fields-form.module.css";
import { disconnectPersonal, savePersonal } from "./personal-actions";

export async function PersonalToken({ userId }: { userId: string }) {
  const [saved, credential] = await Promise.all([
    personalMetadata(userId),
    notificationsCredential(userId),
  ]);
  const range = expiryRange();
  return (
    <div id="personal-access-token">
      <TitledCard title="Personal access token">
        <div className={styles.fields}>
          <p>
            <strong>Repository notifications · {credential.state}</strong>
          </p>
          <p>{credential.reason}</p>
          <p className="ls-help">
            Repository notifications, stargazers, subscribers, user Codespaces,
            user Projects, Packages and user billing reports use this token.
            Changes appear on GitHub as yours. Check each agent’s access under
            Who may use it. Other tools use the GitHub App.
          </p>
          {saved && (
            <form
              action={disconnectPersonal.bind(null, saved.version)}
              className={styles.fields}
            >
              <p>
                {saved.name} · {saved.length} characters ·{" "}
                {saved.expiry === null
                  ? "No expiry date saved"
                  : `${personalTokenExpired(saved.expiry) ? "Expired" : "Expires"} ${saved.expiry} (entered by you)`}
              </p>
              <div>
                <SubmitButton variant="danger" working="Disconnecting…">
                  Disconnect personal token
                </SubmitButton>
              </div>
            </form>
          )}
          {saved && (
            <p>
              In GitHub Settings → Developer settings → Personal access tokens →
              Tokens (classic), create a token with these scopes and paste it
              here. <code>{GITHUB_PAT_SCOPES}</code>. You can enter an expiry
              date within the next 30 days.
            </p>
          )}
          <p className="ls-help">
            Replacing a token or disconnecting the token or GitHub only removes
            the saved copy. To revoke the token on GitHub, delete it under
            Tokens (classic).
          </p>
          <form
            className={styles.fields}
            action={savePersonal.bind(null, saved?.version)}
          >
            <TextField
              label="Token name"
              name="name"
              autoComplete="off"
              maxLength={80}
              required
            />
            <TextField
              label="Expiry date"
              name="expiry"
              type="date"
              {...range}
              optional
            />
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
