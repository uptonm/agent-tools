import { agentMachineTools } from "@agent-tools/catalog/machine";
import { type Tool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { OwnToolbox } from "./toolboxes";

const location = z.strictObject({
  invocation: z.uuid(),
  directory: z.string().min(1).max(4096),
});

function split(raw: unknown) {
  const { invocation, directory, ...input } = Object(raw);
  const place = location.safeParse({ invocation, directory });
  if (!place.success) {
    throw new ToolError(
      "invalid_input",
      "This call needs its CLI invocation and working directory.",
    );
  }
  return { place: place.data, input };
}

/** Use the same definition for validation and approvals. Execution stays in the CLI. */
function permissionFor(tool: Tool): Tool {
  const actionOf = (raw: unknown) =>
    tool.actionOf?.(split(raw).input) ?? tool.title ?? tool.description;
  return {
    ...tool,
    actionOf,
    check(raw) {
      tool.check(split(raw).input);
    },
    clean(raw) {
      const { place, input } = split(raw);
      return { ...tool.clean(input), ...place };
    },
    describe: async (raw) => {
      const { place } = split(raw);
      return {
        action: actionOf(raw),
        preview: `Working directory on the calling machine: ${place.directory}`,
      };
    },
    async run(raw, context) {
      if (!context.calledBy || !("onMachine" in context.calledBy)) {
        throw new ToolError(
          "not_allowed",
          "Use an agent's CLI sign-in to run this tool.",
        );
      }
      const { place, input } = split(raw);
      tool.check(input);
      return {
        invocation: place.invocation,
        details: false,
        message: "The CLI can now run this call on the machine that asked.",
      };
    },
  };
}

const permissionTools = agentMachineTools.map(permissionFor);

export const machineToolboxes: readonly OwnToolbox[] = [
  {
    service: "graphite",
    label: "Graphite",
    about: "Graphite stacks and pull requests in the calling CLI's repository",
    icon: "branch",
    readsShow: "branches, changes and pull requests on the calling machine",
    writesChange:
      "local repositories, pull requests and the Graphite installation",
    access: "off",
    tools: permissionTools.filter(({ name }) => name.startsWith("graphite_")),
  },
  {
    service: "tts",
    label: "Text to speech",
    about: "speech synthesis and voices on the machine running the CLI",
    icon: "message",
    writesChange:
      "local speech playback, audio streaming and speech engine data",
    access: "off",
    tools: permissionTools.filter(({ name }) => name.startsWith("tts_")),
  },
];
