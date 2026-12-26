/** A voucher code lets somebody onto the guest network. */
export const secretField = (path: string, name: string) =>
  /\/hotspot\/vouchers(\/|$)/.test(path) && name === "code";
