import type { ApiCall, ApiConnector } from "@agent-tools/internal/api";
import { OPTIONAL_SCOPES, TOOL_SCOPES } from "../scopes";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { own } from "./own";
import { secretField } from "./secrets";
import { sendFor } from "./send";

const file = saved as {
  calls: ApiConnector["calls"];
  leftOut: ApiConnector["leftOut"];
};

function nameTheChange(call: ApiCall): ApiCall {
  if (call.effect === "read") return call;
  if (call.path.endsWith("/pay-per-crawl/terms/signature"))
    return { ...call, careful: "Can cost money, accepts terms" };
  if (
    call.group === "cloudflare/money" ||
    call.group === "cloudflare/buying-domains"
  )
    return { ...call, careful: "Can cost money" };
  if (call.group === "cloudflare/people")
    return { ...call, careful: "Changes who gets in" };
  if (
    call.group === "cloudflare/protection" ||
    (call.group === "cloudflare/certificates" &&
      call.path.includes("/certificate_pack/"))
  )
    return { ...call, careful: "Changes protection" };
  if (call.method === "DELETE" && call.careful === "Makes a key")
    return { ...call, careful: "Revokes a key" };
  return call;
}

function markBodyInputs(call: ApiCall): ApiCall {
  const inputs = call.inputs.map((input) =>
    input.at === "body" &&
    !input.secret &&
    !input.whole &&
    config.bodySecret?.(call, input.wireName ?? input.name)
      ? { ...input, secret: true }
      : input,
  );
  return { ...call, inputs };
}

export const api: ApiConnector = {
  calls: file.calls.map((call) => nameTheChange(markBodyInputs(call))),
  leftOut: file.leftOut,
  config,
  update: description.update,
  scopes: [...Object.keys(TOOL_SCOPES), ...Object.keys(OPTIONAL_SCOPES)],
  send: sendFor(file.calls),
  own,
  secretField,
};
