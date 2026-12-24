import { ToolError } from "@agent-tools/internal";
import type { AssistantClient } from "../client";
import { isPassword, listStates } from "./states";

/**
 * What a template comes to. Refuses one that looked at a password. Taking the
 * password out of the answer wouldn't be enough: a template can turn it around,
 * encode it, or give one letter at a time.
 */
export async function renderTemplate(
  client: AssistantClient,
  template: string,
): Promise<string> {
  const passwords = (await listStates(client)).filter(isPassword);
  if (passwords.length === 0) {
    return client.render("/api/template", { template });
  }
  const { text, hasRead } = await client.renderOpenly(template);
  const seen = passwords.filter(({ entity_id }) => hasRead(entity_id));
  if (seen.length === 0) return text;
  const names = seen.map(({ entity_id }) => entity_id).join(", ");
  throw new ToolError(
    "not_allowed",
    `That template looks at ${names}, which can hold a password, so its answer isn't shown. Name the entities it needs, instead of going through all of them.`,
  );
}
