# Approvals sketch · UPT-351

[Desktop, 1440 × 900](desktop.png) · [Phone, 390 × 844](phone.png) · [Phone requests](phone-requests.png) · [Status update](desktop-update.png) · [Decided receipt](phone-decided.png) · [Task detail, desktop](desktop-task.png) · [Task detail, phone](phone-task.png)

From the repository root, run `bun packages/design-kit/docs/sketches/approvals/serve.ts` and open the address it prints. The optional argument sets the port. Open `/empty` and `/loading` for those states. The interactive sketch uses fixtures and resets its answers on reload. Return to the root path to start with the first request.

- **Desktop.** The decision sits in the main card. Requests sit on the darker surface beside it, grouped by what waits for the owner, what is in progress, and what has been decided. Each group shows its count and a short list. Show more reveals the rest. Updates stay visible below the scrolling groups. A row opens its approval page, where the full title is visible. The original question and task link opens a separate task detail page. The ring counts the waiting requests answered in this pass.
- **Phone.** The current decision opens first. Requests switches to the list and choosing a row returns to the decision. The main navigation stays at the bottom. Code starts wrapped and can scroll within its own block when wrapping is off.
- **Request content.** The agent supplies the concrete question, why it needs an answer, what will change, what can be undone, a recommendation with its reason, evidence, and what each option does. The example review includes a code diff of proposed test output. Tool calls retain their input, origin and expiration. Request-specific actions need to keep their current permission checks and effects when built.
- **Status updates.** Updates are read-only. They stay in Updates and never enter the waiting count or the auto-advance sequence.
- **After an answer.** The next waiting request opens automatically at both widths. A confirmation says what happened. View answer opens the Decided receipt with the exact answer and who gave it. The worker handoff carries the answer, the exact original question, and the task ID, title and full task text. In the sketch that handoff stays in browser state. The queue build needs to pass the same context on retry and after another worker takes over.

The sketch follows Tasks direction B on the `tasks-redesign` branch and [Mike’s Dec 25 feedback](https://linear.app/uptonm/issue/UPT-351/approvals-page-looks-as-good-as-tasks#comment-d75bc55c).
