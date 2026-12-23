import type { Tool } from "@agent-tools/internal";
import { listMyIssuesTool } from "./tools/list-my-issues";

export const linearTools: readonly Tool[] = [listMyIssuesTool];
