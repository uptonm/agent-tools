# Sign-in page: what there is, for `apps/auth`

This branch is only for reading. It never gets merged.

**There is no finished page here.** The parts without a view are written, the view and its tests aren't.

## Files

| Path | What it is | State |
| --- | --- | --- |
| `apps/mcp/app/sign-in/page-after.ts` | Where to go after signing in | Written, no tests. It drops the host, because it only served one site. You need a list of hosts instead. |
| `apps/mcp/app/sign-in/problems.ts` | Clerk's error codes as plain sentences | Written, no tests |
| `apps/mcp/design/*` | Button, text field with an error, alert, card, icon, mark, tokens | From the design thread, in use there |
| `tests/fake-clerk.ts`, `tests/local-stack.ts` | The stand-in for Clerk | In use on main |

## The flow (from Clerk's docs and the source of `@clerk/react` 6.22.4, not tried on a real instance)

Every method of `signIn` returns `{ error }`. Until Clerk's script has loaded, they wait, and if it never loads they wait forever. So look at `useClerk().status` as well: on `error`, say that signing in doesn't work right now, and offer to try again.

**Email:** `signIn.emailCode.sendCode({ emailAddress })`, then `signIn.emailCode.verifyCode({ code })`. When `signIn.status` is `complete`, call `signIn.finalize({ navigate: ({ decorateUrl }) => location.assign(decorateUrl(next)) })`. Calling `sendCode()` again sends a new code. `signIn.reset()` goes back to the start.

**Google:** `signIn.sso({ strategy: "oauth_google", redirectUrl, redirectCallbackUrl })`. The callback page shows `<HandleSSOCallback>`.

**A Google account without a user, while sign-ups are closed:** `signIn.isTransferable` is true, so `HandleSSOCallback` tries `signUp.create({ transfer: true })`. Clerk refuses that, the status isn't `complete`, and it calls `navigateToSignUp()`. So `navigateToSignUp` means "This Google account can't sign in here." Send it back to the sign-in page with that text. Don't make a sign-up page.

**When somebody cancels at Google,** `HandleSSOCallback` calls none of its three functions, and the page stays empty. Read `signIn.firstFactorVerification.error` and `signUp.verifications?.externalAccount?.error` yourself, and add a time limit.

**A second tab was faster:** the codes `session_exists` and `identifier_already_signed_in` mean "signed in", so just go on.

## The code field

One real `<input>` with `autocomplete="one-time-code"`, `inputmode="numeric"`, at most 6 characters and the label "Code", over six drawn boxes. Pasting, filling in from the phone and screen readers work without extra code. "Sign in" is off until there are six digits. It isn't sent by itself, as in the drawing.

## The address to go back to

- Compare the whole host with a list, after `new URL()`. Only `https:`, no port, no user name in it.
- Worth a test each: `//evil.com`, `/\evil.com`, `https://a//evil.com`, `https://tools.uptonm.dev@evil.com`, `https://tools.uptonm.dev.evil.com`, `javascript:`, the same parameter twice, and an address on the sign-in page itself, which would loop.
- **Clerk's own addresses have to be on the list too, before Agent Tools joins.** When an agent or the CLI signs in and Mike isn't signed in, Clerk sends him to the sign-in page with an address of its own to come back to. That should be `https://clerk.uptonm.dev/oauth/authorize?…` for agents. The code page is on Clerk's `accounts.uptonm.dev`. Not tried yet: look at the real address before you write the rule, and allow only those paths.

## How the tests stand in for Clerk

`startFakeClerk()` in `tests/fake-clerk.ts` is a server with a certificate and a signing key of its own. It serves what Clerk serves to browsers and to our server, and it signs real session tokens with that key. `sessionCookies(userId, site)` gives a signed-in browser, also one that signed in at another site. The app is the built app, started with a made-up `pk_live_` key that holds the fake's host. So Clerk's own library really checks the tokens.

It has **no** sign-in endpoints (`/v1/client/sign_ins`), because no page here ever used them. The plan was to test the server's part this way, and to try the form by hand with the real `clerk-js` in headless Chrome against a fake Frontend API.

## What must not be public

There are no secrets in these files. The keys in the tests are made up. Take only the files in the table: the rest of this repo names Mike's services and how his home is reached.
