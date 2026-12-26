import type { ApiConnector } from "@agent-tools/internal/api";
import { vercelAccess, vercelUrl } from "./access";

export const send: ApiConnector["send"] = async (request, context) => {
  const access = await vercelAccess(context);
  const response = await fetch(
    vercelUrl(request.path, request.query, access.team),
    {
      method: request.method,
      headers: {
        ...request.headers,
        authorization: `Bearer ${access.token}`,
        ...(request.media &&
          request.body !== undefined && { "content-type": request.media }),
      },
      ...(request.body !== undefined && { body: request.body }),
      redirect: "manual",
      signal: AbortSignal.timeout(
        request.method === "GET" || request.method === "HEAD" ? 15_000 : 30_000,
      ),
    },
  );
  return { response, secrets: access.secrets };
};
