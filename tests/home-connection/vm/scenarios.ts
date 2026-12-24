import { agent } from "./scenarios/agent";
import { byHand } from "./scenarios/by-hand";
import { fresh } from "./scenarios/fresh";
import { halfway } from "./scenarios/halfway";
import { hostile } from "./scenarios/hostile";
import { reboot } from "./scenarios/reboot";
import { repair } from "./scenarios/repair";
import type { World } from "./world";

export const SCENARIOS: Record<string, (world: World) => Promise<void>> = {
  fresh,
  repair,
  reboot,
  "by-hand": byHand,
  halfway,
  hostile,
  agent,
};
