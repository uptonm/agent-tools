import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://raw.githubusercontent.com/cloudflare/api-schemas/194ec6f335455631b89ae8d33a1ceb991831076b/openapi.json",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
  safe: [
    {
      method: "GET",
      path: "/accounts/{account_id}/storage/kv/namespaces/{namespace_id}/keys",
      reason: "Lists key names, not their values.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/storage/kv/namespaces/{namespace_id}/metadata/{key_name}",
      reason: "Reads a key's metadata, not its value.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/tags/keys",
      reason: "Tag names, not secrets.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/tags/summary",
      reason: "A count of tags, not a key.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/secrets_store/quota",
      reason: "How many secrets there are, not their values.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/secrets_store/stores",
      reason: "Lists stores, not the secrets in them.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/secrets_store/stores/{store_id}",
      reason: "A store's name, not a secret.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/workflows/concurrency",
      reason: "Concurrency limits, not a key.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/workflows/concurrency/{key_id}",
      reason: "One concurrency limit, not a key.",
    },
    {
      method: "GET",
      path: "/billing/rate_plans/{public_key}",
      reason: "A public plan id, not a secret.",
    },
    {
      method: "GET",
      path: "/zones/{zone_id}/leaked-credential-checks",
      reason: "Whether the check is on, not a credential.",
    },
    {
      method: "GET",
      path: "/zones/{zone_id}/leaked-credential-checks/detections",
      reason: "Where the check looks, not a credential.",
    },
    {
      method: "GET",
      path: "/zones/{zone_id}/leaked-credential-checks/detections/{detection_id}",
      reason: "One detection place, not a credential.",
    },
  ],
};
