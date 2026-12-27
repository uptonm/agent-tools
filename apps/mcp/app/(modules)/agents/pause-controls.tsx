import { StatusIndicator } from "@agent-tools/design-kit";
import { SubmitButton } from "../../../design/submit-button";
import { setPause } from "./actions";
import type { Agent } from "./permissions";

export function AgentState({
  agent,
  allPaused,
}: {
  agent: Agent;
  allPaused: boolean;
}) {
  if (agent.pausedAt)
    return (
      <StatusIndicator hollow>
        {allPaused ? "Individually paused" : "Paused"}
      </StatusIndicator>
    );
  if (allPaused)
    return <StatusIndicator hollow>Paused with all agents</StatusIndicator>;
  return <StatusIndicator>Active</StatusIndicator>;
}

export function IndividualPause({ agent }: { agent: Agent }) {
  const paused = !!agent.pausedAt;
  return (
    <form action={setPause}>
      <input type="hidden" name="id" value={agent.id} />
      <input type="hidden" name="pause" value={paused ? "resume" : "pause"} />
      <SubmitButton
        size="sm"
        icon={paused ? "play" : "pause"}
        working={paused ? "Resuming…" : "Pausing…"}
      >
        {paused ? "Resume agent" : "Pause agent"}
      </SubmitButton>
    </form>
  );
}
