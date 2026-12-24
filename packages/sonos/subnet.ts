import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

const SMALLEST_PREFIX = 22;
const LARGEST_PREFIX = 30;

const isAddress = (text: string) => z.ipv4().safeParse(text).success;

const toNumber = (address: string) =>
  address.split(".").reduce((total, part) => total * 256 + Number(part), 0);

const toAddress = (number: number) =>
  [24, 16, 8, 0].map((shift) => (number >>> shift) & 255).join(".");

/** The addresses to look for a speaker at: one, or every host of a subnet. */
export function addressesIn(setting: string): string[] {
  const [address = "", bits, ...rest] = setting.trim().split("/");
  if (bits === undefined && isAddress(address)) return [address];

  const prefix = Number(bits);
  const isSubnet =
    isAddress(address) &&
    rest.length === 0 &&
    Number.isInteger(prefix) &&
    prefix >= SMALLEST_PREFIX &&
    prefix <= LARGEST_PREFIX;
  if (!isSubnet) {
    throw new ToolError(
      "invalid_input",
      `The Sonos subnet must look like 10.0.10.0/24, from /${SMALLEST_PREFIX} to /${LARGEST_PREFIX}, or be the address of one speaker. Change it on the Connectors page.`,
    );
  }
  const size = 2 ** (32 - prefix);
  const first = Math.floor(toNumber(address) / size) * size;
  // Without the first and last address, which belong to no one device.
  return Array.from({ length: size - 2 }, (_, index) =>
    toAddress(first + index + 1),
  );
}
