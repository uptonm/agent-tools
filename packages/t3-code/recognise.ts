import { makeSure, type Recognise } from "@agent-tools/internal";
import { z } from "zod";
import { originOf, tokenAddress } from "./address";
import { ask } from "./ask";

const aboutSchema = z.object({
  resource_name: z.literal("T3 Code"),
  resource: z.string(),
  authorization_servers: z.tuple([z.string()]),
});

/** T3 Code describes itself to anyone, and names the address that it was asked at. */
const isT3Code: Recognise = async ({ address }, signal) => {
  const origin = originOf(address);
  const { status, body } = await ask(
    `${origin}/.well-known/oauth-protected-resource/mcp`,
    { signal },
  );
  const { data } = aboutSchema.safeParse(body);
  return (
    status === 200 &&
    data?.resource === tokenAddress(address, "/mcp") &&
    data.authorization_servers[0] === origin
  );
};

/** Comes before the first request with anything secret. Finds a wrong address, not a server that pretends. */
export const makeSureItsT3Code = (address: string, signal: AbortSignal) =>
  makeSure({ label: "T3 Code", address }, isT3Code, signal);
