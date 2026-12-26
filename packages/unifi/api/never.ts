import type { ApiConfig } from "@agent-tools/internal/api";

export const never: ApiConfig["never"] = ({ method, path }) => {
  if (/\/(login|oauth|authorize|api-keys?)(\/|$)/i.test(path)) {
    return "UniFi sign-in or an account key";
  }
  if (method === "POST" && /^\/v1\/sites\/[^/]+\/devices$/i.test(path)) {
    return "Adoption can reconfigure the network and requires an explicit device limit override input.";
  }
  if (
    method === "DELETE" &&
    /^\/v1\/sites\/[^/]+\/networks\/[^/]+$/i.test(path)
  ) {
    return "The official API cannot prove that no device, uplink or rule depends on this network.";
  }
  if (
    method === "POST" &&
    /^\/v1\/sites\/[^/]+\/wifi\/broadcasts$/i.test(path)
  ) {
    return "Creating a Wi-Fi broadcast can reconfigure existing access points that Home Connection may need.";
  }
  if (
    method === "DELETE" &&
    /^\/v1\/sites\/[^/]+\/hotspot\/vouchers$/i.test(path)
  ) {
    return "The voucher filter can contain a guest access code that this version cannot hide from approvals.";
  }
  if (
    method === "POST" &&
    /^\/v1\/sites\/[^/]+\/hotspot\/guests\/[^/]+\/personal-wifi-password$/i.test(
      path,
    )
  ) {
    return "Issuing a personal Wi-Fi password can also send it to the configured guest webhook.";
  }
};
