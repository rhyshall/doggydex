// Durable, repeatable cleanup. Never accept a target UID from client input.
function createAccountDeletion({ db, auth, stamp, now = Date.now, deleteFiles = async () => {} }) {
  const jobs = db.collection('accountDeletionJobs');
  async function request(uid) {
    return db.runTransaction(async tx => {
      const ref = jobs.doc(uid), existing = await tx.get(ref);
      if (existing.exists) return { accepted: true, status: existing.data().status };
      tx.create(ref, { status: 'pending', requestedAt: stamp(), updatedAt: stamp(), attempts: 0, leaseUntil: 0 });
      return { accepted: true, status: 'pending' };
    });
  }
  async function assertActive(tx, uid) {
    if ((await tx.get(jobs.doc(uid))).exists) {
      const error = new Error('Account deletion is in progress.');
      error.code = 'account/deleting'; throw error;
    }
  }
  async function deleteOwned(collection, field, uid) {
    for (;;) {
      const page = await db.collection(collection).where(field, '==', uid).limit(100).get();
      if (page.empty) return;
      // In particular, a released username may have been claimed by someone
      // else since this page was read. Recheck ownership transactionally.
      await db.runTransaction(async tx => {
        const current = await tx.getAll(...page.docs.map(d => d.ref));
        current.forEach(d => { if (d.data()?.[field] === uid) tx.delete(d.ref); });
      });
    }
  }
  async function process(uid) {
    const ref = jobs.doc(uid);
    const acquired = await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref), job = snapshot.data();
      if (!job || job.status === 'complete') return false;
      if (job.leaseUntil > now()) throw new Error('Deletion worker already running');
      tx.update(ref, { status: 'processing', attempts: (job.attempts || 0) + 1, leaseUntil: now() + 600000, updatedAt: stamp() });
      return true;
    });
    if (!acquired) return;
    try {
      await deleteFiles(uid);
      for (const [collection, field] of [['user_coats', 'user_id'], ['user_breed_badges', 'user_id'], ['usernames', 'uid']]) await deleteOwned(collection, field, uid);
      for (const collection of ['leaderboardRecords', 'trainerMigrationBaselines', 'userProgress', 'ageEligibility', 'advertisingEligibility', 'advertisingChoices']) await db.recursiveDelete(db.doc(`${collection}/${uid}`));
      // Includes nested quiz answers and even descendants of missing parents.
      await db.recursiveDelete(db.doc(`users/${uid}`));
      try { await auth.deleteUser(uid); }
      catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
      // If this write fails after Auth deletion, retries treat missing Auth as
      // success. The job itself stays available independently of that identity.
      await ref.update({ status: 'complete', completedAt: stamp(), updatedAt: stamp(), leaseUntil: 0, lastErrorCode: null });
    } catch (error) {
      await ref.update({ status: 'retry', updatedAt: stamp(), leaseUntil: 0, lastErrorCode: String(error.code || 'cleanup-failed').slice(0, 80) });
      throw error;
    }
  }
  async function recover() {
    let cursor;
    do {
      let query = jobs.orderBy('__name__').limit(100);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      if (page.empty) return;
      for (const doc of page.docs) {
        const job = doc.data();
        if (job.status === 'complete') {
          // Minimal UID/status tombstone blocks stale tokens for 24 hours.
          if (job.completedAt?.toMillis() < now() - 86400000) await doc.ref.delete();
        } else if (!(job.leaseUntil > now())) {
          try { await process(doc.id); } catch { /* durable retry on next sweep */ }
        }
      }
      cursor = page.docs.at(-1);
    } while (cursor);
  }
  return { request, process, recover, assertActive };
}
module.exports = { createAccountDeletion };
