import type {
  ApiInput,
  ApiInputType,
  ApiMethod,
} from "@agent-tools/internal/api";
import { isSecretName } from "../secret-names";
import { type Operation, plainText } from "./openapi";

type Node = Record<string, unknown>;
const object = (value: unknown): Node =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Node)
    : {};
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const list = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];

const METHODS = new Set<ApiMethod>([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

const deletionTitles = new Map([
  ["calendar.calendars.clear", "Delete all events from a primary calendar"],
  ["sheets.spreadsheets.values.clear", "Delete cell values in a range"],
  [
    "sheets.spreadsheets.values.batchClear",
    "Delete cell values in multiple ranges",
  ],
  [
    "sheets.spreadsheets.values.batchClearByDataFilter",
    "Delete cell values in ranges matching data filters",
  ],
]);

function typeOf(schema: Node): ApiInputType {
  const type = text(schema.type);
  if (type === "integer") return "integer";
  if (type === "number") return "number";
  if (type === "boolean") return "boolean";
  if (type === "array") return "array";
  if (type === "object") return "object";
  return "string";
}

function inputOf(
  name: string,
  at: ApiInput["at"],
  schema: Node,
  required: boolean,
): ApiInput {
  const scalar = typeOf(schema);
  const repeated = at === "query" && schema.repeated === true;
  const type = repeated ? "array" : scalar;
  const choices = list(schema.enum).filter(
    (each): each is string => typeof each === "string",
  );
  return {
    name,
    at,
    type,
    required,
    description: plainText(text(schema.description)),
    secret: isSecretName(name),
    ...(choices.length > 0 && { choices }),
    ...(type === "array" && {
      items: repeated ? scalar : typeOf(object(schema.items)),
    }),
  };
}

function secretFields(
  schemas: Node,
  ref: string,
  seen = new Set<string>(),
): string[] {
  if (!ref || seen.has(ref)) return [];
  seen.add(ref);
  const schema = object(schemas[ref]);
  const names = new Set<string>();
  for (const [name, raw] of Object.entries(object(schema.properties))) {
    const field = object(raw);
    if (isSecretName(name)) names.add(name);
    const nested = text(field.$ref);
    if (nested)
      for (const each of secretFields(schemas, nested, seen)) names.add(each);
    const items = text(object(field.items).$ref);
    if (items)
      for (const each of secretFields(schemas, items, seen)) names.add(each);
  }
  return [...names].sort();
}

function walk(
  resources: Node,
  schemas: Node,
  prefix: string,
  operations: Operation[],
) {
  for (const resource of Object.values(resources)) {
    const node = object(resource);
    for (const raw of Object.values(object(node.methods))) {
      const method = object(raw);
      const http = text(method.httpMethod).toUpperCase() as ApiMethod;
      if (!METHODS.has(http)) continue;
      const path = `/${prefix}${text(method.path)}`.replace(/\/{2,}/g, "/");
      const parameters = object(method.parameters);
      const inputs: ApiInput[] = [];
      for (const [name, paramRaw] of Object.entries(parameters).sort(
        ([left], [right]) => left.localeCompare(right),
      )) {
        const param = object(paramRaw);
        const at = text(param.location) === "path" ? "path" : "query";
        if (at !== "path" && text(param.location) !== "query") continue;
        inputs.push(
          inputOf(name, at, param, at === "path" || param.required === true),
        );
      }
      const requestRef = text(object(method.request).$ref);
      if (requestRef) {
        inputs.push({
          ...inputOf(
            "body",
            "body",
            { type: "object", description: requestRef },
            false,
          ),
          whole: true,
        });
      }
      const responseRef = text(object(method.response).$ref);
      const leavesOut = secretFields(schemas, responseRef);
      const id = text(method.id);
      const description = plainText(text(method.description));
      operations.push({
        method: http,
        path: path.replace(/\/$/, "") || "/",
        id: id || `${http} ${path}`,
        summary: deletionTitles.get(id) ?? description.split(".")[0] ?? "",
        description,
        tags: [id.split(".")[0] ?? "google"],
        inputs,
        leavesOut,
        hasSecret: leavesOut.length > 0,
        old: false,
        needs: list(method.scopes).filter(
          (each): each is string => typeof each === "string",
        ),
        ...((requestRef && { media: "application/json" as const }) || {}),
      });
    }
    walk(object(node.resources), schemas, prefix, operations);
  }
}

function prefixOf(doc: Node): string {
  const name = text(doc.name);
  if (name === "gmail") return "";
  if (name === "calendar") return "calendar/v3/";
  if (name === "drive") return "drive/v3/";
  if (name === "docs") return "";
  if (name === "sheets") return "";
  return text(doc.servicePath);
}

function readOne(doc: Node): Operation[] {
  const operations: Operation[] = [];
  walk(object(doc.resources), object(doc.schemas), prefixOf(doc), operations);
  for (const raw of Object.values(object(doc.methods))) {
    walk(
      { _: { methods: { _: raw } } },
      object(doc.schemas),
      prefixOf(doc),
      operations,
    );
  }
  return operations;
}

export function readGoogle(source: string): {
  version: string;
  operations: Operation[];
} {
  const parsed = JSON.parse(source) as Node;
  const documents = Array.isArray(parsed.documents)
    ? parsed.documents.map(object)
    : [parsed];
  const operations = documents.flatMap(readOne);
  const version = documents
    .map(
      (doc) => `${text(doc.name)} ${text(doc.version)} r${text(doc.revision)}`,
    )
    .join(", ");
  return { version, operations };
}
