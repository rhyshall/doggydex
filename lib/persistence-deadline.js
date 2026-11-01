export async function withPersistenceDeadline(operation, milliseconds = 25000) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Saving took too long. Please retry.')), milliseconds); }),
    ]);
  } finally { clearTimeout(timer); }
}
