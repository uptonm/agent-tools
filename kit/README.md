An unofficial system measured from Linear’s app: dark first, dense, quiet, and built from pills on stacked surfaces. The grays, sizes and shapes are Linear’s; the link, focus and status colors are this system’s own. It is not made or endorsed by Linear. It carries no Linear logo or artwork, and nothing built with it should present itself as Linear.

## Build with it

1. Load `tokens.css`, then `components/bundle.css`, React 18, ReactDOM 18 and `components/bundle.js`. Everything is on `window.LS`.
2. Set `data-theme="dark"` or `data-theme="light"` on `<html>`. Dark is the default.
3. Pick a page template that is close to what you need and change it. Then reach for components. Write new CSS only when neither covers it, and then use tokens, never raw values.
4. Read a component’s `README.md` for its props and an example you can paste. `components/index.d.ts` has every type.

```jsx
const { AppShell, Sidebar, PageHeader, AccountMenu, Button } = window.LS;
<AppShell
  sidebar={<Sidebar active="agents" account={<AccountMenu workspace="Relay" />} sections={sections} />}
  header={<PageHeader title="Agents" actions={<Button size="sm" icon="plus">New agent</Button>} />}
>
  <div className="ls-page">…</div>
</AppShell>
```

## Color

- Stack surfaces in order: `bg-sidebar` under `bg-base` under `bg-panel` under `bg-overlay`. Raise something by moving up one step, not by adding a bigger shadow.
- Three text strengths carry most of the hierarchy. `text-strong` for titles and the selected thing, `text` for content, `text-muted` for everything around it. `text-faint` is for placeholders and decoration; it is too dim for information.
- Cyan is the one brand color. As `accent` it means “the main action”, “selected” or “done”; as `link` it marks text links; as `focus` it is the keyboard ring. One primary button per view. `accent-deep` is its dark blue, only for a small tag on a button, like “Last used”.
- Put `on-accent` on every `accent` fill, never plain white: it is near-black in Dark and white in Light.
- Status color appears as a dot, an icon or a 15% tint, always beside a word: `success` green, `warning` amber, `danger` rose, `info` cyan. Words on a tint stay in `text`.
- `orange`, `teal` and `violet` are category colors. Color app tiles and labels with tokens, as in `color="var(--teal)"`, so they follow the theme.
- `danger` colors the first click of a destructive action. `danger-solid` is only for the last one, in `ConfirmDialog`.

## Type

- Inter everywhere, in five sizes: 24 for the page title, 18 for dialog titles, 15 for reading, 13 for the interface, 12 for controls and metadata. Keys and counts are 11.
- Weight does the work that size does elsewhere: 450 for text, 500 for labels and row titles, 600 for titles.
- `code` is for code, ids, hosts and tokens. The first family in the stack, Berkeley Mono, is a paid font and isn’t included; JetBrains Mono is what ships.

## Space and shape

- Controls are 28px high, 24px inside cards and rows, 32px in forms and dialogs, 44px on touch screens.
- List rows are 40px, or 57px with a second line. Bars are 44px.
- Controls are pills (`radius-full`). Rows and fields are `radius-8` (`touch` fields `radius-12`), panels `radius-10`, menus and the main frame `radius-12`, dialogs `radius-21`, bottom sheets `radius-32`.
- Borders are `hairline`: 1px, or half a pixel on high-density screens.
- Keep gaps small inside a group (4 to 8) and clear between groups (24 to 32). Prefer space to dividers.

## Elevation

| Level | Surface | Border | Shadow | Radius |
| --- | --- | --- | --- | --- |
| Frame | `bg-base` | `border` | `shadow-control` | 12 |
| Panel | `bg-panel` | `border-panel` | `shadow-control` | 10 |
| Menu | `bg-overlay` | `border-strong` | `shadow-popover` | 12 |
| Dialog | `bg-panel` | `border-panel` | `shadow-dialog` | 21 |
| Bottom sheet | `bg-panel` | `border-strong` | `shadow-dialog` | 32 |

Dialogs, sheets and panels sit on `scrim`. Dialogs start 13% down the screen, not in the middle.

## States and motion

- Hover appears at once and fades out over 150ms. Pressed buttons shrink to 0.97.
- Selected tabs and toggles use `bg-control-active`. Selected rows use `bg-selected`.
- Focus is a solid ring in `focus`: 2px with a 2px gap on controls, 1px inset on rows and menu items.
- Menus open in 100ms, side panels in 300ms, sheets in 400ms. Under reduced motion, nothing moves.
- Load lists with `SkeletonRows`, a control with its own `loading` state.

## Signing in

Every step is one card inside `AuthLayout`. Swap the card, keep the page.

| Step | Component | Goes to |
| --- | --- | --- |
| Start | `SignInCard` | Google, or the emailed code |
| Email code | `EmailCodeCard` | The page they first asked for |
| Link a device | `DeviceCodeCard` | Consent |
| Consent | `ConsentScreen` | A result |
| Result | `AuthCard` with an `icon` | Nothing. Say where to go next |

- Two ways in: Google and an emailed code. No passwords.
- An email code submits itself. A device code waits for Continue, because it leads to granting access.
- If a link already carries the device code, show it and ask if it matches. Never go straight to consent.
- Device consent always names the device, its location and when it asked, and says to refuse anything they didn’t start.
- The server owns the limits: how long a code lasts, how many tries, how often it can be resent. The components only show them.

## Icons

Icons are Lucide strokes (ISC license), by name through `Icon`. The Iconography card lists them all. Use 14px in controls, 16px beside text, 20px in empty states. An icon button always has a label. Workflow state and priority have their own marks, `StatusIcon` and `PriorityIcon`. No emoji. For a third-party service, pass its own icon to `AppIconTile`, or its logo file to `BrandMark` inside a button.

## Words

- Sentence case everywhere, buttons and titles included.
- Start buttons with a verb and name the object: “Revoke token”, “Connect”, “Save changes”. Never “OK” or “Submit”.
- Approval titles state exactly what will happen: “Send an email to 42 people”, not “Email action”.
- Errors say what happened, then what to do: “Mail signed you out. Agents can’t send until you reconnect.” No apologies, no exclamation marks.
- Times are relative under a week (“2h ago”), then a short date (“Dec 10”).
- Keyboard shortcuts show beside any command that has one.

## Phones

Under 768px, swap `Sidebar` for `BottomTabBar`, and `Dialog`, `SidePanel` and long menus for `BottomSheet`. Sheets float 8px off the screen edges and group their rows in a `SheetGroup`. Use `touch` buttons and keep every target at least 44px. `AuthLayout` needs no phone version: it changes shape by its own width.
