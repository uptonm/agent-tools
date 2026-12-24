import { type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";
import { callService, listServices } from "./services";
import { friendlyName, listStates } from "./states";

interface Target {
  /** `notify.mobile_app_phone` */
  readonly id: string;
  readonly name: string | null;
  /** Older ones are a service of their own, and newer ones an entity. */
  readonly kind: "service" | "entity";
}

/** Sends to the entities, so it's not a target itself. */
const SEND_TO_ENTITY = "send_message";

const serviceSchema = z.object({ name: z.string().optional() });

/** Everything that Home Assistant can send a message to. */
export async function listTargets(client: AssistantClient): Promise<Target[]> {
  const [domains, entities] = await Promise.all([
    listServices(client, "notify"),
    listStates(client, "notify"),
  ]);
  const services = domains.flatMap(({ services }) => Object.entries(services));
  return [
    ...services
      .filter(([name]) => name !== SEND_TO_ENTITY)
      .map(([name, about]) => ({
        id: `notify.${name}`,
        name: serviceSchema.safeParse(about).data?.name ?? null,
        kind: "service" as const,
      })),
    ...entities.map((entity) => ({
      id: entity.entity_id,
      name: friendlyName(entity) ?? null,
      kind: "entity" as const,
    })),
  ];
}

interface Notification {
  target: string;
  message: string;
  title?: string | undefined;
}

export async function planNotification(
  client: AssistantClient,
  { target: ref, message, title }: Notification,
): Promise<Plan> {
  const targets = await listTargets(client);
  const wanted = ref.toLowerCase();
  const byId = targets.filter(({ id }) => id === wanted);
  const matches =
    byId.length > 0
      ? byId
      : targets.filter(({ name }) => name?.toLowerCase() === wanted);
  const [target, ...others] = matches;
  if (!target) {
    throw new ToolError(
      "not_found",
      `Home Assistant can't send to "${ref}". assistant_list_notification_targets has what it can.`,
    );
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      `More than one target is called "${ref}": ${matches.map(({ id }) => id).join(", ")}. Use the ID.`,
    );
  }
  const { id, name, kind } = target;
  return {
    description: [
      `To ${name ? `${name} (${id})` : id}:`,
      ...(title ? [title] : []),
      message,
    ].join("\n"),
    async apply() {
      const text = { message, ...(title && { title }) };
      if (kind === "service") await callService(client, id, text);
      else {
        const data = { entity_id: id, ...text };
        await callService(client, `notify.${SEND_TO_ENTITY}`, data);
      }
      return { sentTo: id };
    },
  };
}
