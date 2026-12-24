import { Button, InlineAlert } from "@agent-tools/design-kit";
import type { Connector, PasswordSignIn } from "@agent-tools/internal";
import type { ReactNode } from "react";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { DRAFT, type Draft, pathOf } from "../draft";
import { signIn } from "../guide-actions";
import { FieldInput } from "./field-input";
import styles from "./guide.module.css";

interface Props {
  connector: Connector;
  connection: PasswordSignIn;
  draft: Draft | undefined;
  /** The same as it came, for the next form. */
  sealed: string;
  /** Where it already works without. */
  isQuiet?: boolean;
}

/** For a service that only knows passwords: typed in once, and never saved. */
export function SignIn({
  connector,
  connection,
  draft,
  sealed,
  isQuiet,
}: Props) {
  const { service, label } = connector;
  const { asks, code, ends } = connection;
  const isCode = draft?.goesOn !== undefined && code !== undefined;
  const fields = isCode ? { code } : asks;
  return (
    <form action={signIn} className={styles.step}>
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name={DRAFT} value={sealed} />
      {Object.entries(fields).map(([name, field]) => (
        <FieldInput
          key={name}
          name={name}
          field={field}
          value={draft?.entered[name]}
          isCode={name === "code"}
        />
      ))}
      {!isCode && (
        <p className={styles.quiet}>
          {`Your password goes to ${label} once and isn’t saved. Agent Tools keeps only the token that ${label} gives for it, encrypted. ${ends} Then this page asks you to sign in again.`}
        </p>
      )}
      <div className={styles.actions}>
        <SubmitButton
          size="lg"
          {...(!isQuiet && { variant: "primary", className: "main-action" })}
          working={`Asking ${label}…`}
        >
          {isCode ? "Go on" : `Sign in to ${label}`}
        </SubmitButton>
        {isCode && (
          <Button href={pathOf(service)} size="lg" variant="ghost">
            Start again
          </Button>
        )}
      </div>
    </form>
  );
}

/** Says inside a step why it isn't done yet. */
export const NotYet = ({ draft }: { draft: Draft | undefined }) =>
  draft?.tone === "danger" && (
    <InlineAlert tone="danger" title="Not connected yet">
      {draft.text}
    </InlineAlert>
  );

/** The same once it's connected: to sign in again, or for the first time to more than a public page. */
export function SignInCard({
  title,
  children,
  ...props
}: Props & { title: string /** Why. */; children?: ReactNode }) {
  const { connection, draft } = props;
  return (
    <TitledCard
      title={connection.code && draft?.goesOn ? "Enter the code" : title}
    >
      <div className={styles.step}>
        {children && <p>{children}</p>}
        <SignIn {...props} />
      </div>
    </TitledCard>
  );
}
