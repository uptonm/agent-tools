import {
  AppIconTile,
  Card,
  InlineCode,
  ListRow,
  SectionHeader,
} from "@agent-tools/design-kit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { INSTALL_CODE_MINUTES } from "../../../db/install-codes";
import { listMachines, revokeMachine } from "../../../db/machines";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { systemName } from "../../../server/system-name";
import { ago, dayOf } from "../../../server/time";
import { Name } from "../../untrusted";
import { InstallCommand } from "./install-command";
import styles from "./page.module.css";

async function revoke(form: FormData) {
  "use server";
  const userId = await requireOwner();
  await revokeMachine(userId, z.uuid().parse(form.get("id")));
  revalidatePath("/machines");
}

export const metadata = { title: "Machines" };

export default async function Machines() {
  const machines = await listMachines(await requireOwner());
  const signedIn = machines.filter(({ revokedAt }) => !revokedAt);
  const revoked = machines.filter(({ revokedAt }) => revokedAt);
  return (
    <>
      <PageHeader title="Machines" />
      <Page>
        <div className={styles.sections}>
          {signedIn.length > 0 && (
            <section>
              <SectionHeader
                title="Signed in"
                count={signedIn.length}
                description="Revoke what you don't recognize. It loses access right away."
              />
              <Card flush>
                {signedIn.map((machine) => (
                  <SignedIn key={machine.id} machine={machine} />
                ))}
              </Card>
            </section>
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

function SignedIn({
  machine: { id, name, system, createdAt, lastSeenAt, isHomeConnection },
}: {
  machine: Awaited<ReturnType<typeof listMachines>>[number];
}) {
  const about = `${systemName(system)}, since ${dayOf(createdAt)}`;
  return (
    <ListRow
      lead={<AppIconTile name={name} icon="laptop" size={28} />}
      title={<Name text={name} />}
      subtitle={isHomeConnection ? `Only for Home Connection. ${about}` : about}
      trail={
        <span className="ls-time">
          {lastSeenAt ? ago(lastSeenAt) : "Never used"}
        </span>
      }
      actions={
        <form action={revoke}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton
            size="sm"
            variant="danger"
            working="Revoking…"
            aria-label={`Revoke ${name}`}
          >
            Revoke
          </SubmitButton>
        </form>
      }
    />
  );
}
