import { type Device, deviceSocket, ToolError } from "@agent-tools/internal";
import { z } from "zod";

/** What a template came to, and which entities Home Assistant looked at for it. */
export interface Rendered {
  readonly text: string;
  /** Whether it looked at this one, by name, with its whole domain or with everything. */
  hasRead(entity: string): boolean;
}

const TIMEOUT_MS = 10_000;

/** Goes in front of a template. Without it, Home Assistant would make a number of a text such as 21.50. */
const MARK = "=";

const messageSchema = z.object({
  type: z.string(),
  success: z.boolean().optional(),
  event: z
    .object({
      error: z.string().optional(),
      level: z.string().optional(),
      result: z.unknown().optional(),
      listeners: z
        .object({
          all: z.boolean(),
          domains: z.array(z.string()),
          entities: z.array(z.string()),
        })
        .optional(),
    })
    .optional(),
});
type TemplateEvent = NonNullable<z.output<typeof messageSchema>["event"]>;

const unexpected = () =>
  new ToolError("upstream", "Home Assistant sent an unexpected response.");

/**
 * What an error says can hold the very value that the template read, such as
 * "int got invalid input '...'". Only a mistake in how it's written comes from
 * before anything was read.
 */
const failed = (error: string) =>
  new ToolError(
    "invalid_input",
    error.startsWith("TemplateSyntaxError: ")
      ? `Home Assistant refused the input: ${error.slice(0, 300)}`
      : "Home Assistant couldn't work out that template. What it says about it isn't shown, because it can name a password. Its own page for templates shows it, under Settings, Developer tools.",
  );

function read({ result, listeners }: TemplateEvent): Rendered {
  if (typeof result !== "string" || !result.startsWith(MARK) || !listeners) {
    throw unexpected();
  }
  const { all, domains } = listeners;
  const entities = listeners.entities.map((each) => each.toLowerCase());
  return {
    text: result.slice(MARK.length).trim(),
    hasRead: (entity) =>
      all ||
      entities.includes(entity) ||
      domains.some((each) => entity.startsWith(`${each.toLowerCase()}.`)),
  };
}

/**
 * Has Home Assistant work out a template, and say what it looked at. Only its
 * socket says that. Its first answer counts: the later ones, for each change,
 * can leave out what it looked at.
 */
export async function renderOnSocket(
  device: Device,
  token: string,
  template: string,
): Promise<Rendered> {
  const { url, rejectUnauthorized } = deviceSocket(device);
  const socket = new WebSocket(
    `${url.replace(/^http/, "ws")}/api/websocket`,
    // Bun's own option. This only ever runs on the machine at home.
    { tls: { rejectUnauthorized } } as never,
  );
  const send = (message: object) => socket.send(JSON.stringify(message));
  const { promise, resolve, reject } = Promise.withResolvers<Rendered>();
  const silent = () =>
    reject(new ToolError("upstream", "Home Assistant did not answer."));
  const timer = setTimeout(silent, TIMEOUT_MS);
  socket.onerror = silent;
  socket.onclose = silent;
  socket.onmessage = ({ data }) => {
    try {
      const { type, success, event } = messageSchema.parse(JSON.parse(data));
      if (type === "auth_required") {
        send({ type: "auth", access_token: token });
      } else if (type === "auth_ok") {
        const asked = { template: MARK + template, report_errors: true };
        send({ id: 1, type: "render_template", ...asked });
      } else if (type === "auth_invalid") {
        throw new ToolError(
          "unauthorized",
          "Home Assistant rejected the token, or its user isn't allowed to do this.",
        );
      } else if (success === false) {
        throw unexpected();
      } else if (event?.error !== undefined) {
        // A warning comes before the answer. It can hold a value too, so it's left out.
        if (event.level === "ERROR") throw failed(event.error);
      } else if (event) {
        resolve(read(event));
      }
    } catch (error) {
      reject(error instanceof ToolError ? error : unexpected());
    }
  };
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
    socket.onclose = null;
    socket.close();
  }
}
