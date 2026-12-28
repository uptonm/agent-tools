import {
  AppIconTile,
  Badge,
  Card,
  Icon,
  InlineCode,
  ListRow,
  SectionHeader,
} from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { INSTALL_CODE_MINUTES } from "../../../db/install-codes";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import {
  listOnMachines,
  type OnMachine,
  pageOf,
} from "../../../machines/on-machines";
import { systemName } from "../../../server/system-name";
import { ago } from "../../../server/time";
import { Name } from "../../untrusted";
import { SearchShortcut } from "../guided-search";
import { livePage } from "../live-page";
import { MachineDirectory, type MachineEntry } from "./directory";
import { fleetOf } from "./fleet";
import fleet from "./fleet.module.css";
import { InstallCommand } from "./install-command";
import { badgeOf, KIND } from "./kind-words";
import styles from "./page.module.css";

export const metadata = { title: "Machines" };

async function Machines() {
  const userId = await requireOwner();
  const { machines, revoked } = await listOnMachines(userId);
  const workers = machines.flatMap(({ places }) => (places ? [places] : []));
  const signedIn = machines.filter(({ places }) => !places);
  const { entries, summary } = await fleetOf({ machines: workers, userId });
  const all: MachineEntry[] = [
    ...entries,
    ...signedIn.map((machine) => ({
      name: machine.name,
      system: systemName(machine.system),
      status: badgeOf(machine.kind, machine.agents.length).label,
      group: "Other signed-in machines",
      type: "signedIn" as const,
      row: <SignedIn key={machine.name} machine={machine} />,
    })),
    ...revoked.map(({ id, name, system, revokedAt }) => ({
      name,
      system: systemName(system),
      status: "Revoked",
      type: "revoked" as const,
      group: "Revoked",
      row: (
        <ListRow
          key={id}
          lead={<AppIconTile name={name} icon="laptop" size={28} />}
          title={<Name text={name} />}
          subtitle={systemName(system)}
          trail={<span className="ls-time">{revokedAt && ago(revokedAt)}</span>}
        />
      ),
    })),
  ];
  return (
    <>
      <PageHeader title="Machines">
        {all.length > 0 && <SearchShortcut noun="machine" />}
      </PageHeader>
      <Page isWide>
        <div data-flat-workspace data-search-layout className={fleet.board}>
          <MachineDirectory
            entries={all}
            summary={summary}
            glossary={
              <>
                <SectionHeader title="What the words mean" />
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
              </>
            }
            add={
              <details className={fleet.utility} open={machines.length === 0}>
                <summary>
                  <Icon name="plus" size={14} /> Add a machine
                </summary>
                <Card className={styles.add}>
                  <p>
                    The command installs the CLI in{" "}
                    <InlineCode>~/.local/bin</InlineCode>, on Linux or a Mac
                    with Apple silicon. Then it prints a link: open it, check
                    the code and press Connect. If the CLI is there already, run{" "}
                    <InlineCode>agent-tools login</InlineCode>.
                  </p>
                  <InstallCommand minutes={INSTALL_CODE_MINUTES} />
                </Card>
              </details>
            }
          />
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
  const { name, system, kind, lastSeenAt, agents } = machine;
  const { label, tone } = badgeOf(kind, agents.length);
  const who = whoIsOn(machine);
  return (
    <ListRow
      href={pageOf(name)}
      lead={<AppIconTile name={name} icon="laptop" size={28} />}
      title={<Name text={name} />}
      subtitle={[who, systemName(system)].filter(Boolean).join(". ")}
      trail={
        who && (
          <>
            <span className="ls-time">
              {lastSeenAt ? ago(lastSeenAt) : "Never used"}
            </span>
            <Badge tone={tone}>{label}</Badge>
          </>
        )
      }
    />
  );
}

export default livePage("machines", Machines, "T3 Code");
