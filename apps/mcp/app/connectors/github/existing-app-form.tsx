"use client";

import { useActionState } from "react";
import { saveExistingApp } from "./save-existing-app";

/** Takes an App made by hand. Usable from a phone, where the key is a downloaded file. */
export function ExistingAppForm({ savedAppId }: { savedAppId?: string }) {
  const [{ appId = savedAppId, problem }, submit, isPending] = useActionState(
    saveExistingApp,
    {},
  );
  return (
    <form action={submit}>
      <p>
        Open{" "}
        <a href="https://github.com/settings/apps">your Apps on GitHub ↗</a> and
        press Edit next to the App. That page shows its App ID. For the key, go
        to Credentials, Key pairs, and press New key. GitHub downloads a .pem
        file.
      </p>
      <p>
        <label>
          App ID{" "}
          <input
            name="appId"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={appId}
            required
          />
        </label>
      </p>
      {/* No `accept`: phones then refuse to pick a .pem file. */}
      <p>
        <label>
          Private key file <input name="keyFile" type="file" />
        </label>
      </p>
      <p>
        <label>
          or paste the whole key{" "}
          <textarea
            name="pastedKey"
            rows={3}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
      </p>
      <button type="submit" disabled={isPending}>
        Check and save
      </button>
      {problem && <p role="alert">Not saved. {problem}</p>}
    </form>
  );
}
