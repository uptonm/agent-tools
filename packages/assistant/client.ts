import {
  askDevice,
  type Device,
  type DeviceAnswer,
  type DeviceRequest,
  hasManifest,
  hideSecrets,
  hideUrlTokens,
  jsonIn,
  makeSure,
  signInDeadline,
  type Tokens,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { type Rendered, renderOnSocket } from "./template-socket";

const LABEL = "Home Assistant";

export interface AssistantClient {
  /** `missing` is what to say when Home Assistant has no such thing. */
  get<Data extends z.ZodType>(
    path: string,
    schema: Data,
    missing?: string,
  ): Promise<z.output<Data>>;
  post<Data extends z.ZodType>(
    path: string,
    body: unknown,
    schema: Data,
  ): Promise<z.output<Data>>;
  /** The same for what only reads, although Home Assistant wants a POST. */
  ask<Data extends z.ZodType>(
    path: string,
    body: unknown,
    schema: Data,
  ): Promise<z.output<Data>>;
  getText(path: string, missing?: string): Promise<string>;
  /** Has Home Assistant work something out. Changes nothing. */
  render(path: string, body: unknown): Promise<string>;
  /** The same for a template, with what it looked at. */
  renderOpenly(template: string): Promise<Rendered>;
  getImage(
    path: string,
  ): Promise<{ mimeType: string; bytes: DeviceAnswer["bytes"] }>;
}

const refusalSchema = z.object({ message: z.string().min(1) });

function textOf({ bytes }: DeviceAnswer): string {
  return new TextDecoder().decode(bytes);
}

/** Home Assistant says what's wrong in `message`. Any other body is never shown. */
function toToolError(answer: DeviceAnswer, missing?: string): ToolError {
  const { status } = answer;
  const refusal = refusalSchema.safeParse(jsonIn(answer));
  const why = refusal.success ? `: ${refusal.data.message.slice(0, 300)}` : ".";
  switch (status) {
    case 401:
    case 403:
      return new ToolError(
        "unauthorized",
        `${LABEL} rejected the token, or its user isn't allowed to do this.`,
      );
    case 404:
      return new ToolError(
        "not_found",
        missing ?? `${LABEL} doesn't offer this. Check its address.`,
      );
    case 400:
      return new ToolError("invalid_input", `${LABEL} refused the input${why}`);
    default:
      return new ToolError("upstream", `${LABEL} returned ${status}${why}`);
  }
}

// The app's own description of itself, which needs no login.
export const isHomeAssistant = hasManifest("/manifest.json", LABEL);

const grantSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});
const oauthErrorSchema = z.object({ error: z.string() });

/** Posts a form as OAuth does. `gone` is what to say when there's no such sign-in. */
export async function askForTokens(
  settings: Omit<Device, "label">,
  form: Record<string, string>,
  gone: string,
): Promise<Tokens> {
  const device = { ...settings, label: LABEL };
  const signal = signInDeadline();
  await makeSure(device, isHomeAssistant, signal);
  const answer = await askDevice(device, {
    path: "/auth/token",
    method: "POST",
    form,
    signal,
    effect: "read",
  });
  const { status } = answer;
  if (status === 200) {
    const grant = grantSchema.safeParse(jsonIn(answer));
    if (!grant.success) {
      throw new ToolError("upstream", `${LABEL} sent an unexpected response.`);
    }
    return {
      accessToken: grant.data.access_token,
      refreshToken: grant.data.refresh_token,
      expiresIn: grant.data.expires_in,
    };
  }
  // Only its own refusals count. A proxy in front, or Home Assistant while it
  // starts, sends something else, and then the sign-in still works later.
  const refusal = oauthErrorSchema.safeParse(jsonIn(answer)).data?.error;
  if (status === 403 && refusal === "access_denied") {
    throw new ToolError(
      "unauthorized",
      `${LABEL} doesn't let this user in from the machine at home. Check the user there, under Settings, People.`,
    );
  }
  if (status === 400 && refusal) throw new ToolError("unauthorized", gone);
  throw new ToolError("upstream", `${LABEL} returned ${status}.`);
}

/** Ends a sign-in. Home Assistant says yes, too, when it had ended before. */
export async function endSignIn(
  settings: Omit<Device, "label">,
  refreshToken: string,
): Promise<void> {
  const device = { ...settings, label: LABEL };
  const signal = signInDeadline();
  await makeSure(device, isHomeAssistant, signal);
  const { status } = await askDevice(device, {
    path: "/auth/revoke",
    method: "POST",
    form: { token: refreshToken },
    signal,
    effect: "read",
  });
  if (status !== 200) {
    throw new ToolError("upstream", `${LABEL} returned ${status}.`);
  }
}

/** Together with `template-socket.ts`, the only file that talks to Home Assistant. */
export function createAssistantClient(
  options: Omit<Device, "label"> & { token: string },
): AssistantClient {
  const { token, ...rest } = options;
  const device = { ...rest, label: LABEL };
  let checked: Promise<void> | undefined;

  async function send(
    request: DeviceRequest,
    missing?: string,
  ): Promise<DeviceAnswer> {
    checked ??= makeSure(device, isHomeAssistant);
    await checked;
    const answer = await askDevice(device, {
      ...request,
      headers: { authorization: `Bearer ${token}` },
    });
    if (answer.status >= 200 && answer.status < 300) return answer;
    throw toToolError(answer, missing);
  }

  function parse<Data extends z.ZodType>(answer: DeviceAnswer, schema: Data) {
    // A camera's state holds a token that shows its picture without a login.
    const parsed = schema.safeParse(hideSecrets(jsonIn(answer)));
    if (parsed.success) return parsed.data;
    throw new ToolError("upstream", `${LABEL} sent an unexpected response.`, {
      cause: parsed.error,
    });
  }

  return {
    get: async (path, schema, missing) =>
      parse(await send({ path, effect: "read" }, missing), schema),
    post: async (path, body, schema) =>
      parse(
        await send({ path, method: "POST", body, effect: "write" }),
        schema,
      ),
    ask: async (path, body, schema) =>
      parse(await send({ path, method: "POST", body, effect: "read" }), schema),
    getText: async (path, missing) =>
      hideUrlTokens(textOf(await send({ path, effect: "read" }, missing))),
    render: async (path, body) =>
      hideUrlTokens(
        textOf(await send({ path, method: "POST", body, effect: "read" })),
      ),
    async renderOpenly(template) {
      checked ??= makeSure(device, isHomeAssistant);
      await checked;
      const { text, hasRead } = await renderOnSocket(device, token, template);
      return { text: hideUrlTokens(text), hasRead };
    },
    async getImage(path) {
      const { headers, bytes } = await send({ path, effect: "read" });
      const [mimeType = ""] = (headers.get("content-type") ?? "").split(";");
      if (!mimeType.startsWith("image/")) {
        throw new ToolError("upstream", `${LABEL} didn't send an image.`);
      }
      return { mimeType, bytes };
    },
  };
}
