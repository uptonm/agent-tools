import { Avatar } from "@agent-tools/design-kit";
import { AgentIcon } from "../design/worker-provider";

/** Uses the picture bytes as the source, so changed bytes change the URL. */
export function AgentPortrait({
  name,
  picture,
  origin,
  model,
  fallback,
  size = 18,
  decorative = true,
}: {
  name?: string | null | undefined;
  picture?: string | null | undefined;
  origin?: string | null | undefined;
  model?: string | null | undefined;
  fallback?: Parameters<typeof AgentIcon>[0]["fallback"];
  size?: number;
  decorative?: boolean;
}) {
  if (picture?.startsWith("data:image/webp;base64,")) {
    return (
      <span
        aria-hidden={decorative || undefined}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : (name ?? "Agent")}
        style={{
          display: "inline-flex",
          flexShrink: 0,
          verticalAlign: "middle",
        }}
      >
        <Avatar name={name ?? "Agent"} src={picture} size={size} square />
      </span>
    );
  }
  return (
    <AgentIcon origin={origin} model={model} fallback={fallback ?? "bot"} />
  );
}
