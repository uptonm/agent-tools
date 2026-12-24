# The device login page: what to know before building it

It gets its place at `https://tools.uptonm.dev/device`, in this repo. The drawings beside this note were made for auth.uptonm.dev, so their header says "uptonm.dev". Everything else in them counts here too.

**Tried on the live Clerk (Dec 24):** asking for a code with the CLI's client ID. **Read in Clerk's code, not tried with a real person:** looking a code up, saying yes or no, and every error below. Try those once with a throwaway user before Clerk leads here.

## How Clerk's device API works

- The hook is `useOAuthDeviceVerification()` from `@clerk/nextjs`, since 7.9.0. Agent Tools has 7.15.3. It gives `lookup({ userCode })`, `approve({ userCode })` and `deny({ userCode })`. All three run in the browser as the signed-in person and **need no secret key**.
- Clerk's docs only describe its own page, so the hook may change without notice. The way back is Clerk's own page: `https://accounts.uptonm.dev/device`.
- `lookup` gives `oauthApplicationName`, `clientId`, `scopes`, `status` and `expiresAt` (milliseconds). It changes nothing.
- `status` is `pending`, `approved`, `denied` or `consumed` (the device has its token). `approve` and `deny` give back `approved` or `denied`.
- Clerk leads here with `?user_code=XXXX-XXXX`: eight of `BCDFGHJKLMNPQRSTVWXZ`. The hook takes it with or without the dash. A code lives for ten minutes.
- Clerk never says which device asks, or from where. "Asked" is `expiresAt` minus ten minutes. Leave it out when that isn't within the last ten minutes: then the clock of the phone is wrong.

## Before the page shows "Connect"

1. Somebody is signed in, and is the owner. Agent Tools' own check on the server does that for every page.
2. The person typed the code, or pressed "It matches". **A code from the link is only shown, never used by itself:** sending somebody a ready-made link is how these codes are stolen.
3. `lookup` in this visit said `pending`.
4. `clientId` is exactly the CLI's, `ojlubvpA4yHXu636`. For any other app there is no "Connect". Clerk only knows a name and "profile", which hides that a machine gets every tool.
5. The card shows the account, the code, what the CLI gets, and the warning.

Then `approve` runs only on a press, with the code that was looked up. Ignore a press in the first 0.6 seconds: "It matches" and "Connect" are in nearly the same place, so a double tap would let something in. "Connected" shows only when Clerk answers `approved`. Agent Tools already sends `frame-ancestors 'none'`, which this page needs.

## Each state

| Drawing | What triggers it | Text |
| --- | --- | --- |
| – | Signed out | Lead to auth.uptonm.dev as for every page, with `?user_code=` kept. It leads back already: tools.uptonm.dev is on its list |
| `10` | No code in the link, or one with a wrong form | "Connect a device" |
| – | Fewer than 8 letters, then Continue | "Enter all 8 letters." |
| `11` | `lookup` is running | |
| `12` | Error `resource_not_found` | "We don’t know this code. Check it on your device." |
| `13` | Error `oauth_device_code_expired`, also from `approve` | "This code expired. Run the command again." |
| `14` | `lookup` says `consumed` | "This code was used. Run the command again." |
| `15` | Error `too_many_requests` | "That’s too many tries. Wait a minute." |
| `20` | The link has a code | "Does this match your device?" "It matches" leads to `lookup`, "No match" to `deny` |
| `30`, `31` | `lookup` says `pending`; the answer is on its way | See below |
| `40` | `approve` answers `approved` | "Agent Tools CLI is connected" / "Go back to your terminal. You can close this page." |
| `41` | `deny` answers `denied` | "Nothing was connected" / "The code no longer works. You can close this page." |
| – | `deny` fails | "Nothing was connected" / "The code stops working within ten minutes. You can close this page." |
| `42` | `lookup` says `approved` or `denied`, or an answer gets `bad_request` | "This was answered already" / "In another tab or on another device. Look at your terminal." |
| `43` | `lookup` fails in any other way, or `approve` gets another clear no (400 to 499) | "This doesn’t work right now" / "Nothing was connected. Try again in a few minutes." |
| – | `approve` gets no answer, or 500 and up | "Look at your terminal" / "The answer got lost on the way, so this page can’t tell whether it’s connected." |
| – | `pending`, but another `clientId` | "This app can’t connect here" / "It isn’t one of ours. Nothing was connected." |

The three texts for `pending` with another app, a lost answer and a failed no aren't drawn. Drawing `43` must not show for a lost answer: "Nothing was connected" could be false then.

**The question (`30`):** "Connect Agent Tools CLI?" / "Signed in as …" / Code, Asked / "Did you just start this? If someone sent you the code, don’t connect." / "Use every tool you connected: Also to change things, without asking first" / "Stay signed in: **Until you revoke it**" / "Can’t see the keys of your connectors" / "Don’t connect", "Connect" / "Revoke it any time in Machines."

After an end, put the plain `/device` into the address, so that loading the page again doesn't ask about a dead code.

## Around it

- **Clerk, once the page is live and not before:** Paths, "OAuth device verification", `https://tools.uptonm.dev/device`. Anybody can read back what is set: `display_config.oauth_device_verification_url` at `https://clerk.uptonm.dev/v1/environment`.
- If "Allowed subdomains" gets switched on, `tools` has to be on it.
- The CLI says "If it asks for a code". With this page it should say: check that the page shows this code.
- The kit's card says "in your terminal or on your TV", and there is no TV here. Its sign-in card isn't needed: signing in stays on auth.uptonm.dev.
- The kit's cards ran in React 19.2 without errors. Agent Tools has 19.3.1, which I didn't try.
- An unfinished version of the logic, with none of the kit in it, is on Mike's computer in `/home/t3code/projects/uptonm-auth/scratch/device-page/`. `device.ts` has the states as plain functions. **It never ran and has no tests.**
