import { z } from "zod";
import { optionalDate, optionalNumber, optionalText } from "./fields";

const partySchema = z
  .object({ CN: optionalText, O: optionalText })
  .nullable()
  .catch(null);

/** What Kuma stored about a monitor's certificate. Its chain is left out. */
export const certificateSchema = z
  .object({
    valid: z.boolean().nullable().catch(null),
    certInfo: z
      .object({
        subject: partySchema,
        issuer: partySchema,
        validTo: optionalDate,
        daysRemaining: optionalNumber,
        certType: optionalText,
      })
      .nullable()
      .catch(null),
  })
  .transform(({ valid, certInfo }) => ({
    valid,
    daysRemaining: certInfo?.daysRemaining ?? null,
    validTo: certInfo?.validTo ?? null,
    subjectCN: certInfo?.subject?.CN ?? null,
    issuer: certInfo?.issuer?.O ?? certInfo?.issuer?.CN ?? null,
    certType: certInfo?.certType ?? null,
  }));

export type Certificate = z.output<typeof certificateSchema> & {
  readonly monitorId: string;
};
