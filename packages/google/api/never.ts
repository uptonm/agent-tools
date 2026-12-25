import type { ApiConfig } from "@agent-tools/internal/api";

/** These five documents have no sign-in calls and no Agent Tools app keys. */
export const never: ApiConfig["never"] = () => undefined;
