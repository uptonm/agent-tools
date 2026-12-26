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
  headers: ["Cloudflare-Version"],
  writeGets: [
    {
      method: "GET",
      path: "/analytics/sql",
      reason: "Runs any SQL the caller sends.",
    },
    {
      method: "GET",
      path: "/accounts/{account_id}/analytics/sql",
      reason: "Runs any SQL the caller sends.",
    },
  ],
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
  readPosts: [
    {
      method: "POST",
      path: "/accounts/{account_id}/access/custom_pages/validate",
      reason: "Checks a template and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/load_balancers/monitors/{monitor_id}/preview",
      reason: "Shows a monitor result without saving it.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/load_balancers/pools/{pool_id}/preview",
      reason: "Shows a pool result without saving it.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/browser-extension/config/logs/extension-events/search",
      reason: "Searches logs.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/ai-gateway/gateways/{gateway_id}/policies/simulate",
      reason: "Tries a policy without applying it.",
    },
    {
      method: "POST",
      path: "/zones/{zone_id}/ssl/analyze",
      reason: "Reads a certificate.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/cloudforce-one/rules/structured/validate",
      reason: "Checks a rule and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/cloudforce-one/rules/validate",
      reason: "Checks a rule and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/d1/database/{database_id}/export",
      reason: "Exports SQL without changing the database.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/dlp/patterns/validate",
      reason: "Checks a pattern and changes nothing.",
    },
    {
      method: "POST",
      path: "/zones/{zone_id}/email/sending/subdomains/preview",
      reason: "Shows DNS that would be needed.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/flagship/apps/{app_id}/evaluate",
      reason: "Evaluates a flag without changing it.",
    },
    {
      method: "POST",
      path: "/{account_or_zone}/{account_or_zone_id}/logpush/ownership/validate",
      reason: "Checks ownership and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/addressing/prefixes/{prefix_id}/validate",
      reason: "Checks a prefix and changes nothing.",
    },
    {
      method: "POST",
      path: "/user/load_balancers/monitors/{monitor_id}/preview",
      reason: "Shows a monitor result without saving it.",
    },
    {
      method: "POST",
      path: "/user/load_balancers/pools/{pool_id}/preview",
      reason: "Shows a pool result without saving it.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/pcaps/ownership/validate",
      reason: "Checks bucket ownership and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/pay-per-crawl/zones_can_be_enabled/query",
      reason: "Reads a setting.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/logpush/ownership/validate",
      reason: "Checks ownership and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/cloudforce-one/v2/collections/{collection_id}/search",
      reason: "Searches a collection.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/cloudforce-one/v2/priority-intelligence/resolve",
      reason: "Resolves answers without saving them.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/cloudforce-one/v2/brand-protection/logo/search",
      reason: "Searches scanned images.",
    },
    {
      method: "POST",
      path: "/zones/{zone_id}/logpush/ownership/validate",
      reason: "Checks ownership and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/queues/{queue_id}/messages/preview",
      reason: "Shows messages without taking them.",
    },
    {
      method: "POST",
      path: "/radar/datasets/download",
      reason: "Gets a download address.",
    },
    {
      method: "POST",
      path: "/zones/{zone_id}/token_validation/rules/preview",
      reason: "Shows a rule result without saving it.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/data-security/posture/finding_types/validate",
      reason: "Checks a finding type and changes nothing.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/vectorize/indexes/{index_name}/query",
      reason: "Queries vectors.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/vectorize/v2/indexes/{index_name}/query",
      reason: "Queries vectors.",
    },
    {
      method: "POST",
      path: "/accounts/{account_id}/storage/kv/namespaces/{namespace_id}/bulk/get",
      reason: "Reads several keys.",
    },
  ],
};
