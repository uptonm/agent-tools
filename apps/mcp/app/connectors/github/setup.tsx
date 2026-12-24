import { github } from "@agent-tools/github";
import { type ComponentProps, Suspense } from "react";
import { z } from "zod";
import { ConnectorForm } from "../form";
import { CreateAppForm } from "./create-app-form";
import { ExistingAppForm } from "./existing-app-form";
import { Installation } from "./installation";

interface Props
  extends Omit<ComponentProps<typeof ConnectorForm>, "connector"> {
  userId: string;
  /** The page of the repo list, from the address. */
  page: unknown;
}

const pageSchema = z.coerce.number().int().min(1).catch(1);

const { appId, privateKey, ...otherFields } = github.fields;

/** GitHub's part of the page. It needs an App of its own instead of a key to paste. */
export function GithubSetup({ userId, page, ...form }: Props) {
  const hasApp = form.savedAt.has("privateKey");
  const choices = (
    <>
      <h3>Use an App you already have</h3>
      <ExistingAppForm savedAppId={form.settings.appId} />
      <h3>Or create a new one</h3>
      <p>
        GitHub shows you the App first. It can only read, and you pick the repos
        afterwards.
      </p>
      <CreateAppForm userId={userId} />
    </>
  );
  return (
    <>
      {!hasApp && choices}
      {hasApp && (
        <>
          <Suspense fallback={<p>Checking...</p>}>
            <Installation userId={userId} page={pageSchema.parse(page)} />
          </Suspense>
          <ConnectorForm
            connector={{ ...github, fields: otherFields }}
            {...form}
          />
          <details>
            <summary>Replace the App or its key</summary>
            {choices}
          </details>
        </>
      )}
    </>
  );
}
