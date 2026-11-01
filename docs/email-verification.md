# Email/password verification

Unverified Firebase password accounts go to `/verify-email` before profile or
username setup. This also applies to previously created, still-unverified password
accounts. Existing onboarding migration rules remain unchanged. Google accounts
without a password provider and already-verified accounts use their normal flow.

Both root layouts protect the normal routes with Expo Router's `Stack.Protected`.
Authentication entry points also check verification before writing profiles, to
cover auth-listener ordering. Restoring a session or opening a gameplay deep link
does not skip this app gate. This is an app navigation requirement; existing
Firestore rules have not been changed or deployed by this update.

The verification screen sends Firebase's standard hosted verification link, with
a 60-second resend cooldown and deduplication across concurrent screen mounts.
Only the user's email link verifies the account. The check button and app-resume
check reload Firebase's user, require `emailVerified`, refresh the ID token, then
initialize the profile and route to username setup or Home. Network failures keep
the account at verification. Switching accounts signs out using existing cleanup.

`node scripts/test-email-verification.cjs` tests routing and the actual verification
callbacks with mocked Firebase operations; it sends no real email. Also test a
fresh signup on a device: receive/open the email link, return to the app, continue
to username setup, and verify the welcome/tutorial still appears. Check resend,
restart, login on another device, and verified Google sign-in. Email templates and
delivery are managed by Firebase Authentication.

## Branded verification landing page

The custom browser handler is in `hosting/email-action` and is deployed at
`https://doggydex-f83a1.web.app/email-action`. It uses the existing DoggyDex logo
and colors/radii generated from `constants/theme.ts`. The page only displays
“Email verified!” after Firebase `applyActionCode` succeeds. Invalid/expired
links and connection failures have matching, recoverable UI. Password reset now
has a branded form with password confirmation (see `docs/password-reset.md` for
deployment status). Other email action types return to Firebase's original handler.
The return button uses the existing `dogquiz://verify-email` app route; the app
still reloads the user and verifies the server state before onboarding.

Deploy updates with `npm run deploy:email-page`. Test with
`node scripts/test-email-action.mjs` and `node scripts/test-email-verification.cjs`.
No verification emails or real-user verification changes are made by these tests.

**Configuration still required:** Firebase rejected updating
`notification.sendEmail.callbackUri` with `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`,
both with the service account and the signed-in project account. The existing
email action URL has therefore not changed. In Firebase Console → Authentication
→ Templates → Email address verification → Customize action URL, set
`https://doggydex-f83a1.web.app/email-action`. If the console returns the same error,
the Firebase project restriction must be resolved before new emails can use this
page. Previously sent email links retain the original handler URL.
