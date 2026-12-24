# The device login page, and the kit's cards on auth.uptonm.dev

**Decided on Dec 24:** the device page gets built in Agent Tools, at `https://tools.uptonm.dev/device`. [HANDOVER.md](HANDOVER.md) says what it needs. auth.uptonm.dev keeps the look it has, so `01` to `05`, `50` and `51` won't be built.

Drawings, not the real page: nothing of this is built yet. They use the kit's own compiled cards from `design-kit` (`cde9705`), in the React version of the site (19.2), at 390 and 1280 px wide, both at 2x. Addresses and codes are made up. `sheet-390.png` and `sheet-1280.png` show all of them at once.

| Pictures | What it is | Card |
| --- | --- | --- |
| `01` | `/device`, signed out | `SignInCard` |
| `02`, `03` | Google didn't finish; no account has this address | `SignInCard` |
| `04`, `05` | The emailed code; a wrong one | `EmailCodeCard` |
| `10`, `11` | Enter the device's code; checking it | `DeviceCodeCard` |
| `12` to `15` | Wrong, expired, used, too many tries | `DeviceCodeCard` |
| `20` | The link carries the code: compare it | `DeviceCodeCard` |
| `30`, `31` | What the CLI gets; connecting | `ConsentScreen` |
| `40` to `43` | Connected; nothing connected; answered elsewhere; Clerk doesn't answer | `AuthCard` |
| `50` | The page for agents that is live today, on the kit's card | `ConsentScreen` |
| `51` | Somebody opened auth.uptonm.dev itself | `AuthCard` |

Where the drawings differ from the kit:

- `SignInCard` always says "New here? Signing in creates your account." That isn't true here, so the line is changed.
- The kit wants the device's name and its location on the consent card. Clerk doesn't know them, so the card shows the code and when it was asked for.
