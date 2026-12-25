/** Pages and Workers keep a variable's value under names the shared filter misses. */
export function secretField(path: string, name: string): boolean {
  if (name !== "value") return false;
  return /\/(?:pages\/projects|workers\/scripts|secrets_store)\b/.test(path);
}
