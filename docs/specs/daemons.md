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
5. To revoke, send `{"action":"revoke","id":"<service sign-in UUID>"}`. This also signs out that service identity permanently. New requests and late tunnel replies are refused. Revoking a restored peer also blocks direct hosted T3 calls for that environment. An active replacement enrollment takes precedence over revoked identities. Work already dispatched to T3 or a device may have taken effect.

## Integration order

- Keep the Home Connection reads in UPT-457 and the pages in UPT-387 and UPT-388 on the existing connector and tunnel status until the owner verifies both paths. They can then display the daemon's last report alongside the existing round-trip check.
- UPT-391 and UPT-392 can use the registry on Machines after enrollment. Match by sign-in ID and exact T3 environment, never a display name.
- Keep UPT-405, UPT-406, UPT-407, UPT-412 and UPT-416 responsible for MacBook registration, power and availability. Verify these before enrolling that linked worker. A heartbeat cannot make it eligible.
- UPT-403 enforces cordons for Agent Tools scheduled and event runs before dispatch, after UPT-113 provides those runs. Enrollment cannot bypass it. T3 Code scheduled tasks are not used, and UPT-404 is moot.
- UPT-400 and UPT-413 own host tools and temporary grants. A declaration alone never authorizes host access.

## Two-machine cutover (UPT-469)

This is a proposed procedure. Wait for Mike to approve the window and work on the machines. Only Mike signs in, handles keys and makes enrollment changes. Keep the hosted T3 endpoint, queue registrations, power helper, usage socket and existing access policies. No host operations are needed.

1. Record the current service commands and versions locally, the selected Home Connection identity, both exact T3 environments and their existing cordons. Confirm Boris is the primary and the selected home machine. Check a fresh usage sample, a read from each connected local service and successful queue pickup. Confirm the MacBook has its own scoped service identity and working Access tunnel, a registered worker and fresh power reports. Stop if any prerequisite is missing.
2. Start with the docked MacBook while Boris stays on the original path. Drain it and wait for **Drained** and zero running threads. Stop on timeout. Have Mike enroll the peer as above. Start its queue-only service and check the exact environment, declared capability, current build and fresh heartbeat. Clear only the migration cordon. Verify an approved queue run starts on that environment, including a matching daemon relay request and T3 thread. A heartbeat alone proves no dispatch.
3. While still connected and awake, disconnect power. Verify the unavailable report blocks starts and requests checkpoints. Check the saved work and that Boris can still pick up eligible tasks. Restore power and verify pickup resumes without clearing any manual cordon. Test a manual drain separately and verify it persists across redocking. Loss of contact alone expires availability after 45 seconds and cannot prove a checkpoint. See [MacBook power helper](starting-work.md#macbook-power-helper).
4. Drain Boris before changing its service. Keep the MacBook available. Propose a five-minute interruption budget starting at enrollment for local services, usage and default T3 calls (including discovery). Prepare the original command before starting. Have Mike enroll Boris and start the three-capability service. Check the registry, authenticated Home Connection status, the same local reads and fresh usage limits and history. Start rollback on any failure or if verification is incomplete after two minutes. Reserve the remaining three minutes for recovery. If recovery overruns, notify Mike immediately and keep affected workers cordoned.
5. After successful checks, restore the prior cordon state and verify a real queue start on Boris. Compare pickup and occupied places with the baseline. For each machine record times, environment, run and thread references, checkpoint result and service interruption duration privately. Check for duplicate or stranded starts. Do not copy prompts, secrets or home addresses into evidence.
6. Unless Mike waives the rehearsal, repeat the drains one machine at a time and have Mike restore each legacy route. For Boris restart plain `serve` and repeat the service and queue checks within the same approved recovery budget. An explicitly restored peer uses hosted T3 directly for its exact environment even while Boris is enrolled. Verify that path with a queue start before re-enrolling. Repeat the cutover checks after re-enrollment. Keep both original configurations until Mike verifies the result. Never use revocation as rollback.
