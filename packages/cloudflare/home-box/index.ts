/**
 * Setting up the home box's way in on Cloudflare: a service token, the Access
 * application that locks the address, a tunnel and its DNS record. Only the
 * hosted app's Home Connection page uses this. None of it is a tool, so no agent can
 * call it.
 */
export {
  type CloudflareClient,
  createCloudflareClient,
  ZERO_TRUST,
} from "../client";
export { build, type Note } from "./build";
export { type Keys, nameOf, newTag, type Setup } from "./names";
export { findPlace, pickHostname, USUAL_NAME } from "./place";
export { remove } from "./remove";
export { CALLBACK_PATH, setupSignIn } from "./sign-in";
