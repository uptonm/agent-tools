import {
  CALENDAR_EVENTS,
  CONFIG,
  createStates,
  ERROR_LOG,
  HISTORY,
  LOGBOOK,
  PICTURE,
  ROOMS,
  SERVICES,
  TODO_ITEMS,
} from "./fake-home-assistant-data";
import { createSignIn } from "./fake-home-assistant-sign-in";
import { HIDE_ME } from "./hide-me";

/** Stands in for Home Assistant's REST API, at the network's edge. Refuses what the real one refuses. */
/** A long-lived one, which a user makes by hand. */
export const ASSISTANT_TOKEN = "fake-assistant-token";

interface Call {
  method: string;
  path: string;
  body: unknown;
}

interface Asked {
  /** The last part of the path. */
  last: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
  /** `light.turn_on`, for a service. */
  service: string;
}

export function startFakeHomeAssistant(
  tls?: { key: string; cert: string } | undefined,
  at = { hostname: "127.0.0.1", port: 0 },
) {
  /** Every request with a good token, in order. */
  const calls: Call[] = [];
  /** The address of every request at all. */
  const seen: string[] = [];
  const state = {
    delayMs: 0,
    hasCalendars: true,
    hasLog: true,
    isAdmin: true,
    /** What the entities of a called service end up as. */
    after: "on",
    /** Services that fail, by name: `climate.set_temperature`. */
    failing: new Map<string, Response>(),
    pictureBytes: PICTURE.byteLength,
    /** What a template turns into. */
    template: "It is 21.5 degrees",
  };
  const signIn = createSignIn();
  const entities = createStates();
  const refuse = (status: number, message: string) =>
    Response.json({ message }, { status });
  /** The real one leaves the end a day after the start unless it's told. */
  const isTold = (query: URLSearchParams) =>
    Date.parse(query.get("end_time") ?? "") > Date.now() - 60_000;

  const routes: Record<string, (asked: Asked) => Response | undefined> = {
    "GET /api/": () => Response.json({ message: "API running." }),
    "GET /api/config": () => Response.json(CONFIG),
    "GET /api/states": () => Response.json(entities),
    "GET /api/states/.+": ({ last }) => {
      const found = entities.find(({ entity_id }) => entity_id === last);
      return found ? Response.json(found) : refuse(404, "Entity not found.");
    },
    "POST /api/states/.+": ({ last, body }) =>
      state.isAdmin
        ? Response.json(
            { attributes: {}, ...body, entity_id: last },
            { status: 201 },
          )
        : new Response("401: Unauthorized", { status: 401 }),
    "GET /api/services": () => Response.json(SERVICES),
    "POST /api/services/[^/]+/[^/]+": ({ service, body, query }) => {
      if (service === "todo.get_items") {
        // Its whole point is the answer, so the real one insists on this.
        if (!query.has("return_response")) {
          return refuse(400, "Service call requires responses");
        }
        const isAsked = ({ status }: { status?: string }) =>
          !body.status || body.status === status;
        const lists = [body.entity_id].flat().map(String);
        return Response.json({
          changed_states: [],
          service_response: Object.fromEntries(
            lists.map((list) => [
              list,
              { items: (TODO_ITEMS[list] ?? []).filter(isAsked) },
            ]),
          ),
        });
      }
      const [domain = "", name = ""] = service.split(".");
      const known = SERVICES.find((each) => each.domain === domain);
      // The real one answers an unknown service with plain text.
      if (!known || !(name in known.services)) {
        return new Response("400: Bad Request", { status: 400 });
      }
      const failure = state.failing.get(service);
      if (failure) return failure.clone();
      const changed = entities.filter(
        ({ entity_id }) => entity_id === body?.entity_id,
      );
      return Response.json(
        changed.map((each) => ({ ...each, state: state.after })),
      );
    },
    "GET /api/events": () =>
      Response.json([{ event: "state_changed", listener_count: 3 }]),
    "GET /api/calendars": () =>
      state.hasCalendars
        ? Response.json([{ entity_id: "calendar.home", name: "Home" }])
        : undefined,
    "GET /api/calendars/.+": ({ last, query }) =>
      last === "calendar.home" && query.get("start") && query.get("end")
        ? Response.json(CALENDAR_EVENTS)
        : undefined,
    "POST /api/template": ({ body }) =>
      String(body.template).includes("{{ broken")
        ? refuse(400, "Error rendering template: unexpected end of template")
        : new Response(
            String(body.template).includes("areas()")
              ? JSON.stringify(ROOMS)
              : state.template,
          ),
    "GET /api/camera_proxy/camera\\.door": ({ query }) => {
      // The real one scales only when it's told both.
      const isScaled = query.has("width") && query.has("height");
      const size = isScaled ? PICTURE.byteLength : state.pictureBytes;
      const picture = new Uint8Array(size);
      picture.set(PICTURE);
      return new Response(picture, {
        headers: { "content-type": "image/jpeg" },
      });
    },
    "GET /api/error_log": () =>
      state.hasLog ? new Response(ERROR_LOG) : undefined,
    "GET /api/history/period(?:/.+)?": ({ query }) => {
      if (!query.get("filter_entity_id")) {
        return refuse(400, "filter_entity_id is missing");
      }
      const entity = query.get("filter_entity_id");
      const past = HISTORY.filter(({ entity_id }) => entity_id === entity);
      return Response.json(isTold(query) ? [past] : []);
    },
    "GET /api/logbook(?:/.+)?": ({ query }) =>
      Response.json(isTold(query) ? LOGBOOK : []),
  };

  /** What a template looks at, roughly: a quoted entity, `states.sensor.x`, a whole domain, or everything. */
  const readsOf = (template: string) => ({
    all: /\bstates\s*(\||%})/.test(template),
    domains: [...template.matchAll(/\bstates\.(\w+)(?![\w.])/g)].map(
      ([, domain]) => domain,
    ),
    entities: [
      ...template.matchAll(/['"](\w+\.\w+)['"]|\bstates\.(\w+\.\w+)/g),
    ].map(([, quoted, dotted]) => quoted ?? dotted),
  });

  /** The answers of the real socket to `render_template`, in order. */
  function eventsFor(template: string): object[] {
    const warning = `Template variable warning: '${HIDE_ME}' is undefined`;
    const events: object[] = [{ error: warning, level: "WARNING" }];
    if (template.includes("{{ broken")) {
      const error = "TemplateSyntaxError: unexpected end of template";
      return [{ error, level: "ERROR" }];
    }
    if (template.includes("| int")) {
      const error = `ValueError: Template error: int got invalid input '${HIDE_ME}'`;
      return [...events, { error, level: "ERROR" }];
    }
    const text = template.startsWith("=")
      ? `=${state.template}`
      : state.template;
    const result = /^-?[\d.]+$/.test(text) ? Number(text) : text;
    const { all, domains, entities } = readsOf(template);
    // Once it listens for everything, the real one names nothing else.
    const listeners = all
      ? { all, domains: [], entities: [], time: false }
      : { all, domains, entities, time: false };
    const later = { result, listeners: { ...listeners, all: false } };
    return [...events, { result, listeners }, later];
  }

  const server = Bun.serve({
    ...at,
    websocket: {
      open: (socket) =>
        void socket.send(JSON.stringify({ type: "auth_required" })),
      message(socket, data) {
        const answer = (message: object) =>
          void socket.send(JSON.stringify(message));
        const { type, id, access_token, ...body } = JSON.parse(String(data));
        if (type === "auth") {
          const isIn =
            access_token === ASSISTANT_TOKEN || signIn.isValid(access_token);
          answer({ type: isIn ? "auth_ok" : "auth_invalid" });
          if (!isIn) socket.close();
          return;
        }
        calls.push({ method: "SOCKET", path: type, body });
        if (type !== "render_template") {
          return answer({ id, type: "result", success: false });
        }
        answer({ id, type: "result", success: true, result: null });
        for (const event of eventsFor(body.template)) {
          answer({ id, type: "event", event });
        }
      },
    },
    ...(tls && { tls: { key: Bun.file(tls.key), cert: Bun.file(tls.cert) } }),
    async fetch(request, server) {
      const { pathname, search } = new URL(request.url);
      seen.push(pathname);
      if (pathname === "/api/websocket" && server.upgrade(request)) return;
      const open = await signIn.answer(request);
      if (open) return open;
      const [, token = ""] =
        request.headers.get("authorization")?.split("Bearer ") ?? [];
      if (token !== ASSISTANT_TOKEN && !signIn.isValid(token)) {
        return new Response("401: Unauthorized", { status: 401 });
      }
      const text = await request.text();
      const call = {
        method: request.method,
        path: pathname + search,
        body: text === "" ? undefined : JSON.parse(text),
      };
      calls.push(call);
      await Bun.sleep(state.delayMs);
      const route = `${call.method} ${pathname}`;
      const [, answer] =
        Object.entries(routes).find(([pattern]) =>
          new RegExp(`^${pattern}$`).test(route),
        ) ?? [];
      const url = new URL(request.url);
      const [last = ""] = pathname.split("/").slice(-1);
      return (
        answer?.({
          last: decodeURIComponent(last),
          query: url.searchParams,
          body: call.body as Record<string, unknown>,
          service: pathname.split("/").slice(-2).join("."),
        }) ?? new Response("404: Not Found", { status: 404 })
      );
    },
  });
  return {
    address: server.url.origin,
    calls,
    seen,
    state,
    /** What it says about each entity. */
    states: entities,
    signIn,
    stop: () => server.stop(true),
  };
}
