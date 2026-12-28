import { sharedArtifact } from "../../../../../../artifacts/shares";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{ id: string; token: string }>;
  },
) {
  const { id, token } = await params;
  const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Robots-Tag": "noindex, nofollow",
  };
  const artifact = await sharedArtifact(id, token).catch(() => undefined);
  if (!artifact)
    return new Response("Artifact unavailable.", { status: 404, headers });
  return new Response(Buffer.from(artifact.bytes), {
    headers: {
      ...headers,
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${artifact.name}"`,
    },
  });
}
