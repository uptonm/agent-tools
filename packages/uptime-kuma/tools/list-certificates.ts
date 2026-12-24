import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { listCertificates } from "../operations/checks";

export const listCertificatesTool = defineKumaTool({
  name: "uptime-kuma_list_certificates",
  description:
    "List the certificates Uptime Kuma has seen, soonest to expire first. Needs a sign-in.",
  effect: "read",
  input: z.strictObject({
    days: z
      .int()
      .min(0)
      .max(3650)
      .optional()
      .describe(
        "Only those that expire within this many days. Invalid ones always show.",
      ),
  }),
  run: async ({ days }, { settings }) =>
    listCertificates(await readBoard(settings), days),
});
