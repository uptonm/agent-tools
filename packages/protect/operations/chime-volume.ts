import { type Plan, ToolError } from "@agent-tools/internal";
import { needKey, type ProtectClient } from "../client";
import { ringsSchema } from "../official";
import { findOne } from "./find-one";

interface NewVolume {
  chime: string;
  volume: number;
  doorbell?: string | undefined;
}

/** A chime has a volume for each of its doorbells. */
export async function planChimeVolume(
  client: ProtectClient,
  { chime: ref, volume, doorbell }: NewVolume,
): Promise<Plan> {
  const official = needKey(client, "set a chime's volume");
  // From the same API that takes the change, so nothing in it is unknown there.
  const [allChimes, allCameras] = await Promise.all([
    official.list("chimes"),
    official.list("cameras"),
  ]);
  const chime = findOne("chime", allChimes, ref, { exactly: true });
  const rings = ringsSchema.safeParse(chime).data?.ringSettings ?? [];
  const only =
    doorbell && findOne("camera", allCameras, doorbell, { exactly: true }).id;
  const isMeant = ({ cameraId }: { cameraId: string }) =>
    !only || cameraId === only;
  const meant = rings.filter(isMeant);
  if (meant.length === 0) {
    throw new ToolError(
      "not_found",
      only
        ? `${chime.name} doesn't ring for ${doorbell}.`
        : `${chime.name} doesn't ring for any doorbell.`,
    );
  }
  const nameOf = (id: string) =>
    allCameras.find((each) => each.id === id)?.name ?? id;
  const changes = meant.map(
    (ring) =>
      `When ${nameOf(ring.cameraId)} rings: ${ring.volume}% becomes ${volume}%`,
  );
  return {
    description: [
      `The volume of ${chime.name}.`,
      ...changes,
      ...(volume === 0 ? ["Nobody hears the doorbell from it then."] : []),
    ].join("\n"),
    async apply() {
      // Protect replaces the whole list, so the others go back as they are.
      await official.setRings(
        chime.id,
        rings.map((ring) => (isMeant(ring) ? { ...ring, volume } : ring)),
      );
      return {
        chime: chime.name,
        doorbells: meant.map(({ cameraId }) => nameOf(cameraId)),
        volume,
      };
    },
  };
}
