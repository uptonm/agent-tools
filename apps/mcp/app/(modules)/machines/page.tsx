import {
  AppIconTile,
  Badge,
  Card,
  InlineCode,
  ListRow,
  SectionHeader,
  TextLink,
} from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { INSTALL_CODE_MINUTES } from "../../../db/install-codes";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { TitledCard } from "../../../design/titled-card";
import { availability } from "../../../machines/worker-machines";
import { systemName } from "../../../server/system-name";
import { ago } from "../../../server/time";
import { Name } from "../../untrusted";
import { InstallCommand } from "./install-command";
import { badgeOf, KIND } from "./kind-words";
import { listOnMachines, type OnMachine, pageOf } from "./on-machines";
import styles from "./page.module.css";

export const metadata = { title: "Machines" };

export default async function Machines() {
  const { machines, revoked } = await listOnMachines(await requireOwner());
  return (
    <>
      <PageHeader title="Machines" />
      <Page>
        <div className={styles.sections}>
          <p>
            Manage machine sign-ins and isolation here. Use Tasks to manage
            queue runs. To pause an agent’s tool access, go to{" "}
            <TextLink inline href="/agents">
              Agents
            </TextLink>
            .
          </p>
          {machines.length > 0 && (
            <section>
              <SectionHeader
                title="Worker and signed-in machines"
                count={machines.length}
                description="Open a machine to manage new work and see who's signed in."
              />
              <Card flush>
                {machines.map((machine) => (
                  <SignedIn
                    key={
                      machine.environment
                        ? `t3:${machine.environment}`
                        : `name:${machine.name}`
                    }
                    machine={machine}
                  />
                ))}
              </Card>
            </section>
          )}
          {machines.length > 0 && (
            <TitledCard title="What the words mean">
              <dl className={styles.words}>
                {Object.values(KIND).map(({ label, tone, means }) => (
                  <div key={label}>
                    <dt>
                      <Badge tone={tone}>{label}</Badge>
                    </dt>
                    <dd>{means}</dd>
                  </div>
                ))}
              </dl>
            </TitledCard>
          )}
          <TitledCard title="Add a machine">
            <div className={styles.add}>
              <p>
                The command installs the CLI in{" "}
                <InlineCode>~/.local/bin</InlineCode>, on Linux or a Mac with
                Apple silicon. Then it prints a link: open it, check the code
                and press Connect. If the CLI is there already, run{" "}
                <InlineCode>agent-tools login</InlineCode>.
              </p>
              <InstallCommand minutes={INSTALL_CODE_MINUTES} />
            </div>
          </TitledCard>
          {revoked.length > 0 && (
            <section>
              <SectionHeader title="Revoked" count={revoked.length} />
              <Card flush>
                {revoked.map(({ id, name, system, revokedAt }) => (
                  <ListRow
                    key={id}
                    lead={<AppIconTile name={name} icon="laptop" size={28} />}
                    title={<Name text={name} />}
                    subtitle={systemName(system)}
                    trail={
                      <span className="ls-time">
                        {revokedAt && ago(revokedAt)}
                      </span>
                    }
                  />
                ))}
              </Card>
            </section>
          )}
        </div>
      </Page>
    </>
  );
}

const many = (count: number, one: string) =>
  count === 1 ? `1 ${one}` : `${count} ${one}s`;

/** Who's on a machine, in a few words. */
function whoIsOn({
  yours,
  unnamed,
  agents,
  homeConnection,
}: OnMachine): string {
  const parts = [
    yours.length === 1 ? "You" : "",
    yours.length > 1 ? `${yours.length} sign-ins of yours` : "",
    // One agent, however many sign-ins count as it.
    unnamed.length > 0 ? "Unnamed" : "",
    agents.length > 0 ? many(agents.length, "agent") : "",
    homeConnection.length > 0 ? "Home Connection" : "",
  ].filter(Boolean);
  const last = parts.pop();
  return parts.length > 0 ? `${parts.join(", ")} and ${last}` : (last ?? "");
}

/** A machine, by the name that its sign-ins have. Its page has each of them, with a button of its own. */
function SignedIn({ machine }: { machine: OnMachine }) {
  const { name, environment, system, kind, lastSeenAt, agents, places } =
    machine;
  const { label, tone } = badgeOf(kind, agents.length);
  const who = whoIsOn(machine);
  return (
    <ListRow
      href={pageOf(name, environment ? { environment } : undefined)}
      lead={<AppIconTile name={name} icon="laptop" size={28} />}
      title={<Name text={name} />}
      subtitle={
        places
          ? places.capacity === undefined
            ? "T3 Code"
            : `${places.busy} of ${places.capacity} worker places busy`
          : [who, systemName(system)].filter(Boolean).join(". ")
      }
      trail={
        <>
          {who && (
            <>
              <span className="ls-time">
                {lastSeenAt ? ago(lastSeenAt) : "Never used"}
              </span>
              <Badge tone={tone}>{label}</Badge>
            </>
          )}
          {places && (
            <Badge
              tone={places.cordoned || !places.online ? "warning" : "info"}
            >
              {availability(places)}
            </Badge>
          )}
        </>
      }
    />
  );
}
