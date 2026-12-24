/** What was found about the lock in front of the box. */

export const UNGUARDED =
  "Cloudflare Access isn't protecting this address: a request without the service token got through. Add the Access application first, as in docs/setup.md.";

export const UNKNOWN_GUARD =
  "Something refused a request without the service token, but it doesn't look like Cloudflare Access, so the token wasn't sent there. Check the address. If it's right, turn off \"401 Response for Service Auth policies\" in the Access application, and any bot protection for this address.";
