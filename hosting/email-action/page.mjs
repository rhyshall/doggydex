/* eslint-disable import/no-unresolved -- Firebase's browser modules are loaded from its official CDN. */
import { verifyEmailAction } from './verification.mjs';
import { mountPasswordReset } from './password-reset.mjs';

const params = new URLSearchParams(location.search);
const title = document.querySelector('#title');
const message = document.querySelector('#message');
const badge = document.querySelector('.success-badge');
const retry = document.querySelector('#retry');
let busy = false;
let firebase;

function display(state) {
  badge.dataset.state = state;
  retry.hidden = state !== 'offline';
  const copy = {
    pending: ['Verifying your email…', 'Just a moment while we get your DoggyDex ready.'],
    success: ['Email verified!', 'You’re officially ready to start your DoggyDex.'],
    invalid: ['Let’s try a fresh link', 'This link may have expired or already been used. Return to DoggyDex to check your verification or request a new email.'],
    offline: ['Couldn’t connect', 'Check your connection and try again. Your DoggyDex will be ready when you are.'],
  }[state];
  title.textContent = copy[0];
  message.textContent = copy[1];
  document.title = `${copy[0]} · DoggyDex`;
}

async function loadFirebase() {
    if (!firebase) {
      const [appModule, authModule, response] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/12.10.0/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/12.10.0/firebase-auth.js'),
        fetch('/__/firebase/init.json'),
      ]);
      if (!response.ok) throw new Error('Configuration unavailable');
      const config = await response.json();
      firebase = { auth: authModule.getAuth(appModule.initializeApp(config)), applyActionCode: authModule.applyActionCode, verifyPasswordResetCode: authModule.verifyPasswordResetCode, confirmPasswordReset: authModule.confirmPasswordReset };
    }
    return firebase;
}

async function verify() {
  if (busy) return;
  busy = true;
  display('pending');
  try {
    await loadFirebase();
    display((await verifyEmailAction({ params, ...firebase })).state);
  } catch {
    display('offline');
  } finally { busy = false; }
}

// Shared Firebase template settings may send other action types here. Preserve
// Recovery and other action types retain the original, fixed Firebase handler.
if (params.get('mode') === 'resetPassword') {
  void mountPasswordReset({ params, loadFirebase });
} else if (['recoverEmail', 'verifyAndChangeEmail', 'revertSecondFactorAddition', 'signIn'].includes(params.get('mode'))) {
  const fallback = new URL('https://doggydex-f83a1.firebaseapp.com/__/auth/action');
  for (const key of ['mode', 'oobCode', 'apiKey', 'lang']) {
    if (params.has(key)) fallback.searchParams.set(key, params.get(key));
  }
  location.replace(fallback.href);
} else if (params.get('mode') !== 'verifyEmail' || !params.get('oobCode')) {
  display('invalid');
} else {
  retry.addEventListener('click', verify);
  void verify();
}
