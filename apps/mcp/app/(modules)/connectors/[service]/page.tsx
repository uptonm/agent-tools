import {
  Icon,
  InlineAlert,
  IntegrationDetailHeader,
  StatusIndicator,
} from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { findConnector } from "../../../../calls/check-connector";
import { pickUpConnection } from "../../../../connect/installed";
import { isSecret } from "../../../../connect/new-settings";
import { readPending } from "../../../../connect/pending";
import { hasServerApp } from "../../../../connect/saved";
import { findSharedKey, type SharedKey } from "../../../../connect/shared-key";
import { listEntries } from "../../../../connectors/entries";
import { readUsage } from "../../../../connectors/usage";
import { listConnections } from "../../../../db/connections";
import { homeBoxAddress } from "../../../../db/home-box";
import { listSavedFields, neonKeyStore } from "../../../../db/key-store";
import { SidePanel } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { traceOf } from "../../../../server/trace";
import { logoOf, ServiceTile } from "../../../../services/service-tile";
import { livePage } from "../../live-page";
import { disconnect, save } from "../actions";
import { type Draft, readDraft } from "../draft";
import { readNotice } from "../notice";
import { NoticeAlert } from "../notice-alert";
import { Abilities, HowItConnects } from "./about";
import { Account } from "./account";
import {
  Connect,
  ConnectButton,
  ConnectForms,
  NeedsHome,
  SetUpHome,
} from "./connect";
import { FieldsForm } from "./fields-form";
import { isGuided } from "./guide";
import { ConnectorImpact, ConnectorRepair } from "./impact";
import impactStyles from "./impact.module.css";
import { JustConnected } from "./just-connected";
import styles from "./page.module.css";
import { PendingSignIn } from "./pending-sign-in";
import { PersonalToken } from "./personal-token";
import { Picks } from "./picks";
import { SignInCard } from "./sign-in";
import { Again, Problem, State } from "./state";
import { WhoMayUseIt } from "./who-may-use-it";

interface Props {
  params: Promise<{ service: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The settings to show. Secrets stay on the server, and so does what no field is about, such as an old key. */
async function readSettings(userId: string, { service, fields }: Connector) {
  // Unreadable values must not hide the form that replaces them.
  const values = await neonKeyStore.read(userId, service).catch((error) => {
    console.error(
      `The settings of ${service} can't be read: ${traceOf(error)}`,
    );
    return {};
  });
  return Object.fromEntries(
    Object.entries(values).filter(
      ([name]) => name in fields && !isSecret(fields[name]),
    ),
  );
}

export async function generateMetadata({ params }: Props) {
  return { title: findConnector((await params).service)?.label };
}

/** One connector. The only place where it's connected, changed or disconnected. */
async function ConnectorPage({ params, searchParams }: Props) {
  const userId = await requireOwner();
  const [{ service }, search] = await Promise.all([params, searchParams]);
  const offered = findConnector(service);
  if (offered) await pickUpConnection(userId, offered);
  const entries = await listEntries(userId);
  const entry = entries.find((each) => each.connector.service === service);
  if (!entry) notFound();

  const { connector } = entry;
  const notice = readNotice(userId, search.notice);
  const draft = readDraft(userId, service, search.draft);
  const shared = await findSharedKey(userId, connector);
  const pending =
    !notice && connector.connection?.kind === "oauth"
      ? await readPending(userId, service)
      : undefined;
  const props = {
    connector,
    shared,
    userId,
    draft,
    settings: await readSettings(userId, connector),
    sealed: String(search.draft ?? ""),
    news: (
      <>
        {notice?.facts ? (
          <JustConnected
            connector={connector}
            userId={userId}
            notice={notice}
          />
        ) : (
          notice && <NoticeAlert notice={notice} />
        )}
        {/* The steps say it themselves, where it belongs. */}
        {draft?.text && (entry.isConnected || !isGuided(connector)) && (
          <InlineAlert tone={draft.tone}>{draft.text}</InlineAlert>
        )}
        {pending && (
          <PendingSignIn
            key={pending.until}
            label={connector.label}
            remainingMs={pending.until - Date.now()}
          />
        )}
      </>
    ),
  };
  return entry.isConnected ? (
    <Connected
      {...props}
      open={typeof search.open === "string" ? search.open : undefined}
    />
  ) : (
    <New {...props} />
  );
}

interface Shared {
  connector: Connector;
  userId: string;
  draft: Draft | undefined;
  /** The same as it came. */
  sealed: string;
  /** Saved values that may be shown, by field. */
  settings: Record<string, string>;
  /** The key of another service that may work here too. */
  shared: SharedKey | undefined;
  /** What just happened. */
  news: ReactNode;
}

const LIST = { label: "Connectors", href: "/connectors", icon: "grid" };

/** Before it's connected: what it's good for, and the one way to connect it. */
async function New({
  connector,
  userId,
  draft,
  sealed,
  settings,
  shared,
  news,
}: Shared) {
  const { service, label, cardText, fields, connection, keyPage, runsOn } =
    connector;
  const isGuide = isGuided(connector);
  const isLocal = runsOn === "home-box";
  const isLocked = isLocal && !(await homeBoxAddress(userId));
  const needsInput = Object.values(fields).some(({ required }) => required);
  const secret = Object.values(fields).find(isSecret);
  const legend = [
    isLocal && "Goes through your Home Connection.",
    secret &&
      !keyPage &&
      `The ${secret.label} is saved encrypted and never shown again.`,
  ].filter(Boolean);
  return (
    <>
      <PageHeader
        title={label}
        parents={[LIST, { label: "Add", href: "/connectors/add" }]}
      />
      <div
        className={`${impactStyles.page} ${styles.setup}`}
        data-flat-workspace
      >
        <div className={impactStyles.title}>
          <IntegrationDetailHeader
            name={label}
            description={cardText}
            src={logoOf(service)}
            actions={
              isLocked ? (
                <SetUpHome />
              ) : (
                !needsInput && <ConnectButton connector={connector} />
              )
            }
          />
        </div>
        {news}
        {isLocked && <NeedsHome label={label} />}
        {connection?.pageNote && (
          <InlineAlert title={`On ${label}'s page`}>
            {connection.pageNote}
          </InlineAlert>
        )}
        {!isLocked && needsInput && (
          <Connect
            connector={connector}
            userId={userId}
            settings={settings}
            draft={draft}
            sealed={sealed}
            shared={shared}
          />
        )}
        <Abilities connector={connector} />
        {/* The steps say it themselves. */}
        {connection && !isGuide && <HowItConnects connector={connector} />}
        {!isLocked && legend.length > 0 && (
          <p className={`ls-help ${styles.legend}`}>
            <Icon name={isLocal ? "home" : "lock"} size={14} />
            {legend.join(" ")}
          </p>
        )}
      </div>
    </>
  );
}

/** How it's doing, whose account it is, and everything that can be changed about it. */
async function Connected({
  open,
  connector,
  userId,
  draft,
  sealed,
  settings,
  shared,
  news,
}: Shared & { open?: string }) {
  const { service, label, fields, connection } = connector;
  const [allSaved, connections, usageOf] = await Promise.all([
    listSavedFields(userId),
    listConnections(userId),
    readUsage(userId),
  ]);
  const savedAt = new Map(
    allSaved
      .filter((each) => each.service === service)
      .map(({ field, updatedAt }) => [field, updatedAt]),
  );
  // Without a Connect page, it's from when everything was entered.
  const connectedAt = connection
    ? connections.get(service)
    : [...savedAt.values()].sort((one, other) => +other - +one)[0];
  const byPassword = connection?.kind === "password" ? connection : undefined;
  const canDisconnect =
    connection && !byPassword
      ? connectedAt !== undefined
      : Object.values(fields).some(({ required }) => required);
  // Works with a key from before there was a Connect button, and could use it now.
  const hasOldKey =
    connection !== undefined &&
    !byPassword &&
    !connectedAt &&
    hasServerApp(connector);
  const hasOldPassword = byPassword?.oldFields?.every((name) =>
    savedAt.has(name),
  );
  return (
    <>
      <PageHeader title={label} parents={[LIST]}>
        <span className={impactStyles.status}>
          <ServiceTile service={service} size={20} />
          <Suspense
            fallback={<StatusIndicator busy>Checking…</StatusIndicator>}
          >
            <State connector={connector} userId={userId} />
          </Suspense>
        </span>
      </PageHeader>
      <div className={impactStyles.page} data-flat-workspace>
        <h1 className="ls-sr">{label}</h1>
        {news}
        {hasOldKey ? (
          <InlineAlert
            title={`${label} has a Connect button now`}
            actions={<Again connector={connector} verb={`Connect ${label}`} />}
          >
            This uses the key you saved before, until you connect.
          </InlineAlert>
        ) : (
          <Suspense>
            <Problem
              connector={connector}
              userId={userId}
              signIn={
                byPassword &&
                connectedAt && (
                  <SignInCard
                    title="Sign in again"
                    connector={connector}
                    connection={byPassword}
                    draft={draft}
                    sealed={sealed}
                  />
                )
              }
            />
          </Suspense>
        )}
        <Suspense>
          <ConnectorRepair connector={connector} userId={userId} />
        </Suspense>
        <SidePanel title="Account">
          <div className={impactStyles.side}>
            <Account
              connector={connector}
              userId={userId}
              connectedAt={connectedAt}
              lastUsedAt={(await usageOf(connector)).lastUsedAt}
              sharedFrom={shared?.label}
              disconnect={
                canDisconnect && (
                  <form action={disconnect}>
                    <input type="hidden" name="service" value={service} />
                    <SubmitButton
                      variant="danger"
                      size="sm"
                      working="Disconnecting…"
                    >
                      {`Disconnect ${label}`}
                    </SubmitButton>
                  </form>
                )
              }
            />
          </div>
        </SidePanel>
        {service === "github" && connectedAt && (
          <PersonalToken userId={userId} />
        )}
        <WhoMayUseIt connector={connector} userId={userId} open={open} />
        <Suspense>
          <ConnectorImpact connector={connector} userId={userId} />
        </Suspense>
        {connection?.kind === "installed" && connectedAt && (
          <Picks
            connector={connector}
            connection={connection}
            userId={userId}
          />
        )}
        {byPassword && !connectedAt && (
          <SignInCard
            title={hasOldPassword ? "Sign in once more" : "Sign in"}
            isQuiet
            connector={connector}
            connection={byPassword}
            draft={draft}
            sealed={sealed}
          >
            {hasOldPassword
              ? `Agent Tools still has the password you saved for ${label}. After this, it only keeps a token, and forgets the password.`
              : `Agents only see ${byPassword.without?.what} now. Sign in to let them see everything.`}
          </SignInCard>
        )}
        {draft && draft.found.length > 0 && (
          <ConnectForms
            connector={connector}
            settings={settings}
            draft={draft}
          />
        )}
        {Object.keys(fields).length > 0 && (
          <TitledCard title="Settings">
            <FieldsForm
              connector={connector}
              action={save}
              values={
                draft?.mayForget ? { ...settings, ...draft.entered } : settings
              }
              savedAt={savedAt}
              mayForget={draft?.mayForget}
            >
              <div className={styles.end}>
                <SubmitButton working="Saving…">Save</SubmitButton>
              </div>
            </FieldsForm>
          </TitledCard>
        )}
      </div>
    </>
  );
}

export default livePage("connectors", ConnectorPage, "Connector status");
