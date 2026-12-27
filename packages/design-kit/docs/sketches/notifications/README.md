# Notifications log sketch

[UPT-358](https://linear.app/uptonm/issue/UPT-358/notifications-page-looks-as-good-as-tasks)

| View                    | Desktop, 1440 × 900                  | Phone, 390 × 844           |
| ----------------------- | ------------------------------------ | -------------------------- |
| Notification log        | [Desktop](desktop.png)               | [Phone](phone.png)         |
| Partial delivery detail | [Desktop](desktop-detail.png)        | [Phone](phone-detail.png)  |
| Devices and sound       | [Dialog](desktop-settings.png)       | [Page](phone-settings.png) |
| Any delivery failure    | [Filtered log](desktop-filtered.png) |                            |
| Empty log               | [Desktop](empty-desktop.png)         | [Phone](empty-phone.png)   |
| Loading                 | [Desktop](loading-desktop.png)       | [Phone](loading-phone.png) |

From the repository root, run `bun packages/design-kit/docs/sketches/notifications/serve.ts` and open http://127.0.0.1:4358/.

The log contains 23 fictional events over three days, including two partial deliveries and one complete failure. Filter by reason or outcome, or search by title, reason, or sender. Select an entry to see its sample message, device trace, sound decision, and source request. Titles wrap when the row needs more room.

**Devices & sound** opens a dialog on desktop and a page on phone. **Send a test** shows a simulated result for each enabled device. **Repair** demonstrates re-registering a device. Visit `/empty` for the first-device flow or `/loading` for the shared navigation skeleton. All data and actions are local to the sketch.

Akira's review rounds refined the delivery labels, sample senders, request context, and repair flow. The sketch follows Tasks B's flat card, base sidebar, compact rows, tinted labels, and right-aligned outcomes. The live sketch was checked at 1440, 390, and 320 px for horizontal overflow, clipped text, and clearance above the phone navigation.

A partial delivery reached some devices. A failed delivery reached none. The iPhone expiry affects the two latest entries and the simulated device test.

Provider marks come from [T3 Code for Claude Code](https://github.com/pingdotgg/t3code/tree/main/apps/mobile-nitro/src/features/modelPicker/icons), the [Codex desktop icon](https://github.com/backnotprop/orchestrator/tree/main/assets/providers), and the [Muse product mark](https://daringfireball.net/linked/2026/09/22/meta-muse-hische), used for Muse Code in this sketch.
