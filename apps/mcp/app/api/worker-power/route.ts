import { z } from "zod";
import { signedInAt, signedOut } from "../../../auth/caller";
import { savePowerReport } from "../../../db/cordons";
import { lookSoon } from "../../../queue/look";

const availability = z.strictObject({ available: z.boolean() });

export async function POST(request: Request): Promise<Response> {
  const helper = await signedInAt("POST /api/worker-power", request);
  if (helper instanceof Response) return helper;
  const report = availability.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!report.success) return new Response(null, { status: 400 });
  const changed = await savePowerReport(helper, report.data.available);
  if (changed === undefined) return signedOut();
  if (changed) lookSoon(helper.userId);
  return new Response(null, { status: 204 });
}
