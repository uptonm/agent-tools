import { Button, InlineAlert, StatusIndicator } from "@agent-tools/design-kit";
import { addressFields, type Connector } from "@agent-tools/internal";
import { Suspense } from "react";
import { MainAction } from "../../../../design/page";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { readHomeBox } from "../../../../home-box/state";
import { connect, save } from "../actions";
import type { Draft } from "../draft";
import { HomeProblem } from "../home";
import styles from "./connect.module.css";
import { FieldsForm } from "./fields-form";
import { Guide, isGuided } from "./guide";
import { LookAgain } from "./look-again";

/** Goes to the service's own page. Nothing has to be entered first. */
export function ConnectButton({ connector }: { connector: Connector }) {
  const { service, label } = connector;
  return (
    <MainAction>
      <form action={connect}>
        <LookAgain />
        <input type="hidden" name="service" value={service} />
        <SubmitButton
          size="lg"
          variant="primary"
          iconEnd="external"
          working="Connecting…"
        >
          {`Connect ${label}`}
        </SubmitButton>
      </form>
    </MainAction>
  );
}

/** For a local connector without a Home Connection. */
export function SetUpHome() {
  return (
    <MainAction>
      <Button href="/home-connection" size="lg" variant="primary" icon="home">
        Set up Home Connection
      </Button>
    </MainAction>
  );
}

export const NeedsHome = ({ label }: { label: string }) => (
  <InlineAlert>
    {`${label} is on your home network, so it needs your Home Connection first. You set that up once.`}
  </InlineAlert>
);

interface Props {
  connector: Connector;
  /** Saved values that may be shown, by field. */
  settings: Record<string, string>;
  draft: Draft | undefined;
}

interface NewProps extends Props {
  userId: string;
  /** The draft as it came. */
  sealed: string;
}

/** What has to be entered before it's connected. */
export function Connect(props: NewProps) {
  const { connector, userId, draft, sealed, settings } = props;
  const { runsOn } = connector;
  if (isGuided(connector)) {
    return (
      <div className={styles.guide}>
        {/* The steps don't wait for it, so they are there without a script too. */}
        <div>
          <Suspense>
            {runsOn === "home-box" && <HomeProblem userId={userId} />}
          </Suspense>
        </div>
        <Guide
          connector={connector}
          draft={draft}
          sealed={sealed}
          settings={settings}
        />
      </div>
    );
  }
  if (runsOn === "hosted") return <ConnectForms {...props} />;
  return (
    <Suspense
      fallback={
        <TitledCard title="Connect">
          <StatusIndicator busy>Checking your Home Connection…</StatusIndicator>
        </TitledCard>
      }
    >
      <AtHome {...props} />
    </Suspense>
  );
}

/** Nothing can be connected before the Home Connection is there. */
async function AtHome(props: NewProps) {
  const { userId } = props;
  const home = await readHomeBox(userId);
  if (!home?.isOnline) return <HomeProblem userId={userId} />;
  return <ConnectForms {...props} />;
}

/** A form, or one for each address that a search found. */
export function ConnectForms({ connector, settings, draft }: Props) {
  const { label, fields, connection } = connector;
  // The page asks to sign in there by itself, once the address is saved.
  const isPlace = connection?.kind === "password";
  const [address = ""] = addressFields(fields);
  const { found = [], entered = {}, trusted = "", mayForget } = draft ?? {};
  const forms =
    found.length > 0
      ? found.map(({ address: at, isTrusted }) => ({
          // Accepting a certificate is for one address, so it doesn't come along.
          values: { ...settings, acceptSelfSigned: "", [address]: at },
          found: { isTrusted },
        }))
      : [
          {
            values: { ...settings, ...entered },
            found:
              trusted && trusted === entered[address]
                ? { isTrusted: true }
                : undefined,
          },
        ];
  const button = (
    <SubmitButton
      size="lg"
      variant="primary"
      {...(connection && !isPlace && { iconEnd: "external" })}
      working={isPlace ? "Saving…" : "Connecting…"}
    >
      {isPlace ? "Use this address" : `Connect ${label}`}
    </SubmitButton>
  );
  return forms.map((form) => (
    <TitledCard
      key={form.values[address]}
      title={isPlace ? "Another address" : "Connect"}
    >
      <FieldsForm
        connector={connector}
        action={isPlace ? save : connect}
        mayForget={mayForget}
        {...form}
      >
        {forms.length === 1 ? (
          <MainAction>{button}</MainAction>
        ) : (
          <div className={styles.end}>{button}</div>
        )}
      </FieldsForm>
    </TitledCard>
  ));
}
