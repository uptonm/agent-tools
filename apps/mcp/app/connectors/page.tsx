import { SERVICES } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../auth/clerk";
import { listKeys, saveKey } from "../../db/key-store";

const formSchema = z.object({
  service: z.enum(SERVICES),
  key: z.string().trim().min(1),
});

async function save(form: FormData) {
  "use server";
  const userId = await requireOwner();
  const { service, key } = formSchema.parse(Object.fromEntries(form));
  await saveKey(userId, service, key);
  revalidatePath("/connectors");
}

export default async function Connectors() {
  const saved = await listKeys(await requireOwner());
  return (
    <>
      <h1>Connectors</h1>
      <table>
        <tbody>
          {SERVICES.map((service) => {
            const key = saved.find((row) => row.service === service);
            return (
              <tr key={service}>
                <th>{service}</th>
                <td>
                  {key ? `Key added ${key.updatedAt.toISOString()}` : "No key"}
                </td>
                <td>
                  <form action={save}>
                    <input type="hidden" name="service" value={service} />
                    <input
                      type="password"
                      name="key"
                      aria-label={`${service} key`}
                      autoComplete="off"
                      required
                    />
                    <button type="submit">{key ? "Replace" : "Add"}</button>
                  </form>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
