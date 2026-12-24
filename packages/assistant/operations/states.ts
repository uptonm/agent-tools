import { z } from "zod";

export const stateSchema = z.looseObject({
  entity_id: z.string(),
  state: z.string(),
  attributes: z.record(z.string(), z.unknown()).default({}),
});
export type State = z.output<typeof stateSchema>;
