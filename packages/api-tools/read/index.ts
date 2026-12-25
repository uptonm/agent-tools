import { readGoogle } from "./google";
import { readGraphql } from "./graphql";
import { readOpenApi } from "./openapi";

/** Picks OpenAPI, a GraphQL schema, or Google discovery documents. */
export function readDescription(source: string) {
  const trimmed = source.trim();
  if (trimmed.startsWith("{")) {
    const doc = JSON.parse(trimmed) as {
      openapi?: string;
      kind?: string;
      documents?: unknown;
    };
    if (doc.openapi) return readOpenApi(source);
    if (doc.kind === "discovery#restDescription" || doc.documents)
      return readGoogle(source);
  }
  if (/\btype\s+Query\b/.test(source) && /\btype\s+Mutation\b/.test(source))
    return readGraphql(source);
  return readOpenApi(source);
}
