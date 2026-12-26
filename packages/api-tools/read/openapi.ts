import type {
  ApiInput,
  ApiInputType,
  ApiMedia,
  ApiMethod,
  ApiRead,
  ApiRoute,
} from "@agent-tools/internal/api";
import { isSecretName } from "../secret-names";

type Node = Record<string, unknown>;
const object = (value: unknown): Node =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Node)
    : {};
const list = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];
const strings = (value: unknown): string[] =>
  list(value).filter((each): each is string => typeof each === "string");
/** Markdown and HTML from a description, as the words a person reads. */
export const plainText = (value: string) =>
  value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(
      /<\/?(?:p|a|b|i|em|strong|code|ul|ol|li|h[1-6]|div)(?:\s[^>]*)?>/gi,
      "",
    )
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(
      /(^|[^A-Za-z0-9])_((?:[A-Za-z0-9]+_)*[A-Za-z0-9]+)_(?![A-Za-z0-9])/g,
      "$1$2",
    )
    .replace(/\s+/g, " ")
    .trim();

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const number = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

const METHODS: readonly ApiMethod[] = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
];
const MEDIA: readonly ApiMedia[] = [
  "application/json",
  "application/x-www-form-urlencoded",
  "image/jpeg",
  "text/plain",
];
const TYPES: readonly ApiInputType[] = [
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
];
const BRANCHES = ["allOf", "anyOf", "oneOf"];

type Resolve = (value: unknown, seen?: ReadonlySet<string>) => Node;

const declaredTypes = (schema: Node) =>
  TYPES.filter(
    (kind) => schema.type === kind || list(schema.type).includes(kind),
  );

function resolver(doc: Node): Resolve {
  return function resolve(value, seen = new Set()): Node {
    const node = object(value);
    const ref = text(node.$ref);
    if (!ref) return node;
    if (!ref.startsWith("#/"))
      throw new Error("An OpenAPI reference points outside the description.");
    if (seen.has(ref))
      throw new Error("An OpenAPI reference refers to itself.");
    const target = ref
      .slice(2)
      .split("/")
      .reduce<unknown>(
        (here, part) =>
          object(here)[part.replaceAll("~1", "/").replaceAll("~0", "~")],
        doc,
      );
    if (!target) throw new Error(`Missing OpenAPI reference ${ref}.`);
    const { $ref: _ref, ...rest } = node;
    return { ...resolve(target, new Set([...seen, ref])), ...rest };
  };
}

const marked = (schema: Node) =>
  schema.writeOnly === true ||
  schema.format === "password" ||
  schema["x-sensitive"] === true;

type SecretPath = readonly (string | null)[];

function children(schema: Node): [string | null | undefined, unknown][] {
  return [
    ...Object.entries(object(schema.properties)),
    [null, schema.items],
    [null, schema.additionalProperties],
    ...BRANCHES.flatMap((branch) =>
      list(schema[branch]).map((each): [undefined, unknown] => [
        undefined,
        each,
      ]),
    ),
  ];
}

function secretPathsOf(resolve: Resolve, raw: unknown): SecretPath[] {
  const paths = new Map<string, SecretPath>();
  function hasMark(value: unknown, seen = new Set<string>()): boolean {
    const ref = text(object(value).$ref);
    if (ref && seen.has(ref)) return false;
    if (ref) seen.add(ref);
    const schema = resolve(value);
    return (
      marked(schema) ||
      children(schema).some(
        ([, child]) => child !== undefined && hasMark(child, seen),
      )
    );
  }
  function visit(value: unknown, path: SecretPath, refs: ReadonlySet<string>) {
    const ref = text(object(value).$ref);
    const schema = resolve(value);
    if (marked(schema) || (ref && refs.has(ref))) {
      paths.set(JSON.stringify(path), path);
      return;
    }
    const next = ref ? new Set([...refs, ref]) : refs;
    for (const [name, child] of children(schema)) {
      if (child !== undefined && hasMark(child))
        visit(child, name === undefined ? path : [...path, name], next);
    }
  }
  if (hasMark(raw)) visit(raw, [], new Set());
  return [...paths.values()];
}

function inputShape(
  resolve: Resolve,
  raw: unknown,
  seen = new Set<unknown>(),
): Node {
  const schema = resolve(raw);
  const branches = list(schema.allOf);
  if (branches.length !== 1 || seen.has(raw)) return schema;
  const { allOf: _, ...overrides } = schema;
  return {
    ...inputShape(resolve, branches[0], new Set([...seen, raw])),
    ...overrides,
  };
}

function typesOf(
  resolve: Resolve,
  raw: unknown,
  seen = new Set<unknown>(),
): ApiInputType[] {
  if (seen.has(raw)) return [];
  const schema = resolve(raw);
  const direct = declaredTypes(schema);
  if (direct.length) return direct;
  if (schema.properties || schema.additionalProperties) return ["object"];
  if (schema.items !== undefined) return ["array"];
  const next = new Set([...seen, raw]);
  return BRANCHES.flatMap((branch) =>
    list(schema[branch]).flatMap((each) => typesOf(resolve, each, next)),
  );
}

function typeOf(resolve: Resolve, schema: Node): ApiInputType {
  const direct = declaredTypes(schema)[0];
  if (direct) return direct;
  const types = [...new Set(typesOf(resolve, schema))];
  if (types.length === 1 && types[0]) return types[0];
  if (
    types.length &&
    types.every((type) => type !== "object" && type !== "array")
  ) {
    // Scalar unions can use one documented scalar representation.
    return types.includes("string")
      ? "string"
      : types.includes("number")
        ? "number"
        : (types[0] ?? "string");
  }
  return BRANCHES.some((branch) => schema[branch]) ? "object" : "string";
}

function pathType(resolve: Resolve, schema: Node): ApiInputType {
  const type = typeOf(resolve, schema);
  return type === "integer" || type === "number" ? type : "string";
}

function fixedHeader(schema: Node): string | undefined {
  if (typeof schema.const === "string" || typeof schema.const === "number")
    return String(schema.const);
  const choices = list(schema.enum);
  if (choices.length !== 1) return undefined;
  const [only] = choices;
  return typeof only === "string" || typeof only === "number"
    ? String(only)
    : undefined;
}

const FORBIDDEN_HEADERS = new Set([
  "authorization",
  "cookie",
  "host",
  "x-http-method-override",
  "x-http-method",
  "x-method-override",
]);

export const headerAllowed = (
  name: string,
  allowed: readonly string[] | undefined,
) => {
  const key = name.toLowerCase();
  return (
    !FORBIDDEN_HEADERS.has(key) &&
    (allowed ?? []).some((each) => each.toLowerCase() === key)
  );
};

function inputOf(
  resolve: Resolve,
  name: string,
  at: ApiInput["at"],
  raw: unknown,
  required: boolean,
  description?: string,
): ApiInput {
  const schema = inputShape(resolve, raw);
  const type =
    at === "path" ? pathType(resolve, schema) : typeOf(resolve, schema);
  const choices = strings(schema.enum);
  const minimum = number(schema.minimum);
  const maximum = number(schema.maximum);
  const maximumLength = number(schema.maxLength);
  const paths =
    type === "object" || type === "array" ? secretPathsOf(resolve, raw) : [];
  const secret =
    isSecretName(name) ||
    marked(schema) ||
    paths.some((path) => path.length === 0);
  return {
    name,
    at,
    type,
    required,
    description: plainText(description || text(schema.description)),
    secret,
    ...(!secret && paths.length > 0 && { secretPaths: paths }),
    ...(choices.length > 0 && { choices }),
    ...(type === "array" &&
      schema.items !== undefined && {
        items: typeOf(resolve, resolve(schema.items)),
      }),
    ...(minimum !== undefined && { minimum }),
    ...(maximum !== undefined && { maximum }),
    ...(maximumLength !== undefined && { maximumLength }),
  };
}

function bodyOf(resolve: Resolve, op: Node) {
  const body = resolve(op.requestBody);
  const content = object(body.content);
  const media = MEDIA.find((each) => each in content);
  if (!media) {
    if (Object.keys(content).length > 0 || body.required === true)
      return { inputs: [], skip: "the body cannot be read" };
    return { inputs: [] };
  }
  const schema = resolve(object(content[media]).schema);
  const props = Object.entries(object(schema.properties));
  const inputs =
    props.length &&
    !marked(schema) &&
    !BRANCHES.some((branch) => schema[branch])
      ? props.map(([name, raw]) =>
          inputOf(
            resolve,
            name,
            "body",
            raw,
            strings(schema.required).includes(name),
          ),
        )
      : [
          {
            ...inputOf(
              resolve,
              "body",
              "body",
              schema,
              body.required === true,
              text(body.description),
            ),
            whole: true as const,
          },
        ];
  if (body.required === true && inputs.length === 0)
    return { inputs: [], skip: "the body cannot be read" };
  return { media, inputs };
}

function parametersOf(
  resolve: Resolve,
  allowed: readonly string[] | undefined,
  ...parameters: unknown[]
) {
  const picked = new Map<string, ApiInput>();
  const headers: Record<string, string> = {};
  for (const raw of parameters.flatMap(list)) {
    const param = resolve(raw);
    const { name, in: at } = param;
    if (typeof name !== "string")
      throw new Error("An OpenAPI parameter has no name.");
    if (at === "header") {
      if (!param.required) continue;
      const value = fixedHeader(resolve(param.schema));
      if (value === undefined || !headerAllowed(name, allowed))
        return { inputs: [], headers, skip: `required header ${name}` };
      headers[name] = value;
      continue;
    }
    if (at !== "path" && at !== "query") {
      if (param.required)
        return { inputs: [], headers, skip: `required ${String(at)} ${name}` };
      continue;
    }
    picked.set(
      `${at}:${name}`,
      inputOf(
        resolve,
        name,
        at,
        param.schema,
        at === "path" || param.required === true,
        text(param.description),
      ),
    );
  }
  return { inputs: [...picked.values()], headers };
}

function answerFields(resolve: Resolve, op: Node) {
  const scanned = new Set<string>();
  const privateFields = new Set<string>();
  let hasSecret = false;
  let successHasSecret = false;

  function scan(raw: unknown) {
    const ref = text(object(raw).$ref);
    if (ref && scanned.has(ref)) return;
    if (ref) scanned.add(ref);
    const schema = resolve(raw);
    for (const [name, value] of Object.entries(object(schema.properties))) {
      const field = resolve(value);
      if (marked(field)) privateFields.add(name);
      if (
        marked(field) ||
        (isSecretName(name) &&
          !["boolean", "integer", "number"].includes(
            declaredTypes(field)[0] ?? "string",
          ))
      )
        hasSecret = true;
      scan(value);
    }
    for (const branch of BRANCHES) list(schema[branch]).forEach(scan);
    if (schema.items) scan(schema.items);
    if (schema.additionalProperties) scan(schema.additionalProperties);
  }

  for (const [status, raw] of Object.entries(object(op.responses))) {
    scanned.clear();
    hasSecret = false;
    const { content } = resolve(raw);
    for (const value of Object.values(object(content)))
      scan(object(value).schema);
    if (/^2/i.test(status)) successHasSecret ||= hasSecret;
  }
  return { leavesOut: [...privateFields].sort(), hasSecret: successHasSecret };
}

/** A name can be used in both the query and the body. Keep their values separate. */
function separateInputs(inputs: readonly ApiInput[]): ApiInput[] {
  const used = new Set(["confirm", "__proto__", "constructor", "prototype"]);
  return inputs.map((input) => {
    let name = input.name;
    while (used.has(name)) name = `${input.at}_${name}`;
    used.add(name);
    return name === input.name
      ? input
      : { ...input, name, wireName: input.name };
  });
}

export interface Operation extends ApiRoute, ApiRead {
  readonly id: string;
  readonly summary: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly old: boolean;
  readonly hasSecret: boolean;
  readonly media?: ApiMedia;
  readonly headers?: Readonly<Record<string, string>>;
  readonly skip?: string;
}

export function readOpenApi(
  source: string,
  allowedHeaders?: readonly string[],
): {
  version: string;
  operations: Operation[];
} {
  const doc = object(Bun.YAML.parse(source));
  if (!text(doc.openapi).startsWith("3."))
    throw new Error("An OpenAPI 3 description is required.");
  const resolve = resolver(doc);
  const operations = Object.entries(object(doc.paths)).flatMap(
    ([path, raw]) => {
      const item = resolve(raw);
      return METHODS.flatMap((method): Operation[] => {
        const node = item[method.toLowerCase()];
        if (!node) return [];
        const op = resolve(node);
        const body = bodyOf(resolve, op);
        const params = parametersOf(
          resolve,
          allowedHeaders,
          item.parameters,
          op.parameters,
        );
        const skip = body.skip ?? params.skip;
        const security = list(op.security ?? doc.security).map((each) =>
          Object.values(object(each)).flatMap(strings).sort(),
        );
        return [
          {
            method,
            path,
            id: text(op.operationId) || `${method} ${path}`,
            summary: plainText(text(op.summary)),
            description: plainText(text(op.description)),
            tags: strings(op.tags),
            ...body,
            inputs: separateInputs([...params.inputs, ...body.inputs]),
            ...answerFields(resolve, op),
            old: op.deprecated === true,
            needs: [...new Set(security.flat())].sort(),
            ...(security.length > 1 && { alternatives: security }),
            ...(Object.keys(params.headers).length > 0 && {
              headers: params.headers,
            }),
            ...(skip && { skip }),
          },
        ];
      });
    },
  );
  return { version: text(object(doc.info).version), operations };
}
