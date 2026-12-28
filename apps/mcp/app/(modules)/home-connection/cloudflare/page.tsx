import {
  nameOf,
  USUAL_NAME,
  ZERO_TRUST,
} from "@agent-tools/cloudflare/home-box";
import {
  AppIconTile,
  Button,
  Icon,
  InlineAlert,
  InlineCode,
  ListRow,
  TextLink,
} from "@agent-tools/design-kit";
import { HOME_BOX_PORT } from "@agent-tools/internal";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { readSetup } from "../../../../db/home-box-setups";
import { Fold } from "../../../../design/fold";
import { MainAction, PageTitle, Stack } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { makePlan } from "../../../../home-box/setup/plan";
import { isSetupOffered } from "../../../../home-box/setup/run";
import { systemName } from "../../../../server/system-name";
import { Name } from "../../../untrusted";
import { livePage } from "../../live-page";
import rows from "../rows.module.css";
import { SetupPage } from "../setup-page";
import { start } from "./actions";
import styles from "./page.module.css";

export const metadata = { title: "Set up Home Connection" };

const header = (
  <PageHeader
    title="Set up"
    parents={[
      { label: "Home Connection", href: "/home-connection", icon: "home" },
    ]}
  />
);

/** Everything the setup is about to do on Cloudflare, before the owner signs in there. */
async function PlanPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  if (!isSetupOffered()) redirect("/home-connection");
  const last = await readSetup(userId);
  const made = last?.made ?? null;
  const planned = await makePlan(
    userId,
    await props.searchParams,
    made?.tag ?? null,
  );
  if (!planned) {
    return (
      <>
        {header}
        <SetupPage>
          <PageTitle title="Set up Home Connection" />
          <InlineAlert
            tone="danger"
            title="That doesn't work."
            actions={<Button href="/home-connection">Go back</Button>}
          >
            The address has to be a name in a domain of yours, such as{" "}
            {USUAL_NAME}.example.com, and the machine one that isn't revoked.
          </InlineAlert>
        </SetupPage>
      </>
    );
  }
  const { plan, machine, sealed } = planned;
  const { machineId, hostname } = plan;
  const change = new URLSearchParams({
    machine: machineId,
    hostname: hostname ?? "",
  });
  return (
    <>
      {header}
      <SetupPage>
        <PageTitle
          title="Set up Home Connection"
          lead="A private tunnel from Agent Tools to one machine at home."
        />
        <Stack>
          {made && (
            <InlineAlert tone="warning" title="First, this is deleted:">
              <p>
                the DNS record, tunnel, application and service token that the
                last setup made for {made.hostname}. They're all named{" "}
                <InlineCode>{nameOf(made.tag)}</InlineCode>.
              </p>
            </InlineAlert>
          )}
          <TitledCard title="Runs on" flush>
            <ListRow
              lead={<AppIconTile name="Machine" icon="server" size={32} />}
              title={<Name text={machine.name} isWhole />}
              subtitle={`${systemName(machine.system)}, signed in`}
              actions={
                <Button href={`/home-connection?${change}`}>Change</Button>
              }
            />
          </TitledCard>
          <TitledCard title="What it makes on Cloudflare" flush>
            <div className={rows.whole}>
              <ListRow
                lead={<Icon name="lock" />}
                title="A lock"
                subtitle="Only Agent Tools gets through"
              />
              <ListRow
                lead={<Icon name="layers" />}
                title="A tunnel"
                subtitle={
                  <>
                    From Cloudflare to <Name text={machine.name} isWhole />. No
                    open ports at home
                  </>
                }
              />
              <ListRow
                lead={<Icon name="globe" />}
                title="An address"
                subtitle={hostname ?? `${USUAL_NAME}.[your domain]`}
              />
            </div>
          </TitledCard>
          <Fold title="Details">
            <ul className={styles.details}>
              <li>
                The lock is an Access application that only lets one service
                token in. Only Agent Tools gets that token, and it lasts a year.
              </li>
              <li>
                The tunnel leads to <InlineCode>agent-tools serve</InlineCode>{" "}
                on <Name text={machine.name} isWhole />, port {HOME_BOX_PORT}.{" "}
                <Name text={machine.name} isWhole /> can only open it once we've
                seen the lock work.
              </li>
              <li>The address is a DNS record that points at the tunnel.</li>
              <li>
                They're all named <InlineCode>{nameOf(plan.tag)}</InlineCode>,
                and they're free.
              </li>
              <li>
                Your sign-in for this isn't the one behind Connect Cloudflare,
                and it's ended right after.
              </li>
            </ul>
          </Fold>
          {hostname === null && (
            <p className={styles.note}>
              The address is <InlineCode>{USUAL_NAME}</InlineCode> in the domain
              that Agent Tools itself runs on, or else in your only domain on
              Cloudflare. If neither is clear, or that address is taken, nothing
              is made, and you choose one.
            </p>
          )}
          <InlineAlert
            tone="info"
            title="Cloudflare's Zero Trust has to be set up first."
          >
            The lock is part of it. If you've never used it in this account,{" "}
            <TextLink href={ZERO_TRUST} external>
              open Zero Trust
            </TextLink>{" "}
            and choose a team name and a plan. The free plan costs nothing, but
            Cloudflare asks for a way to pay all the same. You only do this
            once.
          </InlineAlert>
          <p className={styles.note}>
            You sign in to Cloudflare once for this. Nothing else there changes,
            and if a step fails, it's undone.
          </p>
          <MainAction>
            <form action={start}>
              <input type="hidden" name="plan" value={sealed} />
              <SubmitButton
                size="lg"
                variant="primary"
                iconEnd="external"
                working="Opening Cloudflare…"
              >
                Sign in to Cloudflare
              </SubmitButton>
            </form>
          </MainAction>
        </Stack>
      </SetupPage>
    </>
  );
}

export default livePage("home-connection", PlanPage, "Home Connection");
