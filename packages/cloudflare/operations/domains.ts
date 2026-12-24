import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import { takeItems } from "../client";
import type { CloudflareContext } from "../connect";
import { findZone } from "./zones";

/** What ends if nobody looks: domains that were bought, and certificates. */

const registrationSchema = z.object({
  domain_name: z.string(),
  status: z.string().nullish(),
  expires_at: z.string().nullish(),
  auto_renew: z.boolean().nullish(),
  locked: z.boolean().nullish(),
});

export async function listRegistrations(
  { client, account }: CloudflareContext,
  limit: number,
) {
  const { id } = await account();
  const { items, hasMore } = await takeItems(
    client
      .needing("registrar-domains.read")
      .eachByCursor(
        `/accounts/${pathPart(id)}/registrar/registrations`,
        registrationSchema,
      ),
    limit,
  );
  const registrations = items.map((each) => ({
    domain: each.domain_name,
    status: each.status ?? null,
    expiresAt: each.expires_at ?? null,
    renewsItself: each.auto_renew ?? null,
    isLocked: each.locked ?? null,
  }));
  return { registrations, hasMore };
}

const packSchema = z.object({
  id: z.string(),
  type: z.string().nullish(),
  status: z.string().nullish(),
  hosts: z.array(z.string()).nullish(),
  certificate_authority: z.string().nullish(),
  certificates: z
    .array(z.object({ expires_on: z.string().nullish() }))
    .nullish(),
  validation_errors: z
    .array(z.object({ message: z.string().nullish() }))
    .nullish(),
});

export async function listCertificates(
  { client }: CloudflareContext,
  zoneRef: string,
  limit: number,
) {
  const zone = await findZone(client, zoneRef);
  const { items, hasMore } = await takeItems(
    client
      .needing("ssl-and-certificates.read")
      .each(
        `/zones/${pathPart(zone.id)}/ssl/certificate_packs`,
        { status: "all" },
        packSchema,
      ),
    limit,
  );
  const certificates = items.map((each) => ({
    id: each.id,
    type: each.type ?? null,
    status: each.status ?? null,
    hosts: each.hosts ?? [],
    issuer: each.certificate_authority ?? null,
    // There can be two of them, for older and newer browsers.
    expiresAt:
      (each.certificates ?? [])
        .flatMap((one) => one.expires_on ?? [])
        .sort()[0] ?? null,
    problems: (each.validation_errors ?? []).flatMap(
      ({ message }) => message ?? [],
    ),
  }));
  return { zone: zone.name, certificates, hasMore };
}
