/** An IPv4 address as a number, or null when it isn't one. */
export function ipToNumber(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let number = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!/^\d+$/.test(part) || octet > 255) return null;
    number = number * 256 + octet;
  }
  return number;
}

/** `subnet` is an address and a prefix length, such as 10.0.20.1/24. */
export function isInSubnet(ip: string, subnet: string): boolean {
  const [base = "", length = ""] = subnet.split("/");
  const address = ipToNumber(ip);
  const network = ipToNumber(base);
  const prefix = Number(length);
  if (address === null || network === null) return false;
  if (!/^\d+$/.test(length) || prefix > 32) return false;
  const size = 2 ** (32 - prefix);
  return Math.floor(address / size) === Math.floor(network / size);
}
