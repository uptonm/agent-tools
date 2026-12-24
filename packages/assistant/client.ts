import {
  askDevice,
  type Device,
  type DeviceAnswer,
  type DeviceRequest,
  hideSecrets,
  hideUrlTokens,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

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
  getText(path: string, missing?: string): Promise<string>;
  /** Has Home Assistant work something out. Changes nothing. */
  render(path: string, body: unknown): Promise<string>;
  getImage(
    path: string,
  ): Promise<{ mimeType: string; bytes: DeviceAnswer["bytes"] }>;
}

const refusalSchema = z.object({ message: z.string().min(1) });

function textOf({ bytes }: DeviceAnswer): string {
  return new TextDecoder().decode(bytes);
}

function jsonOf(answer: DeviceAnswer): unknown {
  try {
    return JSON.parse(textOf(answer));
  } catch {
    return undefined;
  }
}

/** Home Assistant says what's wrong in `message`. Any other body is never shown. */
function toToolError(answer: DeviceAnswer, missing?: string): ToolError {
  const { status } = answer;
  const refusal = refusalSchema.safeParse(jsonOf(answer));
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

/** The only file that talks to Home Assistant. */
export function createAssistantClient(
  options: Omit<Device, "label"> & { token: string },
): AssistantClient {
  const { token, ...rest } = options;
  const device = { ...rest, label: LABEL };

  async function send(
    request: DeviceRequest,
    missing?: string,
  ): Promise<DeviceAnswer> {
    const answer = await askDevice(device, {
      ...request,
      headers: { authorization: `Bearer ${token}` },
    });
    if (answer.status >= 200 && answer.status < 300) return answer;
    throw toToolError(answer, missing);
  }

  function parse<Data extends z.ZodType>(answer: DeviceAnswer, schema: Data) {
    // A camera's state holds a token that shows its picture without a login.
    const parsed = schema.safeParse(hideSecrets(jsonOf(answer)));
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
    getText: async (path, missing) =>
      hideUrlTokens(textOf(await send({ path, effect: "read" }, missing))),
    render: async (path, body) =>
      hideUrlTokens(
        textOf(await send({ path, method: "POST", body, effect: "read" })),
      ),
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
