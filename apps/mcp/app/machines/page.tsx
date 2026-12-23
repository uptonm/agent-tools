import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../auth/clerk";
import { listMachines, revokeMachine } from "../../db/machines";

async function revoke(form: FormData) {
  "use server";
  const userId = await requireOwner();
  await revokeMachine(userId, z.uuid().parse(form.get("id")));
  revalidatePath("/machines");
}

export default async function Machines() {
  const machines = await listMachines(await requireOwner());
  return (
    <>
      <h1>Machines</h1>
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
      <p>
        Add a machine: run <code>agent-tools login</code> on it, then open the
        link it prints and approve.
      </p>
    </>
  );
}
