# Usage sketch

[UPT-374](https://linear.app/uptonm/issue/UPT-374) · [UPT-342 plan limits](https://linear.app/uptonm/issue/UPT-342)

| View    | Viewport                  | Full page                       |
| ------- | ------------------------- | ------------------------------- |
| Desktop | [1440 × 900](desktop.png) | [1440 × 1078](desktop-full.png) |
| Phone   | [390 × 844](phone.png)    | [390 × 2065](phone-full.png)    |

Usage sits below Tasks in the 192px sidebar and under More on phones. The desktop puts the dated API estimate beside current plan limits. The phone leads with available capacity, then stacks the estimate, providers and breakdown. The chart and tables fit the viewport. Section bands, inset surfaces and rendered guides follow Tasks B. The amber row makes the tightest plan easy to spot.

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

This is a sketch for image approval. It uses local sample data. The $6,146.27 estimate and 3.9% unpriced share follow the brief. The dates, 1,284 sessions, provider and model splits, daily points, token and cache figures, machine names, connection states, and all limit and reset values are fictitious. Models and days reconcile to the same cost and token totals. Provider marks come from [Lobe Icons](https://github.com/lobehub/lobe-icons), version 1.107.0 of its static SVG package. See the [license](marks/LICENSE).

Checked in Chromium at 320, 390, 768, 820, 1061 and 1440 CSS pixels. The viewport and full-page captures were generated in Chromium. Checked horizontal overflow, scroll boundaries, date filtering, Model/Day pagination, provider and model detail navigation, and Enable entry points.
