import type { ApiConnector } from "@agent-tools/internal/api";
import { parseXml } from "../xml";

function shownUrl(value: string): string | undefined {
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value) || /[\s<>"'\\]/u.test(value))
    return undefined;
  const url = URL.parse(value);
  if (!url?.hostname) return undefined;
  // A single link field needs an unambiguous destination.
  if (url.pathname.includes("://")) return undefined;
  const signIn = url.username || url.password ? "[hidden]@" : "";
  const query = url.search.slice(1).split("&").filter(Boolean);
  const shownQuery = query.map((part) => {
    const equals = part.indexOf("=");
    return equals < 0 ? "[hidden]" : `${part.slice(0, equals)}=[hidden]`;
  });
  return `${url.protocol}//${signIn}${url.host}${url.pathname}${shownQuery.length ? `?${shownQuery.join("&")}` : ""}`;
}

function xmlLinks(value: string): string[] {
  const links: string[] = [];
  const pending = [parseXml(value)];
  while (pending.length) {
    const entry = pending.pop();
    if (!entry || typeof entry !== "object") continue;
    for (const [name, child] of Object.entries(entry)) {
      if (name === "res" || name === "albumArtURI") {
        for (const item of Array.isArray(child) ? child : [child]) {
          const text = typeof item === "string" ? item : item?.["#text"];
          if (typeof text === "string" && text.trim())
            links.push(shownUrl(text.trim()) ?? "[hidden]");
        }
      } else {
        pending.push(child);
      }
    }
  }
  return links;
}

const xmlFields = /^(?:Elements|EnqueuedURIsAndMetaData|\w+MetaData)$/i;

function shownLink(name: string, value: unknown): string {
  if (typeof value !== "string" || value.length > 20_000) return "[hidden]";
  if (value === "") return "";
  const links = xmlFields.test(name)
    ? xmlLinks(value)
    : (name === "EnqueuedURIs"
        ? value.trim().split(/\s+/u)
        : [value.trim()]
      ).map((link) => shownUrl(link) ?? "[hidden]");
  return links.length > 0 ? links.join("\n") : "[hidden]";
}

export const present: NonNullable<ApiConnector["present"]> = (call, tool) => {
  const details = tool.apiDetails;
  const links = call.inputs.filter(
    ({ name, secret, type, at }) =>
      at === "body" &&
      secret &&
      type === "string" &&
      (name.endsWith("URI") || name === "EnqueuedURIs" || xmlFields.test(name)),
  );
  if (!details || links.length === 0) return tool;
  const names = new Set(links.map(({ name }) => name));
  return {
    ...tool,
    // Keep the generated runner and its full-value redaction for answers and errors.
    // These fields have a separate, masked representation in the approval and log.
    secretInputs: tool.secretInputs?.filter((name) => !names.has(name)) ?? [],
    privateInputs: tool.privateInputs?.filter((name) => !names.has(name)) ?? [],
    inputForApproval(name, value, values) {
      return names.has(name)
        ? shownLink(name, value)
        : tool.inputForApproval?.(name, value, values);
    },
    apiDetails: {
      ...details,
      inputs: details.inputs.map((input) =>
        names.has(input.name) ? { ...input, secret: false } : input,
      ),
      requestOf(input) {
        const request = details.requestOf(input);
        const line = request.indexOf("\n");
        if (line < 0) return request;
        const body = JSON.parse(request.slice(line + 1));
        const given = Object(input) as Record<string, unknown>;
        for (const { name, wireName = name } of links) {
          if (Object.hasOwn(body, wireName))
            body[wireName] = shownLink(name, given[name]);
        }
        return `${request.slice(0, line)}\n${JSON.stringify(body)}`;
      },
    },
  };
};
