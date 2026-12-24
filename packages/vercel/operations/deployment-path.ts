import { pathPart } from "@agent-tools/internal";
/** Vercel takes an id or a bare hostname. People paste whole addresses. */
export function deploymentPath(version: string, idOrUrl: string): string {
  const id = idOrUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return `/${version}/deployments/${pathPart(id)}`;
}
