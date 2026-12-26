/**
 * The hosted runner asks this, but only the machine at home knows its own
 * addresses. The real check is `homeApi.own` in serve.ts.
 */
export async function own(): Promise<boolean> {
  return false;
}
