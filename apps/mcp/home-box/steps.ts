import {
  type Connector,
  type OAuthClient,
  type SignInStep,
  tokensSchema,
} from "@agent-tools/internal";
import type { RemoteSteps } from "../connect/steps";
import { markHomeBoxSeen } from "../db/home-box";
import { askHomeBox, openHomeBox } from "./request";

/**
 * The steps of a sign-in, run on the home box. Whoever refreshes holds up
 * everyone else who needs the same sign-in. So this makes sure first that the
 * box is there, and what it returns doesn't use the database.
 */
export async function stepsOnHomeBox(
  userId: string,
  { service, label }: Connector,
): Promise<RemoteSteps> {
  const about = { name: label, isRead: true };
  const box = await openHomeBox(userId);
  (await askHomeBox(box, { kind: "hello" }, about)).output();
  await markHomeBoxSeen(userId);

  const run = async (client: OAuthClient, step: SignInStep) => {
    const request = { kind: "sign-in", service, client, step } as const;
    return (await askHomeBox(box, request, about)).output();
  };
  const getTokens = async (client: OAuthClient, step: SignInStep) =>
    tokensSchema.parse(await run(client, step));
  return {
    exchange: (client, answer) =>
      getTokens(client, { name: "exchange", ...answer }),
    refresh: (client, refreshToken) =>
      getTokens(client, { name: "refresh", refreshToken }),
    async revoke(client, tokens) {
      await run(client, { name: "revoke", ...tokens });
    },
  };
}
