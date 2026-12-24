const NAMES = new Map([
  ["darwin", "macOS"],
  ["linux", "Linux"],
]);

/** A machine sends its system the way Node names it: "darwin". Anything else is shown as it came. */
export const systemName = (system: string) => NAMES.get(system) ?? system;
