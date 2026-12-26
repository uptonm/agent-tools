import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendHomeApiRequest } from "@agent-tools/internal/home-api-sender";
import { z } from "zod";
import { fields } from "../connect";
import { explainFault, isSonosService, readAnswer, soapRequest } from "../soap";

const argumentsOf = z.record(
  z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/),
  z.union([z.string(), z.number(), z.boolean()]),
);

export const send: ApiConnector["send"] = async (
  { method, path, query, body },
  context,
) => {
  const [, service, action] =
    /^\/soap\/([A-Za-z][A-Za-z0-9]*)\/([A-Za-z][A-Za-z0-9]*)$/.exec(path) ?? [];
  const speaker = query.get("speaker")?.trim();
  if (
    method !== "POST" ||
    !service ||
    !action ||
    !isSonosService(service) ||
    !speaker
  ) {
    throw new ToolError(
      "invalid_input",
      "Choose a connected speaker by its name or ID.",
    );
  }
  const args = argumentsOf.parse(body ? JSON.parse(body) : {});
  const soap = soapRequest(service, action, args, false);
  const effect = action.startsWith("Get") ? "read" : "write";
  const { subnet } = await readFields("sonos", fields, context);
  const reply = await sendHomeApiRequest(
    context.userId,
    "sonos",
    {
      method: "POST",
      path: `/speaker/${Buffer.from(speaker).toString("base64url")}/${service}/${action}`,
      query: "",
      headers: { soapaction: soap.headers.soapaction },
      media: soap.headers["content-type"],
      body: soap.body,
      effect,
    },
    { subnet },
  );
  if (reply.status >= 300 && reply.status < 400) {
    throw new ToolError("upstream", "The speaker redirected the request.");
  }
  const text = reply.cut ? "" : Buffer.from(reply.body, "base64").toString();
  if (reply.status < 200 || reply.status >= 300) {
    const caution =
      effect === "write"
        ? " Check whether the change happened before trying again."
        : "";
    throw new ToolError(
      "upstream",
      `Sonos refused ${action}: ${explainFault(text)}.${caution}`,
    );
  }
  if (reply.cut) {
    return {
      response: Response.json({
        message: `The speaker's answer was cut after at least ${reply.bytes} bytes.`,
      }),
    };
  }
  const result = readAnswer(text, action);
  if (result === undefined)
    throw new ToolError(
      "upstream",
      "Sonos returned an unexpected SOAP answer.",
    );
  return { response: Response.json(result) };
};
