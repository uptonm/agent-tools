/** Host names are compared without case or a trailing dot. */
export const plainName = (name: string) =>
  name.trim().toLowerCase().replace(/\.$/, "");

export const isAtOrUnder = (name: string, parent: string) =>
  name === parent || name.endsWith(`.${parent}`);
