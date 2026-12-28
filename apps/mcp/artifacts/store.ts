import { createHash } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import {
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { z } from "zod";
import { appSetting, settings } from "../server/settings";

export const artifactName = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}\.(md|html)$/);
export const versionOf = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");

const maxBytes = 1024 * 1024;

function storage(userId: string) {
  if (userId !== settings().OWNER_USER_ID)
    throw new ToolError(
      "not_allowed",
      "This artifact store belongs to another owner.",
    );
  const account = appSetting("R2_ACCOUNT_ID");
  const accessKeyId = appSetting("R2_ACCESS_KEY_ID");
  const secretAccessKey = appSetting("R2_SECRET_ACCESS_KEY");
  const bucket = appSetting("R2_BUCKET");
  if (
    !account?.match(/^[a-f0-9]{32}$/) ||
    !accessKeyId ||
    !secretAccessKey ||
    bucket !== "agent-tools-artifacts"
  )
    throw new ToolError(
      "missing_key",
      "Private artifact storage is not configured.",
    );
  return {
    client: new S3Client({
      endpoint: `https://${account}.r2.cloudflarestorage.com`,
      region: "auto",
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    }),
    bucket,
    prefix: `artifacts/${userId}/`,
  };
}

export async function listArtifacts(userId: string, after?: string) {
  const { client, bucket, prefix } = storage(userId);
  try {
    const { Contents, NextContinuationToken } = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: after,
        MaxKeys: 20,
      }),
      { abortSignal: AbortSignal.timeout(6000) },
    );
    const objects = Contents ?? [];
    const artifacts = objects.flatMap(({ Key, Size, LastModified }) => {
      if (!Key?.startsWith(prefix)) return [];
      const name = artifactName.safeParse(Key.slice(prefix.length));
      return name.success
        ? [
            {
              name: name.data,
              bytes: Size,
              updatedAt: LastModified?.toISOString(),
            },
          ]
        : [];
    });
    return {
      artifacts,
      ...(NextContinuationToken && { next: NextContinuationToken }),
    };
  } catch {
    throw new ToolError("upstream", "Could not list private artifacts.");
  } finally {
    client.destroy();
  }
}

export async function getArtifact(userId: string, name: string) {
  const { client, bucket, prefix } = storage(userId);
  try {
    const { Body, ContentLength } = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: prefix + artifactName.parse(name),
      }),
      { abortSignal: AbortSignal.timeout(6000) },
    );
    if (!Body || ContentLength === undefined)
      throw new ToolError(
        "upstream",
        "Storage returned an incomplete artifact.",
      );
    if (ContentLength > maxBytes)
      throw new ToolError("invalid_input", "The artifact exceeds 1 MiB.");
    const bytes = await Body.transformToByteArray();
    if (bytes.length !== ContentLength)
      throw new ToolError(
        "upstream",
        "Storage returned an incomplete artifact.",
      );
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    return { name, bytes, text, version: versionOf(bytes) };
  } catch (error) {
    if (error instanceof ToolError) throw error;
    if (Object(error).$metadata?.httpStatusCode === 404)
      throw new ToolError("not_found", "No artifact has that name.");
    throw new ToolError(
      "upstream",
      "Could not read the private artifact as UTF-8.",
    );
  } finally {
    client.destroy();
  }
}
