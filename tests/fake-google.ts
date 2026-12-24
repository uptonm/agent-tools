import {
  calendars,
  events,
  type FakeMessage,
  files,
  filters,
  labels,
  messages,
  PDF,
  toGmail,
} from "./fake-google-data.ts";
import { answerServer } from "./fake-google-servers.ts";
import { answerSignIn, SCOPES, scopesOf } from "./fake-google-sign-in.ts";

/**
 * Stands in for Google: importing this answers its addresses from memory.
 * Refusals look like the ones in Google's docs.
 */

const refuse = (status: number, reason: string, message = reason) =>
  Response.json(
    { error: { code: status, message, errors: [{ reason, message }] } },
    { status },
  );
const notFound = () =>
  refuse(404, "notFound", "Requested entity was not found.");
const nothing = () => new Response(null, { status: 204 });

/** One page. The token is the position of the first item. */
function page<Item>(
  items: readonly Item[],
  query: URLSearchParams,
  size: number,
) {
  const start = Number(query.get("pageToken") ?? 0);
  const end = start + size;
  const nextPageToken = end < items.length ? String(end) : undefined;
  return { items: items.slice(start, end), nextPageToken };
}

/** How Gmail and Drive page a search. A page of Gmail may be empty and still have a next one. */
export const paging = {
  /** How many of those come before each page with messages. */
  emptyPages: 0,
  /** Whether the next page is always the same one, which only a fault would do. */
  repeatsToken: false,
  /** How many files Drive puts on a page at most, whatever it's asked for. */
  mostFiles: 1000,
};

/** One page of a search. The token also says how many empty pages came before it. */
function pageOfSearch(
  found: readonly FakeMessage[],
  query: URLSearchParams,
  size: number,
) {
  const [start = "0", empty = 0] = (query.get("pageToken") ?? "0").split(".");
  if (paging.repeatsToken) return { items: [], nextPageToken: "0.0" };
  if (Number(empty) < paging.emptyPages) {
    return { items: [], nextPageToken: `${start}.${Number(empty) + 1}` };
  }
  return page(found, new URLSearchParams({ pageToken: start }), size);
}

/** The few parts of Gmail's search that the tests use. */
function search(query: URLSearchParams): FakeMessage[] {
  const q = query.get("q") ?? "";
  const inTrash = q.includes("in:trash");
  const from = q.match(/from:([^\s)]+)/)?.[1];
  const wanted = query.getAll("labelIds");
  const hasTrash = query.get("includeSpamTrash") === "true";
  return messages.filter(({ labelIds, from: sender }) => {
    const isTrashed = labelIds.includes("TRASH");
    if (inTrash ? !isTrashed || !hasTrash : isTrashed && !hasTrash)
      return false;
    if (from && !sender.includes(from)) return false;
    return wanted.every((label) => labelIds.includes(label));
  });
}

function relabel(message: FakeMessage, add: string[], remove: string[]) {
  const kept = message.labelIds.filter((label) => !remove.includes(label));
  message.labelIds = [...new Set([...kept, ...add])];
}

async function gmail(request: Request, path: string[], query: URLSearchParams) {
  const [kind = "", id = "", action = ""] = path;
  const key = `${request.method} ${kind}`;
  const size = Number(query.get("maxResults") ?? 100);
  const format = query.get("format") ?? "full";
  const message = messages.find((each) => each.id === id);

  switch (key) {
    case "GET profile":
      return Response.json({
        emailAddress: "me@example.com",
        messagesTotal: messages.length,
        threadsTotal: 511,
        historyId: "1",
      });
    case "GET messages": {
      if (id) {
        return message ? Response.json(toGmail(message, format)) : notFound();
      }
      const { items, nextPageToken } = pageOfSearch(search(query), query, size);
      return Response.json({
        // Gmail leaves the list out when it's empty.
        ...(items.length > 0 && {
          messages: items.map(({ id, threadId }) => ({ id, threadId })),
        }),
        nextPageToken,
        resultSizeEstimate: items.length,
      });
    }
    case "POST messages": {
      if (id === "batchModify") {
        const { ids, addLabelIds, removeLabelIds } = await request.json();
        const unknown = [...addLabelIds, ...removeLabelIds].find(
          (label) => !labels.some((each) => each.id === label),
        );
        if (unknown)
          return refuse(400, "invalidArgument", `Invalid label: ${unknown}`);
        if (ids.length > 1000) return refuse(400, "invalidArgument");
        for (const each of messages) {
          if (ids.includes(each.id)) relabel(each, addLabelIds, removeLabelIds);
        }
        return nothing();
      }
      if (!message) return notFound();
      if (action === "trash") relabel(message, ["TRASH"], ["INBOX"]);
      else relabel(message, [], ["TRASH"]);
      return Response.json(toGmail(message, "minimal"));
    }
    case "GET threads": {
      const found = messages.filter((each) => each.threadId === id);
      if (id) {
        if (found.length === 0) return notFound();
        return Response.json({
          id,
          historyId: "1",
          messages: found.map((each) => toGmail(each, format)),
        });
      }
      const ids = [...new Set(search(query).map((each) => each.threadId))];
      const { items, nextPageToken } = page(ids, query, size);
      const threads = items.map((id) => ({
        id,
        snippet: "...",
        historyId: "1",
      }));
      return Response.json({ threads, nextPageToken });
    }
    case "GET drafts": {
      const reply = messages[1];
      if (!reply) return notFound();
      if (!id) {
        const { id, threadId } = reply;
        return Response.json({
          drafts: [{ id: "d1", message: { id, threadId } }],
        });
      }
      if (id !== "d1") return notFound();
      return Response.json({ id, message: toGmail(reply, format) });
    }
    case "GET labels": {
      if (!id) return Response.json({ labels });
      const label = labels.find((each) => each.id === id);
      if (!label) return notFound();
      const own = messages.filter((each) => each.labelIds.includes(id));
      return Response.json({ ...label, messagesTotal: own.length });
    }
    case "POST labels": {
      const { name } = await request.json();
      if (labels.some((each) => each.name === name)) {
        return refuse(409, "aborted", "Label name exists or conflicts");
      }
      const label = { id: `Label_${labels.length}`, name, type: "user" };
      labels.push(label);
      return Response.json(label);
    }
    case "DELETE labels": {
      const index = labels.findIndex((each) => each.id === id);
      if (index < 0) return notFound();
      if (labels[index]?.type === "system") {
        return refuse(400, "invalidArgument", "Invalid delete request");
      }
      labels.splice(index, 1);
      return nothing();
    }
    case "GET settings":
      return Response.json(filters.length > 0 ? { filter: filters } : {});
    case "POST settings": {
      const filter = {
        id: `f${filters.length + 1}`,
        ...(await request.json()),
      };
      filters.push(filter);
      return Response.json(filter);
    }
    case "DELETE settings": {
      const index = filters.findIndex((each) => each.id === action);
      if (index < 0) return notFound();
      filters.splice(index, 1);
      return nothing();
    }
    default:
      return notFound();
  }
}

const calendarOf = (id: string) =>
  calendars.find(
    (each) => each.id === id || (id === "primary" && each.primary),
  );

async function calendar(
  request: Request,
  path: string[],
  query: URLSearchParams,
) {
  if (path[0] === "freeBusy") {
    const { timeMin, timeMax, items } = await request.json();
    const answers = items.map(({ id }: { id: string }) => [
      id,
      calendarOf(id)
        ? { busy: [{ start: timeMin, end: timeMax }] }
        : { errors: [{ domain: "global", reason: "notFound" }], busy: [] },
    ]);
    return Response.json({
      timeMin,
      timeMax,
      calendars: Object.fromEntries(answers),
    });
  }
  const size = Number(query.get("maxResults") ?? 250);
  if (path[0] === "users") {
    if (path[3]) return Response.json(calendarOf(path[3]));
    const showsHidden = query.get("showHidden") === "true";
    const listed = calendars.filter(({ hidden }) => showsHidden || !hidden);
    const { items, nextPageToken } = page(listed, query, size);
    return Response.json({ items, nextPageToken });
  }
  const found = calendarOf(path[1] ?? "");
  if (!found) return refuse(404, "notFound", "Not Found");
  const own = events[found.id] ?? [];
  if (path[3]) {
    const event = own.find(({ id }) => id === path[3]);
    return event ? Response.json(event) : refuse(404, "notFound", "Not Found");
  }
  const q = query.get("q")?.toLowerCase();
  const { items, nextPageToken } = page(
    own.filter(
      ({ summary }) => !q || String(summary).toLowerCase().includes(q),
    ),
    query,
    size,
  );
  // The bounds come back in the title, so a test can see what was asked for.
  const bounds = [query.get("timeMin"), query.get("timeMax")].join(" to ");
  const summary = query.has("pageToken") || !q ? found.summary : bounds;
  const { timeZone } = found;
  return Response.json({ summary, timeZone, items, nextPageToken });
}

function drive(path: string[], query: URLSearchParams) {
  if (path[0] === "about") {
    return Response.json({
      user: { emailAddress: "me@example.com" },
      storageQuota: { usage: "1500000000", limit: "16106127360" },
    });
  }
  const [, id, action] = path;
  if (!id) {
    const name = query
      .get("q")
      ?.match(/name = '((?:\\.|[^'])*)'/)?.[1]
      ?.replace(/\\(.)/g, "$1")
      .toLowerCase();
    const found = files.filter(
      (each) => !name || each.name.toLowerCase().includes(name),
    );
    const size = Math.min(Number(query.get("pageSize")), paging.mostFiles);
    const { items, nextPageToken } = page(found, query, size);
    // Google only sends the fields that it's asked for.
    const hasToken = query.get("fields")?.includes("nextPageToken");
    return Response.json({
      files: items,
      ...(hasToken && { nextPageToken }),
    });
  }
  const file = files.find((each) => each.id === id);
  if (!file) return refuse(404, "notFound", "File not found.");
  if (action === "export") {
    const mimeType = query.get("mimeType") ?? "";
    if (mimeType === "text/csv") return new Response("a,b\n1,2\n");
    if (mimeType === "application/pdf") {
      return refuse(403, "exportSizeLimitExceeded");
    }
    return refuse(
      400,
      "badRequest",
      "The requested conversion is not supported.",
    );
  }
  if (query.get("alt") !== "media") return Response.json(file);
  const isLiar = file.name === "Liar.bin";
  return new Response(isLiar ? new Uint8Array(4_000_000) : PDF);
}

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.host === "oauth2.googleapis.com") return answerSignIn(request);
  if (url.host.endsWith("mcp.googleapis.com")) {
    return (await answerServer(request)) ?? realFetch(input, init);
  }
  if (!["gmail.googleapis.com", "www.googleapis.com"].includes(url.host)) {
    return realFetch(input, init);
  }

  const scopes = scopesOf(request);
  if (!scopes) return refuse(401, "authError", "Invalid Credentials");
  const path = url.pathname.split("/").slice(1).map(decodeURIComponent);
  const [api, , ...rest] = path;
  const isAllowed = (...any: string[]) => any.some((s) => scopes.includes(s));
  const noAccess = () => refuse(403, "insufficientPermissions");
  const query = url.searchParams;

  if (api === "calendar") {
    return isAllowed(SCOPES.calendar)
      ? calendar(request, rest, query)
      : noAccess();
  }
  if (api === "drive") {
    return isAllowed(SCOPES.drive, `${SCOPES.drive}.readonly`)
      ? drive(rest, query)
      : noAccess();
  }
  const isSetting = rest[2] === "settings" && request.method !== "GET";
  return isAllowed(isSetting ? SCOPES.gmailSettings : SCOPES.gmail)
    ? gmail(request, rest.slice(2), query)
    : noAccess();
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);
