# Forgotten passwords

Firebase's live password policy now enforces a minimum of eight characters
(verified 2026-09-22 UTC). This applies independently of the custom email action
URL, including Firebase's default password reset handler. Existing passwords are
not changed and forced upgrades on sign-in are not enabled. The in-app password
change form uses the same minimum. `node scripts/configure-password-policy.cjs`
reads the policy; `--apply` enforces at least eight characters while preserving
any stronger existing constraints.

On the login screen, choose **Forgot password?** to send a reset link directly to
the email already entered in the login field. No separate form or confirmation is
needed. If the login email is blank, the screen asks the user to enter it above.
Open the emailed link, choose and confirm a new password on the branded page, then
return to DoggyDex and sign in. Requesting a link does not sign the user in or
change their password.

The login form uses Firebase Authentication's `sendPasswordResetEmail`. The custom
handler in `hosting/email-action` handles `mode=resetPassword` with DoggyDex colors,
logo, new-password and confirm-password fields, and an eight-character minimum.
It checks the code with `verifyPasswordResetCode` before showing the form and only
reports success after `confirmPasswordReset` succeeds. Invalid, expired and reused
links require a fresh email; connection and password-policy errors allow retry.

Activation requires publishing the handler with `npm run deploy:email-page`, then
setting Firebase Console → Authentication → Templates → Password reset → Customize
action URL to `https://doggydex-f83a1.web.app/email-action`. This shared handler also
supports email verification; other action types retain Firebase's original handler.
Existing emails keep their original URLs. See `docs/email-verification.md` for the
previous `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED` restriction on this project.

The password reset page was published with user approval on 2026-09-22 UTC to
`https://doggydex-f83a1.web.app/email-action` (Hosting version `b5fb92a6b9de9251`).
The live page and all required assets returned HTTP 200. Firebase still uses
`https://doggydex-f83a1.firebaseapp.com/__/auth/action` for email links: the attempt
to connect the new handler returned HTTP 400 `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`.
The template URL remains unchanged; resolve this Firebase restriction to activate
the new form in outgoing emails. `node scripts/check-email-action.cjs` checks the
live assets and current URL; `--configure` attempts the narrowly scoped URL update.

The UI validates email addresses, prevents concurrent submissions, applies a
60-second resend cooldown while the login screen is open, and gives the same confirmation
for existing and unknown accounts. Firebase also enforces server-side throttling.
Network and rate-limit errors allow retry. Email delivery and link expiration are
managed by Firebase.

Run `node scripts/test-password-reset.cjs` for mocked request tests (no email sent).
Run `node scripts/test-hosted-password-reset.mjs` for confirmation validation,
Firebase failures, expired links, duplicate submission and success-state tests.
For an end-to-end check, use a test account: request the email on web or native,
open the link, save a new password, and confirm the new password signs in. Also
check an expired/reused link and an offline request. Actual inbox delivery requires
this manual check.
