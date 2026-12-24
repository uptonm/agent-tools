import { PERMISSIONS } from "./permissions";

interface Addresses {
  home: string;
  created: string;
  connected: string;
}

/** Everything GitHub needs to make the App with one button. */
export function createManifest({ home, created, connected }: Addresses) {
  // Names are unique across GitHub, so `agent-tools` alone is taken.
  const suffix = crypto.randomUUID().slice(0, 6);
  return {
    name: `agent-tools-${suffix}`,
    url: home,
    // GitHub wants an address even for a webhook that is off.
    hook_attributes: { url: home, active: false },
    redirect_url: created,
    setup_url: connected,
    public: false,
    default_permissions: PERMISSIONS,
  };
}
