# Notifications log sketch

[UPT-358](https://linear.app/uptonm/issue/UPT-358/notifications-page-looks-as-good-as-tasks)

| View                | Desktop, 1440 × 900           | Phone, 390 × 844          |
| ------------------- | ----------------------------- | ------------------------- |
| Notification log    | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Failed-entry detail | [Desktop](desktop-detail.png) | [Phone](phone-detail.png) |

From the repository root, run `bun packages/design-kit/docs/sketches/notifications/serve.ts` and open http://127.0.0.1:4358/.

The log contains 23 fictional events over three days, including two failed deliveries. Filter by reason or outcome, or search by title, reason, or sender. Select an entry to open its exact sample message, device trace, sound decision, and sample source request. The phone shows shortened titles in the log and complete titles in the detail.

**Devices & sound** opens a dialog on desktop and a page on phone. **Send a test** shows a simulated result for each enabled device. **Repair** demonstrates re-registering a device. Visit `/empty` to try the first-device flow. All data and actions are local to the sketch.
