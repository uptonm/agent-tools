# Signing in

The screens for `/sign-in` and for letting an agent in, drawn on December 23, 2026, at 390 and 1280 px wide and 2x. The source is `SignIn`, `Code` and `Consent` in `next/source/app.jsx`, with the styles at the end of `next/source/app.css`.

- `signin`, `signin-none`: Google, or a code by email. There's no password and no way to sign up.
- `code`, `code-bad`: the emailed code. It should also work when pasted or filled in by the phone.
- `consent`: the target for Clerk's `<OAuthConsent />`, styled through `appearance`. Its own parts, such as the "Secured by" mark, stay. The address it sends the owner back to must be as easy to see as here.
