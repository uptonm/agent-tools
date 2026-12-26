# Usage sketch

[UPT-374](https://linear.app/uptonm/issue/UPT-374) · [UPT-342 plan limits](https://linear.app/uptonm/issue/UPT-342)

| View    | Viewport                  | Full page                      |
| ------- | ------------------------- | ------------------------------ |
| Desktop | [1440 × 900](desktop.png) | [1440 × 909](desktop-full.png) |
| Phone   | [390 × 844](phone.png)    | [390 × 1886](phone-full.png)   |

Usage uses the approved Tasks B shell. The 200px sidebar lists Usage under Activity and before Workspace. The 300px desktop rail holds plan limits and providers. Estimated cost, the daily chart, token totals and the breakdown share one surface with hairline dividers. On phones the sections stack below the Usage title, starting with plan limits. Usage is under More.

In this pass, the chart uses fine provider-colored outlines and light fills. Model rows are 36px on desktop, with the provider label beside the model where it fits. The nearest limit has a small amber chip and a lightly tinted window row. The guides run from each provider to its windows.

The plan snapshot shows the remaining share of each provider's tightest window. Each window shows the percent used, the reset time and a mark for how far through the window it is. Banked resets and reset credits appear where supplied. The 7- and 30-day ranges change the cost, sessions, chart, tokens and breakdown. Plan limits show the same current snapshot. Provider and model rows open their own pages. Model rows use the serving provider's mark, including Opus served by Claude Code, Cursor and Grok Build.

## Open the sketch

From the repository root, with dependencies installed, run `bun packages/design-kit/docs/sketches/usage/serve.ts`. Bun prints the local URL.

| Path                           | Sample                                                     |
| ------------------------------ | ---------------------------------------------------------- |
| `/`                            | Usage overview with the 30-day estimate                    |
| `/?days=7`                     | Overview for the last seven days                           |
| `/providers/cursor`            | Cursor usage across two fictitious machines on one plan    |
| `/models/grok/claude-opus-5-5` | Opus served by Grok Build                                  |
| `/providers/antigravity`       | Enable entry point for a provider without usage collection |

This is a sketch for image approval. All values shown are fictitious, including the $5,872.43 estimate and 4.6% unpriced share. Models and days reconcile to the same cost and token totals.

UPT-342 supplies the cached plan snapshot, including provider windows, used or remaining percentages, reset times and reset credits when reported. The date-filtered estimate, unpriced share, sessions, daily and per-model spend, token counts, cache savings and per-machine usage would require a separate usage-history source.

Provider marks come from [Lobe Icons](https://github.com/lobehub/lobe-icons), version 1.107.0 of its static SVG package. See the [license](marks/LICENSE).

Checked in Chromium at 320, 390, 768, 820, 1061 and 1440 CSS pixels. The viewport and full-page captures were generated in Chromium. Checked horizontal overflow, scroll boundaries, date filtering, Model/Day pagination, provider and model detail navigation, and Enable entry points.
