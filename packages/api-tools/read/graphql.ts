import type {
  ApiInput,
  ApiInputType,
  ApiMethod,
} from "@agent-tools/internal/api";
import { isSecretName } from "../secret-names";
import { type Operation, plainText } from "./openapi";

type Field = {
  name: string;
  description: string;
  args: Arg[];
  type: string;
  deprecated: boolean;
};

type Arg = {
  name: string;
  description: string;
  type: string;
  required: boolean;
};

type TypeDef = {
  kind: "type" | "input" | "enum" | "scalar" | "interface" | "union";
  fields: Field[];
  values: string[];
};

const SCALARS: Record<string, ApiInputType> = {
  String: "string",
  ID: "string",
  Boolean: "boolean",
  Int: "integer",
  Float: "number",
  DateTime: "string",
  TimelessDate: "string",
  TimelessDateTime: "string",
  JSON: "object",
  JSONObject: "object",
  UUID: "string",
  Duration: "string",
};

function skipSpace(source: string, i: number): number {
  while (i < source.length) {
    const c = source[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === ",") {
      i++;
      continue;
    }
    if (c === "#") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    break;
  }
  return i;
}

function readString(
  source: string,
  i: number,
): { value: string; next: number } {
  if (source.startsWith('"""', i)) {
    const end = source.indexOf('"""', i + 3);
    if (end < 0) throw new Error("Unclosed GraphQL description.");
    return { value: source.slice(i + 3, end).trim(), next: end + 3 };
  }
  if (source[i] === '"') {
    let j = i + 1;
    let value = "";
    while (j < source.length && source[j] !== '"') {
      if (source[j] === "\\") {
        value += source[j + 1] ?? "";
        j += 2;
        continue;
      }
      value += source[j];
      j++;
    }
    return { value, next: j + 1 };
  }
  return { value: "", next: i };
}

function readName(source: string, i: number): { value: string; next: number } {
  const start = i;
  while (i < source.length && /[A-Za-z0-9_]/.test(source[i] ?? "")) i++;
  return { value: source.slice(start, i), next: i };
}

function readType(source: string, i: number): { value: string; next: number } {
  i = skipSpace(source, i);
  let value = "";
  if (source[i] === "[") {
    const inner = readType(source, i + 1);
    i = skipSpace(source, inner.next);
    if (source[i] !== "]") throw new Error("Unclosed GraphQL list type.");
    value = `[${inner.value}]`;
    i++;
  } else {
    const name = readName(source, i);
    value = name.value;
    i = name.next;
  }
  i = skipSpace(source, i);
  if (source[i] === "!") {
    value += "!";
    i++;
  }
  return { value, next: i };
}

function skipDirectives(source: string, i: number): number {
  i = skipSpace(source, i);
  while (source[i] === "@") {
    i = readName(source, i + 1).next;
    i = skipSpace(source, i);
    if (source[i] === "(") {
      let depth = 1;
      i++;
      while (i < source.length && depth) {
        if (source[i] === "(") depth++;
        else if (source[i] === ")") depth--;
        else if (source[i] === '"' || source.startsWith('"""', i)) {
          i = readString(source, i).next;
          continue;
        }
        i++;
      }
    }
    i = skipSpace(source, i);
  }
  return i;
}

function parseArgs(source: string, i: number): { args: Arg[]; next: number } {
  const args: Arg[] = [];
  i = skipSpace(source, i);
  if (source[i] !== "(") return { args, next: i };
  i++;
  while (true) {
    i = skipSpace(source, i);
    if (source[i] === ")") return { args, next: i + 1 };
    let description = "";
    if (source[i] === '"' || source.startsWith('"""', i)) {
      const text = readString(source, i);
      description = text.value;
      i = skipSpace(source, text.next);
    }
    const name = readName(source, i);
    i = skipSpace(source, name.next);
    if (source[i] !== ":")
      throw new Error(`GraphQL argument ${name.value} has no type.`);
    const type = readType(source, i + 1);
    i = skipSpace(source, type.next);
    if (source[i] === "=") {
      i++;
      i = skipSpace(source, i);
      if (source[i] === '"' || source.startsWith('"""', i))
        i = readString(source, i).next;
      else {
        while (
          i < source.length &&
          !",)#@".includes(source[i] ?? "") &&
          source[i] !== "\n"
        )
          i++;
      }
    }
    i = skipDirectives(source, i);
    args.push({
      name: name.value,
      description,
      type: type.value,
      required: type.value.endsWith("!"),
    });
  }
}

function parseFields(
  source: string,
  i: number,
): { fields: Field[]; next: number } {
  const fields: Field[] = [];
  i = skipSpace(source, i);
  if (source[i] !== "{") throw new Error("GraphQL type has no body.");
  i++;
  while (true) {
    i = skipSpace(source, i);
    if (source[i] === "}") return { fields, next: i + 1 };
    let description = "";
    if (source[i] === '"' || source.startsWith('"""', i)) {
      const text = readString(source, i);
      description = text.value;
      i = skipSpace(source, text.next);
    }
    const name = readName(source, i);
    if (!name.value)
      throw new Error(
        `GraphQL field has no name near: ${JSON.stringify(source.slice(i, i + 80))}`,
      );
    i = skipSpace(source, name.next);
    const parsed = parseArgs(source, i);
    i = skipSpace(source, parsed.next);
    if (source[i] !== ":")
      throw new Error(`GraphQL field ${name.value} has no type.`);
    const type = readType(source, i + 1);
    i = skipSpace(source, type.next);
    if (source[i] === "=") {
      i++;
      i = skipSpace(source, i);
      if (source[i] === '"' || source.startsWith('"""', i))
        i = readString(source, i).next;
      else if (source[i] === "[" || source[i] === "{") {
        const open = source[i];
        const close = open === "[" ? "]" : "}";
        let depth = 1;
        i++;
        while (i < source.length && depth) {
          if (source[i] === open) depth++;
          else if (source[i] === close) depth--;
          i++;
        }
      } else {
        while (
          i < source.length &&
          !",)#@}".includes(source[i] ?? "") &&
          source[i] !== "\n"
        )
          i++;
      }
    }
    i = skipDirectives(source, i);
    const deprecated = /@deprecated\b/.test(source.slice(type.next, i));
    fields.push({
      name: name.value,
      description,
      args: parsed.args,
      type: type.value,
      deprecated,
    });
  }
}

function parseSchema(source: string) {
  const types = new Map<string, TypeDef>();
  let i = 0;
  while (i < source.length) {
    i = skipSpace(source, i);
    if (i >= source.length) break;
    if (source[i] === '"' || source.startsWith('"""', i)) {
      i = readString(source, i).next;
      continue;
    }
    const word = readName(source, i);
    i = word.next;
    if (
      word.value === "schema" ||
      word.value === "directive" ||
      word.value === "extend"
    ) {
      i = skipSpace(source, i);
      if (source[i] === "@") i = skipDirectives(source, i);
      i = skipSpace(source, i);
      if (word.value === "directive") {
        i = readName(source, skipSpace(source, i)).next;
        i = parseArgs(source, i).next;
        i = skipSpace(source, i);
        if (source.startsWith("on", i)) {
          i += 2;
          while (i < source.length && source[i] !== "\n") i++;
        }
        continue;
      }
      if (source[i] === "{") {
        let depth = 1;
        i++;
        while (i < source.length && depth) {
          if (source[i] === "{") depth++;
          else if (source[i] === "}") depth--;
          i++;
        }
      }
      continue;
    }
    if (
      word.value === "type" ||
      word.value === "input" ||
      word.value === "enum" ||
      word.value === "scalar" ||
      word.value === "interface" ||
      word.value === "union"
    ) {
      i = skipSpace(source, i);
      const name = readName(source, i);
      i = skipSpace(source, name.next);
      if (source.startsWith("implements", i)) {
        while (i < source.length && source[i] !== "{" && source[i] !== "=") i++;
      }
      if (word.value === "scalar") {
        types.set(name.value, { kind: "scalar", fields: [], values: [] });
        i = skipDirectives(source, i);
        continue;
      }
      if (word.value === "union") {
        i = skipSpace(source, i);
        if (source[i] === "=") i++;
        while (i < source.length && source[i] !== "\n") i++;
        types.set(name.value, { kind: "union", fields: [], values: [] });
        continue;
      }
      if (word.value === "enum") {
        i = skipSpace(source, i);
        const values: string[] = [];
        if (source[i] === "{") {
          i++;
          while (true) {
            i = skipSpace(source, i);
            if (source[i] === "}") {
              i++;
              break;
            }
            if (source[i] === '"' || source.startsWith('"""', i)) {
              i = readString(source, i).next;
              continue;
            }
            const value = readName(source, i);
            if (!value.value) break;
            values.push(value.value);
            i = skipDirectives(source, value.next);
          }
        }
        types.set(name.value, { kind: "enum", fields: [], values });
        continue;
      }
      const body = parseFields(source, i);
      types.set(name.value, {
        kind: word.value,
        fields: body.fields,
        values: [],
      });
      i = body.next;
      continue;
    }
    i++;
  }
  return types;
}

const named = (type: string) => type.replace(/[[\]!]/g, "");
const isList = (type: string) => type.includes("[");

function inputType(types: Map<string, TypeDef>, type: string): ApiInputType {
  if (isList(type)) return "array";
  const name = named(type);
  if (SCALARS[name]) return SCALARS[name];
  const def = types.get(name);
  if (!def || def.kind === "enum" || def.kind === "scalar") return "string";
  return "object";
}

function inputOf(
  types: Map<string, TypeDef>,
  arg: Arg,
  at: ApiInput["at"],
): ApiInput {
  const type = inputType(types, arg.type);
  const inner = named(arg.type.replace(/[[\]]/g, "").replace(/!/g, ""));
  const choices = types.get(named(arg.type))?.values;
  return {
    name: arg.name,
    at,
    type,
    required: arg.required,
    description: plainText(arg.description),
    secret: isSecretName(arg.name),
    ...(type === "string" && choices?.length && { choices }),
    ...(type === "array" && { items: inputType(types, inner) }),
  };
}

function secretFields(
  types: Map<string, TypeDef>,
  type: string,
  depth = 0,
): string[] {
  if (depth > 3) return [];
  const def = types.get(named(type));
  if (!def) return [];
  const names = new Set<string>();
  for (const field of def.fields) {
    if (isSecretName(field.name)) names.add(field.name);
    for (const nested of secretFields(types, field.type, depth + 1))
      names.add(nested);
  }
  return [...names].sort();
}

const referenceFields = new Set(["id", "identifier", "name", "title", "url"]);

function scalarSelection(
  types: Map<string, TypeDef>,
  type: string,
  reference = false,
  depth = 0,
): string {
  const name = named(type);
  const def = types.get(name);
  if (!def || def.kind === "scalar" || def.kind === "enum") return "";
  const parts = reference ? [] : ["__typename"];
  for (const field of def.fields) {
    if (field.args.some(({ required }) => required)) continue;
    const fieldType = named(field.type);
    const child = types.get(fieldType);
    if (
      !child ||
      child.kind === "scalar" ||
      child.kind === "enum" ||
      SCALARS[fieldType]
    ) {
      if (
        !reference ||
        (referenceFields.has(field.name) &&
          !(name === "Webhook" && field.name === "url"))
      )
        parts.push(field.name);
      continue;
    }
    if (reference || depth >= 3) continue;
    const owns = name.endsWith("Connection")
      ? ["nodes", "edges", "pageInfo"].includes(field.name)
      : name.endsWith("Edge")
        ? field.name === "node"
        : name.endsWith("Payload") && name.startsWith(fieldType);
    const inner = scalarSelection(types, field.type, !owns, depth + 1);
    if (inner) parts.push(`${field.name} { ${inner} }`);
  }
  return parts.join(" ");
}

export function selectionOf(types: Map<string, TypeDef>, type: string): string {
  const body = scalarSelection(types, type);
  return body ? `{ ${body} }` : "";
}

function methodOf(kind: "query" | "mutation", name: string): ApiMethod {
  if (kind === "query") return "GET";
  if (/(?:Delete|Remove|Archive|Revoke)$/.test(name)) return "DELETE";
  if (/(?:Update|Patch)$/.test(name)) return "PATCH";
  return "POST";
}

export function readGraphql(source: string): {
  version: string;
  operations: Operation[];
  selections: Record<string, string>;
  args: Record<string, Record<string, string>>;
} {
  const types = parseSchema(source);
  const selections: Record<string, string> = {};
  const args: Record<string, Record<string, string>> = {};
  const operations: Operation[] = [];
  for (const [kind, typeName] of [
    ["query", "Query"],
    ["mutation", "Mutation"],
  ] as const) {
    const root = types.get(typeName);
    if (!root) throw new Error(`GraphQL schema has no ${typeName}.`);
    for (const field of root.fields) {
      const method = methodOf(kind, field.name);
      const path = `/${kind}/${field.name}`;
      const at = kind === "query" ? "query" : "body";
      const secrets = secretFields(types, field.type);
      selections[`${kind}/${field.name}`] = selectionOf(types, field.type);
      args[`${kind}/${field.name}`] = Object.fromEntries(
        field.args.map((arg) => [arg.name, arg.type]),
      );
      operations.push({
        method,
        path,
        id: field.name,
        summary: "",
        description: plainText(field.description),
        tags: [kind],
        inputs: field.args.map((arg) => inputOf(types, arg, at)),
        leavesOut: secrets,
        hasSecret: secrets.length > 0,
        old: field.deprecated,
        needs: [],
        ...(kind === "mutation" && { media: "application/json" as const }),
      });
    }
  }
  return { version: "graphql", operations, selections, args };
}
