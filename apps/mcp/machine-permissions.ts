import { createHash } from "node:crypto";
import { agentMachineTools } from "@agent-tools/catalog/machine";
import {
  localSnapshotSchema,
  type Tool,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import type { OwnToolbox } from "./toolboxes";

const location = z.strictObject({
  invocation: z.uuid(),
  directory: z.string().min(1).max(4096),
  snapshot: localSnapshotSchema.optional(),
});

function split(raw: unknown) {
  const { invocation, directory, snapshot, ...input } = Object(raw);
  const place = location.safeParse({ invocation, directory, snapshot });
  if (!place.success) {
    throw new ToolError(
      "invalid_input",
      "This call needs its CLI invocation and working directory.",
    );
  }
  const { snapshot: captured, ...where } = place.data;
  return {
    place: { ...where, ...(captured !== undefined && { snapshot: captured }) },
    input,
  };
}

async function graphiteOutput(_name: string, raw: unknown) {
  const { snapshot } = split(raw).place;
  if (typeof snapshot !== "string") {
    throw new ToolError(
      "invalid_input",
      "The CLI couldn't capture Graphite output that can be shown in full.",
    );
  }
  return snapshot;
}

/** Use the same definition for validation and approvals. Execution stays in the CLI. */
function permissionFor(tool: Tool): Tool {
  const actionOf = (raw: unknown) =>
    tool.actionOf?.(split(raw).input) ?? tool.title ?? tool.description;
  return {
    ...tool,
    actionOf,
    check(raw) {
      const { place, input } = split(raw);
      if (
        !tool.approvesLocalOutput &&
        !tool.localChangePreview &&
        place.snapshot !== undefined
      ) {
        throw new ToolError(
          "invalid_input",
          "This tool doesn't take captured output.",
        );
      }
      tool.check(input);
    },
    clean(raw) {
      const { place, input } = split(raw);
      return { ...tool.clean(input), ...place };
    },
    describe: async (raw) => {
      const { place } = split(raw);
      const where = `Working directory on the calling machine: ${place.directory}`;
      if (!tool.localChangePreview)
        return { action: actionOf(raw), preview: where };
      if (typeof place.snapshot !== "string" || !place.snapshot.trim()) {
        const submits = Object.hasOwn(
          tool.inputSchema.properties ?? {},
          "targetTrunk",
        );
        throw new ToolError(
          "invalid_input",
          submits
            ? "The CLI couldn't verify the Graphite submission. If the remote trunk could not be resolved, ask again with an explicit remote target trunk."
            : "The CLI couldn't verify the Graphite branches and revisions this call would change.",
        );
      }
      return {
        action: actionOf(raw),
        preview: `${where}\n\n${place.snapshot}`,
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
        ...(tool.localChangePreview &&
          typeof place.snapshot === "string" && {
            approvedPlan: createHash("sha256")
              .update(place.snapshot)
              .digest("hex"),
          }),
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
    answerToShow: graphiteOutput,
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
