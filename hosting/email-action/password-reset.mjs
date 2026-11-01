export function passwordError(password, confirmation) {
  if (password.length < 8) return 'Use at least 8 characters for your password.';
  if (!confirmation) return 'Please confirm your new password.';
  if (password !== confirmation) return 'Passwords do not match.';
  return '';
}

export function resetError(error) {
  if (['auth/expired-action-code', 'auth/invalid-action-code', 'auth/user-disabled', 'auth/user-not-found'].includes(error?.code)) {
    return { invalid: true, message: 'This link has expired or already been used. Return to DoggyDex and request a new reset email.' };
  }
  const messages = {
    'auth/network-request-failed': 'Check your connection and try again.',
    'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    'auth/weak-password': 'Choose a stronger password with at least 8 characters.',
    'auth/password-does-not-meet-requirements': 'Try a longer password with uppercase and lowercase letters, a number, and a symbol.',
  };
  return { invalid: false, message: messages[error?.code] || 'Could not connect to reset your password. Please try again.' };
}

export async function submitPasswordReset({ auth, code, password, confirmation, confirmPasswordReset }) {
  const validation = passwordError(password, confirmation);
  if (validation) return { error: validation };
  if (!code) return { invalid: true, error: 'Request a fresh password reset link.' };
  try {
    await confirmPasswordReset(auth, code, password);
    return { success: true };
  } catch (error) {
    const result = resetError(error);
    return { error: result.message, invalid: result.invalid };
  }
}

export async function mountPasswordReset({ params, loadFirebase }) {
  const title = document.querySelector('#title');
  const message = document.querySelector('#message');
  const badge = document.querySelector('.success-badge');
  const form = document.querySelector('#reset-form');
  const password = document.querySelector('#new-password');
  const confirmation = document.querySelector('#confirm-password');
  const errorText = document.querySelector('#reset-error');
  const submit = document.querySelector('#reset-submit');
  const retry = document.querySelector('#retry');
  const returnLink = document.querySelector('#return-link');
  returnLink.href = 'dogquiz://login';
  returnLink.classList.add('reset-return');
  document.title = 'Reset password · DoggyDex';
  const code = params.get('oobCode');
  let firebase;
  let busy = false;

  async function checkLink() {
    if (busy) return;
    busy = true;
    retry.hidden = true;
    form.hidden = true;
    title.textContent = 'Checking your reset link…';
    message.textContent = 'Just a moment while we check your secure link.';
    try {
      if (!code) throw { code: 'auth/invalid-action-code' };
      firebase = await loadFirebase();
      const email = await firebase.verifyPasswordResetCode(firebase.auth, code);
      title.textContent = 'Choose a new password';
      message.textContent = `Reset the password for ${email}.`;
      form.hidden = false;
      password.focus();
    } catch (error) {
      const result = resetError(error);
      title.textContent = result.invalid ? 'Let’s try a fresh link' : 'Couldn’t connect';
      message.textContent = result.message;
      badge.dataset.state = result.invalid ? 'invalid' : 'offline';
      retry.hidden = result.invalid;
    } finally { busy = false; }
  }

  form.addEventListener('input', () => { errorText.textContent = ''; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || !firebase) return;
    busy = true;
    submit.disabled = true;
    password.disabled = confirmation.disabled = true;
    submit.textContent = 'Saving…';
    form.setAttribute('aria-busy', 'true');
    const result = await submitPasswordReset({ ...firebase, code, password: password.value, confirmation: confirmation.value });
    if (result.success) {
      form.reset();
      form.hidden = true;
      badge.dataset.state = 'success';
      title.textContent = 'Password updated!';
      message.textContent = 'Return to DoggyDex and sign in with your new password.';
      returnLink.classList.remove('reset-return');
    } else if (result.invalid) {
      form.reset();
      form.hidden = true;
      badge.dataset.state = 'invalid';
      title.textContent = 'Let’s try a fresh link';
      message.textContent = result.error;
    } else {
      errorText.textContent = result.error;
    }
    password.disabled = confirmation.disabled = false;
    submit.disabled = false;
    submit.textContent = 'Reset password';
    form.setAttribute('aria-busy', 'false');
    busy = false;
  });
  retry.addEventListener('click', checkLink);
  await checkLink();
}
