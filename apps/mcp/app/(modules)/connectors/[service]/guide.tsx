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
} from "@agent-tools/internal";
import { TextField } from "../../../../design/field";
import { OneOf } from "../../../../design/one-of";
import { type Step, Steps } from "../../../../design/steps";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { search } from "../actions";
import { DRAFT, type Draft, pathOf } from "../draft";
import { bring, choose } from "../guide-actions";
import { FieldInput, titleOf } from "./field-input";
import styles from "./guide.module.css";
import { HaveIt, OpenPage } from "./open-page";
import { PasteKey } from "./paste-key";

interface Props {
  connector: Connector;
  keyPage: KeyPage;
  draft: Draft | undefined;
  /** The same as it came, for the next form. */
  sealed: string;
}

/** Connects a service in three steps: where it is, its key, and back with that. On the web, the first isn't needed. */
export function Guide(props: Props) {
  const { connector, draft, sealed } = props;
  const [address] = addressFields(connector.fields);
  const isPlaced = !address || draft?.chosen !== undefined;
  const hasFailed = draft?.tone === "danger";
  const keySteps: Step[] = [
    {
      title: "Get the key",
      ...(isPlaced && {
        todo: <GetKey {...props} />,
        done: <GotKey {...props} />,
      }),
    },
    { title: "Bring it back", ...(isPlaced && { todo: <Bring {...props} /> }) },
  ];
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
        start={!isPlaced ? 0 : hasFailed ? last : last - 1}
        hasFailed={hasFailed}
        hasMoved={draft !== undefined}
      />
    </TitledCard>
  );
}

/** Step 1: found on the network, or typed in. */
function Find({ connector, draft, sealed }: Props) {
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
          <form action={search}>
            <input type="hidden" name="service" value={service} />
            <SubmitButton
              size="lg"
              variant="primary"
              icon="search"
              className="main-action"
              working="Looking on your network…"
            >
              {`Find ${label} for me`}
            </SubmitButton>
          </form>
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
            defaultValue={entered?.address}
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
function pageOf({ connector: { label }, keyPage: { open }, draft }: Props) {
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
function GotKey(props: Props) {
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
function GetKey(props: Props) {
  const {
    connector: { label, runsOn },
    keyPage: { steps, elsewhere },
    draft,
  } = props;
  const isLocal = runsOn === "home-box";
  return (
    <div className={styles.step}>
      <Lines steps={steps} />
      {draft?.chosen?.isTrusted === false && (
        <InlineAlert title="Your browser will warn you first">
          {`It doesn’t know ${label}’s own certificate. Press Advanced or Show Details, then go on to the page.`}
        </InlineAlert>
      )}
      <div className={styles.actions}>
        <OpenPage href={pageOf(props)}>{`Open ${label}`}</OpenPage>
        <HaveIt />
      </div>
      <div className={styles.quiet}>
        {elsewhere && <p>{elsewhere}</p>}
        {isLocal && (
          <p>It only opens while this device is on your home network.</p>
        )}
      </div>
    </div>
  );
}

/** Step 3: the key comes back, and is tried at once. */
function Bring({ connector, keyPage, draft, sealed }: Props) {
  const { service, label, fields } = connector;
  const { bringsBack } = keyPage;
  const [only = ""] = bringsBack;
  const field = fields[only];
  const isKey = bringsBack.length === 1 && field?.kind === "secret";
  return (
    <form action={bring} className={styles.step}>
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name={DRAFT} value={sealed} />
      {draft?.tone === "danger" && (
        <InlineAlert tone="danger" title="Not connected yet">
          {draft.text}
        </InlineAlert>
      )}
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
