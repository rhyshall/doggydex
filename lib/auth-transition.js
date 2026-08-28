let signInTransitionPending = false;

export function beginSignInTransition() {
  signInTransitionPending = true;
}

export function finishSignInTransition() {
  signInTransitionPending = false;
}

export function isSignInTransitionPending() {
  return signInTransitionPending;
}
