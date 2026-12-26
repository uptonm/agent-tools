import type { ApiConfig } from "@agent-tools/internal/api";

export const never: ApiConfig["never"] = ({ path }) =>
  path.startsWith("/api/push/")
    ? "An inbound monitor credential would let the caller write monitoring history."
    : undefined;
