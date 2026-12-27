import { Button, InlineAlert } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import type { ReactNode } from "react";
import { hasServerApp } from "../../../../connect/saved";
import { SubmitButton } from "../../../../design/submit-button";
import { connect } from "../actions";
import { notGrantedIn } from "../answer";
import { CheckState } from "../check-state";
import { pathOf } from "../draft";
import { HomeProblem } from "../home";
import { inspect, missingGrants } from "../inspection";
import { StateBadge } from "../signals";
import { LookAgain } from "./look-again";

interface Props {
  connector: Connector;
  userId: string;
}

/** How the connector is doing. */
export async function State({ connector, userId }: Props) {
  const inspection = await inspect(connector, userId);
  return missingGrants(inspection).length > 0 ? (
    <StateBadge tone="danger">Needs reauthorization</StateBadge>
  ) : (
    <CheckState connector={connector} result={inspection.result} />
  );
}

/** What's wrong, and the one thing to do about it. Nothing when it works. */
export async function Problem({
  connector,
  userId,
  signIn,
}: Props & {
  /** Its form, for a service without a page to sign in on. */
  signIn?: ReactNode;
}) {
  const inspection = await inspect(connector, userId);
  const { result, permissions } = inspection;
  const missing = missingGrants(inspection);
  const { service, label, runsOn } = connector;
  // Without its app on this server, only an old key works, and nothing can be connected.
  const connection = hasServerApp(connector) ? connector.connection : undefined;
  if (missing.length > 0) {
    const summary = result.ok && notGrantedIn(result.output);
    return (
      <div id="permissions">
        <InlineAlert
          tone="danger"
          title="Needs reauthorization"
          actions={
            permissions?.approvalPage ? (
              <Button
                href={permissions.approvalPage}
                variant="primary"
                iconEnd="external"
                className="main-action"
              >
                Reauthorize
              </Button>
            ) : (
              connection && <Again connector={connector} verb="Reauthorize" />
            )
          }
        >
          {summary ? (
            <p>{summary}</p>
          ) : (
            <>
              <p>Missing permissions</p>
              <ul>
                {missing.map(({ label, level }) => (
                  <li key={label}>
                    {label}
                    {level && ` · ${level}`}
                  </li>
                ))}
              </ul>
            </>
          )}
        </InlineAlert>
      </div>
    );
  }
  if (result.ok) return null;
  const { code, message } = result.error;
  const isSignIn = connection !== undefined && connection.kind !== "installed";
  const again = connection && connection.kind !== "password" && (
    <Again
      connector={connector}
      verb={isSignIn ? "Sign in again" : "Connect again"}
    />
  );
  switch (code) {
    case "home_box_offline":
      return <HomeProblem userId={userId} />;
    case "home_box_outdated":
      return (
        <InlineAlert
          tone="danger"
          title="The machine at home needs an update"
          actions={
            <Button
              href="/home-connection"
              variant="primary"
              className="main-action"
            >
              Fix Home Connection
            </Button>
          }
        >
          {message}
        </InlineAlert>
      );
    case "unauthorized":
      if (!connection) break;
      return (
        <>
          <InlineAlert
            tone="danger"
            title={
              isSignIn
                ? `${label} signed you out`
                : `${label} doesn't let Agent Tools in any more`
            }
            actions={again}
          >
            <p>{`Your agents can't use it until you ${isSignIn ? "sign in" : "connect"} again. Your settings stay.`}</p>
            {connection.pageNote && <p>{connection.pageNote}</p>}
          </InlineAlert>
          {signIn}
        </>
      );
  }
  return (
    <InlineAlert
      tone="danger"
      title={`${label} doesn't work`}
      actions={
        again ?? (
          <Button
            href={pathOf(service)}
            variant="primary"
            className="main-action"
          >
            Check again
          </Button>
        )
      }
    >
      <p>{message}</p>
      <p>
        {again
          ? `Open this page again in a few minutes. If that doesn't help, ${isSignIn ? "sign in" : "connect"} again.`
          : `Look whether ${runsOn === "home-box" ? `${label} is running` : `${label} works`} and the settings below are right. Then check again.`}
      </p>
    </InlineAlert>
  );
}

/** A press on it changes nothing until the service says yes. */
export function Again({
  connector,
  verb,
  isQuiet,
}: {
  connector: Connector;
  verb: string;
  /** Where nothing is wrong. */
  isQuiet?: boolean;
}) {
  return (
    <form action={connect}>
      <LookAgain />
      <input type="hidden" name="service" value={connector.service} />
      <SubmitButton
        {...(!isQuiet && { variant: "primary", className: "main-action" })}
        iconEnd="external"
        working="Connecting…"
      >
        {verb}
      </SubmitButton>
    </form>
  );
}
