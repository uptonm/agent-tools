import { z } from "zod";
import {
  createVouchers,
  deleteVoucher,
  getVoucher,
  listVouchers,
} from "../operations/vouchers";
import { defineUnifiTool } from "../unifi-tool";
import { text } from "./inputs";

const voucherId = text().describe(
  "The voucher's ID, from the list. Not its code.",
);

export const voucherTools = [
  defineUnifiTool({
    name: "unifi_list_vouchers",
    description:
      "List UniFi guest Wi-Fi vouchers. Each code lets someone on the guest network.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => listVouchers(client),
  }),
  defineUnifiTool({
    name: "unifi_get_voucher",
    description: "Get one UniFi guest Wi-Fi voucher, with its code.",
    effect: "read",
    input: z.strictObject({ id: voucherId }),
    run: ({ id }, client) => getVoucher(client, id),
  }),
  defineUnifiTool({
    name: "unifi_create_vouchers",
    description:
      "Create UniFi guest Wi-Fi vouchers and return their codes. Needs confirm: true.",
    effect: "write",
    careful: "Lets somebody in",
    input: z.strictObject({
      count: z.int().min(1).max(1000).default(1).describe("How many."),
      minutes: z
        .int()
        .min(1)
        .max(1_000_000)
        .default(1440)
        .describe("How long each works once used, in minutes."),
      name: text().default("Guest").describe("A note to recognize them by."),
      guests: z
        .int()
        .min(1)
        .optional()
        .describe("How many people can use each. No limit when missing."),
    }),
    action: ({ count, minutes, guests }) =>
      `create ${count} guest voucher(s) for ${minutes} minutes, each for ${guests ?? "any number of"} guest(s)`,
    run: ({ guests, ...input }, client) =>
      createVouchers(client, { ...input, guests }),
  }),
  defineUnifiTool({
    name: "unifi_delete_voucher",
    description:
      "Delete a UniFi guest Wi-Fi voucher. This can't be undone. Needs confirm: true.",
    effect: "destructive",
    careful: "Can't be undone",
    input: z.strictObject({ id: voucherId }),
    action: ({ id }) => `delete voucher ${id}`,
    run: ({ id }, client) => deleteVoucher(client, id),
  }),
];
