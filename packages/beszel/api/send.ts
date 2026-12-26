import { ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendLocalApi } from "@agent-tools/internal/home-api-sender";
import { z } from "zod";
import generated from "./calls.json";

const containerInfo = z.object({
  Id: z.string().optional(),
  Name: z.string().optional(),
  Image: z.string().optional(),
  Created: z.string().optional(),
  RestartCount: z.number().optional(),
  State: z
    .object({
      Status: z.string(),
      Running: z.boolean(),
      Paused: z.boolean(),
      ExitCode: z.number(),
      StartedAt: z.string(),
      FinishedAt: z.string(),
    })
    .optional(),
});

export const send: ApiConnector["send"] = async (request, context) => {
  const { address, acceptSelfSigned, accessToken, email, password } =
    await context.keys.read(context.userId, "beszel");
  if (!address || (!accessToken && (!email || !password))) {
    throw new ToolError(
      "missing_key",
      "Sign in to Beszel on the Connectors page.",
    );
  }
  const signIn = accessToken ? { accessToken } : { email, password };
  const reply = await sendLocalApi(
    context.userId,
    "beszel",
    generated.calls as ApiConnector["calls"],
    request,
    { address, acceptSelfSigned, ...signIn },
    ...(accessToken ? [accessToken] : password ? [password] : []),
  );
  if (
    /^\/api\/beszel\/test-(?:heartbeat|notification)$/.test(request.path) &&
    (reply.response.ok || reply.response.status >= 400)
  ) {
    // Both endpoints use an error string that can include the full destination.
    // Return the outcome in its place, including when the HTTP status was 200.
    const result = z
      .object({ err: z.literal(false) })
      .safeParse(await reply.response.json().catch(() => undefined));
    const sent = reply.response.ok && result.success;
    return {
      ...reply,
      response: Response.json(
        { sent },
        {
          status: reply.response.ok
            ? sent
              ? 200
              : 400
            : reply.response.status,
        },
      ),
    };
  }
  if (request.path !== "/api/beszel/containers/info" || !reply.response.ok) {
    return reply;
  }
  // Beszel returns Docker's inspect data as a string. Even with Env removed,
  // arguments, labels and other configuration can hold arbitrary credentials.
  const envelope = z
    .object({ info: z.string() })
    .safeParse(await reply.response.json().catch(() => undefined));
  let info: unknown;
  try {
    if (envelope.success) info = JSON.parse(envelope.data.info);
  } catch {
    // An older agent may return an unavailable or unrecognisable report.
  }
  const safe = containerInfo.safeParse(info);
  return {
    ...reply,
    response: Response.json(
      safe.success
        ? { container: safe.data }
        : { message: "Container details were unavailable." },
    ),
  };
};
