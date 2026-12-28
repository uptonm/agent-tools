import { expiryRange, personalMetadata } from "../../../../db/github-personal";
import { PasswordField, TextField } from "../../../../design/field";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import styles from "./fields-form.module.css";
import { disconnectPersonal, savePersonal } from "./personal-actions";

export async function PersonalToken({ userId }: { userId: string }) {
  const saved = await personalMetadata(userId);
  const range = expiryRange();
  return (
    <TitledCard title="Personal access token">
      <div className={styles.fields}>
        {saved && (
          <form
            action={disconnectPersonal.bind(null, saved.version)}
            className={styles.fields}
          >
            <p>
              {saved.name} · {saved.length} characters ·{" "}
              {saved.expiry && saved.expiry < range.min ? "Expired" : "Expires"}{" "}
              {saved.expiry} (entered by you)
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
          Tokens (classic), create an expiring token (30 days or shorter) with
          only the <code>notifications</code> scope, then paste it here.
        </p>
        <p className="ls-help">
          Replacing a token or disconnecting the token or GitHub only removes
          the saved copy. To revoke the token on GitHub, delete it under Tokens
          (classic).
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
            required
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
  );
}
