import {
  defineTool,
  fileInput,
  isUnnamedName,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { checkProfileAgent, saveAgentProfile } from "../db/agent-profiles";
import {
  MAX_PICTURE,
  pictureAddress,
  pictureData,
  remotePicture,
} from "./picture";

const input = z.strictObject({
  name: z
    .string()
    .max(40)
    .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u)
    .refine(
      (s) => s === s.trim() && !isUnnamedName(s),
      "Choose a display name without surrounding spaces. Unnamed is reserved.",
    )
    .optional()
    .describe("Display name, 1–40 characters. This does not rename a sign-in."),
  pictureUrl: z
    .string()
    .min(1)
    .max(2048)
    .optional()
    .describe("Direct public HTTPS image URL. Do not include credentials."),
  file: fileInput()
    .min(1)
    .max(Math.ceil(MAX_PICTURE / 3) * 4)
    .optional()
    .describe(
      "Image as base64 without a data URL prefix. Use this instead of pictureUrl for an upload.",
    ),
});

async function check(
  { name, pictureUrl, file }: z.output<typeof input>,
  { userId, calledBy }: ToolContext,
) {
  if (!calledBy || !("agentId" in calledBy)) {
    throw new ToolError(
      "not_allowed",
      "Only an agent can update its own profile.",
    );
  }
  if ((!name && !pictureUrl && !file) || (file && pictureUrl)) {
    throw new ToolError(
      "invalid_input",
      "Supply a name, one picture source, or both a name and one picture source.",
    );
  }
  const agent = { userId, agentId: calledBy.agentId };
  await checkProfileAgent(agent);
  const url = pictureUrl ? pictureAddress(pictureUrl) : undefined;
  const uploaded = file
    ? await pictureData(Buffer.from(file, "base64"))
    : undefined;
  return { agent, url, uploaded };
}

export const updateProfile = defineTool({
  name: "self_update_profile",
  startsOff: true,
  title: "Edit its own display name or picture",
  description:
    "Update your own display profile across Agent Tools. Supply name, pictureUrl or file, or a name and one picture. The image must be a PNG, JPEG or WebP up to 256 KiB and 4,194,304 pixels. It is saved as a 128px square. URLs need public IPv4 and no redirects. Omitted fields stay unchanged. Your sign-in and permissions never change. Needs confirm: true.",
  effect: "destructive",
  careful: "Changes displayed identity",
  input,
  privateInputs: ["name", "file"],
  secretInputs: ["pictureUrl"],
  action: () => "change the calling agent's own profile",
  async preview(values, context) {
    const { url, uploaded } = await check(values, context);
    return [
      values.name && `Display name: ${values.name}`,
      url && `Fetch the picture once from ${url.hostname} after approval.`,
      uploaded && "Use the attached picture.",
      (uploaded || url) && "Save a 128px square copy.",
      "Sign-in and permissions stay the same.",
    ]
      .filter(Boolean)
      .join("\n");
  },
  async run(values, context) {
    const { agent, url, uploaded } = await check(values, context);
    const picture = url
      ? await pictureData(await remotePicture(url.href))
      : uploaded;
    await saveAgentProfile(agent, {
      ...(values.name && { displayName: values.name }),
      ...(picture && { picture }),
    });
    return { updated: true };
  },
});
