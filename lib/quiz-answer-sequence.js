// Own delayed presentation separately from the persisted, idempotent XP award.
export function createQuizAnswerSequence() {
  let current = null;
  const cancel = () => {
    if (!current) return;
    for (const [timer, resolve] of current.timers) {
      clearTimeout(timer);
      resolve(false);
    }
    current = null;
  };
  const begin = () => {
    cancel();
    const token = { timers: new Map(), advanced: false };
    current = token;
    return {
      active: () => current === token,
      // Native measurement/animation callbacks may be lost on interruption.
      // Cosmetic feedback must not hold a persisted answer indefinitely.
      settleFeedback: (feedback, graceMs = 300) => new Promise(resolve => {
        if (current !== token) return resolve(false);
        let timer;
        const finish = () => {
          clearTimeout(timer);
          token.timers.delete(timer);
          resolve(current === token);
        };
        timer = setTimeout(finish, graceMs);
        token.timers.set(timer, resolve);
        Promise.resolve(feedback).then(finish, finish);
      }),
      wait: ms => new Promise(resolve => {
        if (current !== token) return resolve(false);
        const timer = setTimeout(() => { token.timers.delete(timer); resolve(current === token); }, Math.max(0, ms));
        token.timers.set(timer, resolve);
      }),
      advance: () => {
        if (current !== token || token.advanced) return false;
        token.advanced = true;
        return true;
      },
    };
  };
  return { begin, cancel };
}
