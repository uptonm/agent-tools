import { nameOf } from "@agent-tools/cloudflare/home-box";
import {
  Accordion,
  AppIconTile,
  Button,
  Icon,
  InlineAlert,
  InlineCode,
  ListRow,
} from "@agent-tools/design-kit";
import { HOME_BOX_PORT } from "@agent-tools/internal";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { readSetup } from "../../../../db/home-box-setups";
import { MainAction, Page, PageTitle, Stack } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { makePlan } from "../../../../home-box/setup/plan";
import { isSetupOffered } from "../../../../home-box/setup/run";
import { start } from "./actions";
import styles from "./page.module.css";

export const metadata = { title: "Set up Home Connection" };

const header = (
  <PageHeader
    title="Set up"
    parents={[{ label: "Home Connection", href: "/home-box", icon: "home" }]}
  />
);

/** Everything the setup is about to do on Cloudflare, before the owner signs in there. */
export default async function PlanPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  if (!isSetupOffered()) redirect("/home-box");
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
        <Page>
          <PageTitle title="Set up Home Connection" />
          <InlineAlert
            tone="danger"
            title="That doesn't work."
            actions={<Button href="/home-box">Go back</Button>}
          >
            The address has to be a name in a domain of yours, such as
            home-box.example.com, and the machine one that isn't revoked.
          </InlineAlert>
        </Page>
      </>
    );
  }
  const { plan, machine, sealed } = planned;
  const { machineId, hostname } = plan;
  return (
    <>
      {header}
      <Page>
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
              title={machine.name}
              subtitle={`${machine.system}, signed in`}
              actions={
                <Button
                  href={`/home-box?${new URLSearchParams({ machineId, hostname })}`}
                >
                  Change
                </Button>
              }
            />
          </TitledCard>
          <TitledCard title="What it makes on Cloudflare" flush>
            <div className={styles.parts}>
              <ListRow
                lead={<Icon name="lock" />}
                title="A lock"
                subtitle="Only Agent Tools gets through"
              />
              <ListRow
                lead={<Icon name="layers" />}
                title="A tunnel"
                subtitle={`From Cloudflare to ${machine.name}. No open ports at home`}
              />
              <ListRow
                lead={<Icon name="globe" />}
                title="An address"
                subtitle={hostname}
              />
            </div>
          </TitledCard>
          <Accordion
            items={[
              {
                title: "Details",
                children: (
                  <ul className={styles.details}>
                    <li>
                      The lock is an Access application that only lets one
                      service token in. Only Agent Tools gets that token, and it
                      lasts a year.
                    </li>
                    <li>
                      The tunnel leads to{" "}
                      <InlineCode>agent-tools serve</InlineCode> on{" "}
                      {machine.name}, port {HOME_BOX_PORT}. {machine.name} can
                      only open it once we've seen the lock work.
                    </li>
                    <li>
                      The address is a DNS record that points at the tunnel.
                    </li>
                    <li>
                      They're all named{" "}
                      <InlineCode>{nameOf(plan.tag)}</InlineCode>, and they're
                      free.
                    </li>
                    <li>
                      Your sign-in for this isn't the one behind Connect
                      Cloudflare, and it's ended right after.
                    </li>
                  </ul>
                ),
              },
            ]}
          />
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
      </Page>
    </>
  );
}
