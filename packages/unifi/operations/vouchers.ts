import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";

const PATH = "hotspot/vouchers";

const voucherSchema = z.looseObject({ id: z.string(), code: z.string() });

const pathOf = (id: string) => `${PATH}/${pathPart(id)}`;

export const listVouchers = async (client: UnifiClient) => ({
  vouchers: await client.official.list(PATH, voucherSchema),
});

export const getVoucher = (client: UnifiClient, id: string) =>
  client.official.get(pathOf(id), voucherSchema);

interface NewVouchers {
  count: number;
  minutes: number;
  name: string;
  /** How many guests may use each. No limit when missing. */
  guests: number | undefined;
}

export const createVouchers = (
  client: UnifiClient,
  { count, minutes, name, guests }: NewVouchers,
) =>
  client.official.post(
    PATH,
    {
      count,
      name,
      timeLimitMinutes: minutes,
      ...(guests === undefined ? {} : { authorizedGuestLimit: guests }),
    },
    z.object({ vouchers: z.array(voucherSchema) }),
  );

export async function deleteVoucher(client: UnifiClient, id: string) {
  await client.official.delete(pathOf(id));
  return { id, deleted: true };
}
