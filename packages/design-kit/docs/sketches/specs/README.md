# Specs design directions

[UPT-353](https://linear.app/uptonm/issue/UPT-353/specs-page-looks-as-good-as-tasks)

## Handbook

**Bet.** A topical reference makes it easy to find what the system does today, even when you don't know the file name.

**Risk.** A proposal can go unnoticed if readers always jump to the same area.

## Timeline

**Bet.** A dated stream makes it easy to catch up after code changes and follow them back to the current spec.

**Risk.** Recent activity gets more attention than stable reference material.

Both use 18 sample specs across six topics. The default branch is the source for the reader. Public specs live in GitHub and private artifacts live separately in R2. The examples and decisions are simulated. Review shows the diff and its impact before enabling Accept. A decision advances to the next proposal and the read confirmation starts over.

Run `bun packages/design-kit/docs/sketches/specs/serve.ts` from the repo root and open the printed address. The header switches directions. Open Queue to read the spec and follow its proposed change, or open the proposed change directly in Timeline.

| Direction        | Home                              | Reader                             | Review                              |
| ---------------- | --------------------------------- | ---------------------------------- | ----------------------------------- |
| Handbook desktop | [Home](handbook-desktop-home.png) | [Queue](handbook-desktop-read.png) | [Diff](handbook-desktop-review.png) |
| Handbook phone   | [Home](handbook-phone-home.png)   | [Queue](handbook-phone-read.png)   | [Diff](handbook-phone-review.png)   |
| Timeline desktop | [Home](timeline-desktop-home.png) | [Queue](timeline-desktop-read.png) | [Diff](timeline-desktop-review.png) |
| Timeline phone   | [Home](timeline-phone-home.png)   | [Queue](timeline-phone-read.png)   | [Diff](timeline-phone-review.png)   |
