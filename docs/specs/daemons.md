# Daemons

## One identity per machine

The owner can enroll the scoped sign-in used by `agent-tools serve` as a daemon. Its ID stays the same across restarts and upgrades. The owner sets the most it can offer. Each heartbeat names what the daemon currently offers, its CLI release and its build of `serve`. A declaration that goes beyond enrollment fails as a whole. After three minutes without an accepted heartbeat the daemon is offline.

| Capability | What travels through the daemon |
| --- | --- |
| `queue-worker` | The queue's T3 calls, with sealed arguments. The daemon builds the MCP request. The hosted app checks the method, tool and exact sealed arguments, adds the T3 sign-in and sends it to the existing T3 Connect endpoint. |
| `home-services` | Local connectors, including their status, setup, sign-in and API calls. |
| `usage` | Cached T3 limits and usage history. |
| `host-operations` | Reserved. There are no operations or grants for it here. |

The hosted app and daemon check the capability for each request. They use the existing encrypted, replay-protected tunnel. A daemon cannot call tools with its service sign-in. The agent's permissions, approvals, queue reservations, power checks and cordons still apply. The daemon never gets a T3 bearer or reads queue prompts. The owner's other T3 clients keep using the hosted relay.

## Enrollment and rollback

Only the owner can manage daemons. The management interface takes a JSON body at `POST /api/daemons` with the owner's own CLI sign-in. Use a separate scoped service sign-in on the target machine. Running plain `agent-tools serve` scopes that sign-in permanently. Only Mike signs in and supplies credentials.

1. For the existing Home Connection, use its selected sign-in ID. Send `{"action":"enroll","id":"<service sign-in UUID>","allowed":["queue-worker","home-services","usage"]}`. Enrollment switches the default queue route and Home Connection together. Until the daemon is ready, calls wait or fail. Include each capability needed there.
2. For an additional linked worker, use its own scoped sign-in, allow `queue-worker` and include `peer` with the exact T3 `environment` ID and a `tunnel` containing the existing HTTPS `address`, `accessId` and `accessSecret`. The owner manages that tunnel separately. Access must guard it and plain `serve` must answer behind it before enrollment. Only calls addressed to that environment use the peer. A peer cannot take over the home services.
3. Restart the service with `agent-tools serve --capabilities queue-worker,home-services,usage` or a comma-separated subset within enrollment. Use `--capabilities queue-worker` on a linked worker. It reports every minute and checks in again before running a request. Send `{"action":"list"}` to check the IDs, allowed and declared capabilities, last heartbeat, release and whether the build differs. To update, use the existing `agent-tools upgrade` procedure for the service installation. Under systemd the service drains and restarts when the binary changes. Otherwise restart it by hand.
4. To roll back before revoking, send `{"action":"restore-legacy","id":"<service sign-in UUID>"}` and restart plain `serve` for Home Connection. The separate hosted T3 path works again. No automatic fallback occurs on a timeout, a missing capability or revocation.
5. To revoke, send `{"action":"revoke","id":"<service sign-in UUID>"}`. This also signs out that service identity permanently. New requests and late tunnel replies are refused. Work already dispatched to T3 or a device may have taken effect.

## Integration order

- Keep the Home Connection reads in UPT-457 and the pages in UPT-387 and UPT-388 on the existing connector and tunnel status until the owner verifies both paths. They can then display the daemon's last report alongside the existing round-trip check.
- UPT-391 and UPT-392 can use the registry on Machines after enrollment. Match by sign-in ID and exact T3 environment, never a display name.
- Keep UPT-405, UPT-406, UPT-407, UPT-412 and UPT-416 responsible for MacBook registration, power and availability. Verify these before enrolling that linked worker. A heartbeat cannot make it eligible.
- UPT-403 and UPT-404 enforce cordons for scheduled work before dispatch. Enrollment cannot bypass them.
- UPT-400 and UPT-413 own host tools and temporary grants. A declaration alone never authorizes host access.
