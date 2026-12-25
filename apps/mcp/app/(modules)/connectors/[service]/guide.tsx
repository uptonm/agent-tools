import {
  Button,
  ExternalLinkButton,
  InlineAlert,
} from "@agent-tools/design-kit";
import {
  addressFields,
  type Connector,
  deviceAddress,
  type KeyPage,
  type PasswordSignIn,
} from "@agent-tools/internal";
import type { SharedKey } from "../../../../connect/shared-key";
import { TextField } from "../../../../design/field";
import { Fold } from "../../../../design/fold";
import { OneOf } from "../../../../design/one-of";
import { type Step, Steps } from "../../../../design/steps";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { canFind } from "../../../../home-box/find";
import { search } from "../actions";
import { DRAFT, type Draft, pathOf } from "../draft";
import { allow, bring, choose, shareKey } from "../guide-actions";
import { FieldInput, titleOf } from "./field-input";
import styles from "./guide.module.css";
import { LookAgain } from "./look-again";
import { HaveIt, OpenPage } from "./open-page";
import { PasteKey } from "./paste-key";
import { NotYet, SignIn } from "./sign-in";

interface Props {
  connector: Connector;
  draft: Draft | undefined;
  /** The same as it came, for the next form. */
  sealed: string;
  /** Saved values that may be shown, by field. */
  settings: Record<string, string>;
  /** Another service whose key may work here too, and where that one is. */
  shared: Pick<SharedKey, "label" | "address"> | undefined;
}

type KeyProps = Props & { keyPage: KeyPage };

/**
 * Whether it's connected one step at a time. The others have a page of their
 * own for it, or need nothing. One on the web can have an address too, but the
 * machine at home doesn't look there, so that's typed in on a form.
 */
export const isGuided = (connector: Connector) =>
  connector.keyPage !== undefined ||
  connector.connection?.kind === "password" ||
  (connector.connection?.kind === "oauth" && canFind(connector));

/** What comes after its address: the key and back with that, or whatever the service has instead. */
function stepsAfter(props: Props): Step[] {
  const { connector, draft, sealed } = props;
  const { label, connection, keyPage } = connector;
  if (keyPage) {
    const withPage = { ...props, keyPage };
    return [
      {
        title: "Get the key",
        todo: <GetKey {...withPage} />,
        done: <GotKey {...withPage} />,
      },
      { title: "Bring it back", todo: <Bring {...withPage} /> },
    ];
  }
  if (connection?.kind === "password") {
    return [
      {
        title: draft?.goesOn ? "Enter the code" : "Sign in",
        todo: (
          <div className={styles.step}>
            <NotYet draft={draft} />
            <SignIn {...{ connector, connection, draft, sealed }} />
            {connection.without && !draft?.goesOn && (
              <Without {...props} without={connection.without} />
            )}
          </div>
        ),
      },
    ];
  }
  return [{ title: `Allow it in ${label}`, todo: <Allow {...props} /> }];
}

/** Connects a service one step at a time. The first is where it is, which nobody asks about one on the web. */
export function Guide(props: Props) {
  const { connector, draft, sealed } = props;
  const [address] = addressFields(connector.fields);
  const isPlaced = !address || draft?.chosen !== undefined;
  const hasFailed = draft?.tone === "danger";
  const isAway = connector.keyPage !== undefined && !hasFailed;
  const keySteps = stepsAfter(props).map((step) =>
    isPlaced ? step : { title: step.title },
  );
  const steps: Step[] = address
    ? [
        {
          title: "Where it is",
          todo: <Find {...props} />,
          done: <Chosen {...props} />,
        },
        ...keySteps,
      ]
    : keySteps;
  const last = steps.length - 1;
  return (
    <TitledCard title={`Connect ${connector.label}`}>
      <Steps
        // Each answer from the server starts over at its own step.
        key={sealed}
        steps={steps}
        start={!isPlaced ? 0 : isAway ? last - 1 : last}
        hasFailed={hasFailed}
        hasMoved={draft !== undefined}
      />
    </TitledCard>
  );
}

/** Step 1: found on the network, or typed in. */
function Find({ connector, draft, sealed, settings, shared }: Props) {
  const { service, label, fields } = connector;
  const [name = ""] = addressFields(fields);
  const field = fields[name];
  const { found = [], entered, text, tone } = draft ?? {};
  const isOnly = found.length === 1;
  return (
    <OneOf>
      <div className={styles.step}>
        {found.length > 0 ? (
          found.map(({ address, isTrusted }) => (
            <form key={address} action={choose} className={styles.found}>
              <input type="hidden" name="service" value={service} />
              <input type="hidden" name={DRAFT} value={sealed} />
              <input type="hidden" name="address" value={address} />
              <p>
                {`${label} answers at `}
                <strong className={styles.address}>{address}</strong>
              </p>
              {!isTrusted && (
                <p className={styles.quiet}>
                  It made its own certificate, which is normal at home. If you
                  go on, Home Connection accepts it at this address.
                </p>
              )}
              <SubmitButton
                size="lg"
                variant={isOnly ? "primary" : "secondary"}
                className="main-action"
                working="One moment…"
              >
                {isOnly ? "Yes, that’s mine" : `Use ${new URL(address).host}`}
              </SubmitButton>
            </form>
          ))
        ) : (
          <>
            {shared && (
              <form action={shareKey} className={styles.found}>
                <input type="hidden" name="service" value={service} />
                <p>
                  {`${shared.label} is connected at `}
                  <strong className={styles.address}>{shared.address}</strong>
                  {`. If ${label} runs there too, the same key opens both.`}
                </p>
                <SubmitButton
                  size="lg"
                  variant="primary"
                  className="main-action"
                  working="Trying it…"
                >
                  {`Use ${shared.label}’s key`}
                </SubmitButton>
              </form>
            )}
            <form action={search} className={styles.found}>
              <input type="hidden" name="service" value={service} />
              <SubmitButton
                size="lg"
                {...(!shared && {
                  variant: "primary",
                  className: "main-action",
                })}
                icon="search"
                working="Looking on your network…"
              >
                {`Find ${label} for me`}
              </SubmitButton>
            </form>
          </>
        )}
        {tone === "info" && found.length === 0 && (
          <InlineAlert>{text}</InlineAlert>
        )}
        <form action={choose} className={styles.typed}>
          <input type="hidden" name="service" value={service} />
          <TextField
            name="address"
            label={
              found.length > 0
                ? "Or type another address"
                : "Or type its address"
            }
            help={field?.help}
            error={tone === "danger" ? text : undefined}
            defaultValue={entered?.address ?? settings[name]}
            mono
            required
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <SubmitButton size="lg" working="Checking…">
            Check
          </SubmitButton>
        </form>
      </div>
    </OneOf>
  );
}

function Chosen({ connector: { service }, draft }: Props) {
  return (
    <>
      <span className={styles.address}>{draft?.chosen?.address}</span>
      <Button href={pathOf(service)} size="sm" variant="ghost">
        Change
      </Button>
    </>
  );
}

/** The page with the key. Only ever a fixed path on the address that was checked, or a fixed address. */
function pageOf({ connector: { label }, keyPage: { open }, draft }: KeyProps) {
  if (!open.startsWith("/")) return open;
  return deviceAddress({ label, address: draft?.chosen?.address ?? "" }, open);
}

/** What to do on that page. */
function Lines({ steps }: { steps: readonly string[] }) {
  return (
    // The kit's stepper would take real list items for steps of its own.
    // biome-ignore lint/a11y/useSemanticElements: see above.
    <div role="list" className={styles.lines}>
      {steps.map((line) => (
        // biome-ignore lint/a11y/useSemanticElements: see above.
        <p key={line} role="listitem">
          {line}
        </p>
      ))}
    </div>
  );
}

/** Stays there while the user is away, and may come back to look what to press. */
function GotKey(props: KeyProps) {
  const { connector, keyPage } = props;
  return (
    <>
      <Lines steps={keyPage.steps} />
      {keyPage.elsewhere && <p>{keyPage.elsewhere}</p>}
      <ExternalLinkButton
        href={pageOf(props)}
        size="sm"
        className={styles.again}
      >
        {`Open ${connector.label} again`}
      </ExternalLinkButton>
    </>
  );
}

/** Step 2: away to the service, in a tab of its own. */
function GetKey(props: KeyProps) {
  const {
    connector: { label, runsOn },
    keyPage: { steps, elsewhere },
  } = props;
  const isLocal = runsOn === "home-box";
  return (
    <div className={styles.step}>
      <Lines steps={steps} />
      <Warning {...props} />
      <div className={styles.actions}>
        <OpenPage href={pageOf(props)}>{`Open ${label}`}</OpenPage>
        <HaveIt />
      </div>
      <div className={styles.quiet}>
        {elsewhere && <p>{elsewhere}</p>}
        {isLocal && <OnlyAtHome />}
      </div>
    </div>
  );
}

const OnlyAtHome = () => (
  <p>It only opens while this device is on your home network.</p>
);

/** Before the browser's own warning, which looks as if something were broken. */
const Warning = ({ connector: { label }, draft }: Props) =>
  draft?.chosen?.isTrusted === false && (
    <InlineAlert title="Your browser will warn you first">
      {`It doesn’t know ${label}’s own certificate. Press Advanced or Show Details, then go on to the page.`}
    </InlineAlert>
  );

/** For a service with a page of its own for it. That one brings the browser back here. */
function Allow(props: Props) {
  const { connector, draft, sealed } = props;
  const { service, label } = connector;
  return (
    <form action={allow} className={styles.step}>
      <LookAgain />
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name={DRAFT} value={sealed} />
      <NotYet draft={draft} />
      <Lines
        steps={[
          `Sign in on ${label}’s own page. Your password never comes here.`,
          "It brings you back here by itself.",
        ]}
      />
      <Warning {...props} />
      <SubmitButton
        size="lg"
        variant="primary"
        iconEnd="external"
        className="main-action"
        working="One moment…"
      >
        {`Open ${label}`}
      </SubmitButton>
      <div className={styles.quiet}>
        <OnlyAtHome />
      </div>
    </form>
  );
}

/** For who has no account there: what works without one. */
function Without({
  connector: { service, fields },
  draft,
  sealed,
  without: { fields: names, what },
}: Props & { without: NonNullable<PasswordSignIn["without"]> }) {
  return (
    <Fold
      title={`No account? Use only ${what}`}
      // After a try with it that didn't work.
      isOpen={names.some((name) => draft?.entered[name])}
    >
      <form action={bring} className={styles.step}>
        <input type="hidden" name="service" value={service} />
        <input type="hidden" name={DRAFT} value={sealed} />
        {names.map(
          (name) =>
            fields[name] && (
              <FieldInput
                key={name}
                name={name}
                field={{ ...fields[name], required: true }}
                value={draft?.entered[name]}
              />
            ),
        )}
        <SubmitButton size="lg" working="Asking…">
          Use only that
        </SubmitButton>
      </form>
    </Fold>
  );
}

/** Step 3: the key comes back, and is tried at once. */
function Bring({ connector, keyPage, draft, sealed }: KeyProps) {
  const { service, label, fields } = connector;
  const { bringsBack } = keyPage;
  const [only = ""] = bringsBack;
  const field = fields[only];
  const isKey = bringsBack.length === 1 && field?.kind === "secret";
  return (
    <form action={bring} className={styles.step}>
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name={DRAFT} value={sealed} />
      <NotYet draft={draft} />
      {isKey ? (
        <PasteKey name={only} label={titleOf(field)} service={label} />
      ) : (
        <>
          {bringsBack.map(
            (name) =>
              fields[name] && (
                <FieldInput
                  key={name}
                  name={name}
                  field={fields[name]}
                  value={draft?.entered[name]}
                />
              ),
          )}
          <SubmitButton
            size="lg"
            variant="primary"
            className="main-action"
            working="Connecting…"
          >
            {`Connect ${label}`}
          </SubmitButton>
        </>
      )}
    </form>
  );
}
