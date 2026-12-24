import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { INSTALL_CODE_MINUTES } from "../../../db/install-codes";
import { listMachines, revokeMachine } from "../../../db/machines";
import { PlainPage } from "../../plain-page";
import { InstallCommand } from "./install-command";

async function revoke(form: FormData) {
  "use server";
  const userId = await requireOwner();
  await revokeMachine(userId, z.uuid().parse(form.get("id")));
  revalidatePath("/machines");
}

export const metadata = { title: "Machines" };

export default async function Machines() {
  const machines = await listMachines(await requireOwner());
  return (
    <PlainPage title="Machines">
      <table>
        <thead>
          <tr>
            <th>Machine</th>
            <th>Signed in</th>
            <th>Last seen</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {machines.map((machine) => (
            <tr key={machine.id}>
              <th>
                {machine.name} <small>{machine.system}</small>
              </th>
              <td>{machine.createdAt.toISOString()}</td>
              <td>{machine.lastSeenAt?.toISOString() ?? "Never"}</td>
              <td>
                {machine.revokedAt ? (
                  "Revoked"
                ) : (
                  <form action={revoke}>
                    <input type="hidden" name="id" value={machine.id} />
                    <button type="submit">Revoke</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Add a machine</h2>
      <p>
        The command installs the CLI in <code>~/.local/bin</code>, on Linux or a
        Mac with Apple silicon. Then it prints a link: open it, check the code
        and press Connect. If the CLI is there already, run{" "}
        <code>agent-tools login</code>.
      </p>
      <InstallCommand minutes={INSTALL_CODE_MINUTES} />
    </PlainPage>
  );
}
