import { z } from "zod";
import type { SonosClient } from "../client";
import { wholeNumber, xmlOf } from "../xml";
import { readAnyone } from "./household";

export const musicServicesSchema = z.object({
  AvailableServiceDescriptorList: xmlOf(
    z.object({
      Services: z.object({
        Service: z.array(
          z
            .object({
              "@Id": wholeNumber,
              "@Name": z.string(),
              "@Uri": z.string().optional(),
              "@SecureUri": z.string().optional(),
              Policy: z.object({ "@Auth": z.string() }).optional(),
            })
            .transform((service) => ({
              id: service["@Id"],
              name: service["@Name"],
              signIn: service.Policy?.["@Auth"] ?? null,
              uri: service["@SecureUri"] || service["@Uri"] || null,
            })),
        ),
      }),
    }),
  ).transform(({ Services }) => Services.Service),
});

export async function listMusicServices(client: SonosClient) {
  const speaker = await readAnyone(client);
  const { AvailableServiceDescriptorList: services } = await client.call(
    speaker,
    "MusicServices",
    "ListAvailableServices",
    {},
    musicServicesSchema,
  );
  return {
    services: services.sort((one, other) => one.name.localeCompare(other.name)),
  };
}
