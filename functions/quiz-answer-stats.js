// Counters are independent of scoring. Each selected answer has one permanent
// receipt, shared by every retry of its durable outbox operation.
function createQuizAnswerStats({ db, stamp, assertActiveAccount }) {
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  return async ({ uid, answerId, runId, correct, sessionId }) => {
    const userRef = db.doc(`users/${uid}`);
    const receiptRef = userRef.collection('quizStatReceipts').doc(answerId);
    return db.runTransaction(async tx => {
      await assertActiveAccount(tx, uid);
      const [userSnapshot, receipt] = await Promise.all([tx.get(userRef), tx.get(receiptRef)]);
      if (!userSnapshot.exists) throw Error('Profile unavailable.');
      if (receipt.exists) return { duplicate: true };
      const user = userSnapshot.data();
      let stats = user.quizStats;
      let alreadyAwarded = false;
      let awardedAt;
      if (correct) {
        const awardRef = sessionId
          ? userRef.collection('quizSessions').doc(sessionId).collection('answers').doc(answerId)
          : userRef.collection('quizAnswerReceipts').doc(answerId);
        const award = await tx.get(awardRef);
        alreadyAwarded = award.exists;
        awardedAt = award.data()?.awardedAt;
      }
      const initializing = !stats;
      if (!stats) {
        // Existing per-breed counters are real history. Wrong answers were not
        // saved, so never use this baseline as the accuracy numerator.
        const breeds = await tx.get(userRef.collection('breedProgress'));
        stats = { correctAnswers: breeds.docs.reduce((sum, doc) => sum + count(doc.data().timesCorrect), 0),
          trackedCorrectAnswers: 0, totalAnswers: 0, startedAt: stamp(), historicalAccuracyUnavailable: true };
      }
      // Delivery may follow scoring. Only awards already included in the
      // historical baseline should be excluded, not every existing receipt.
      const includedInBaseline = alreadyAwarded && (initializing
        || (awardedAt?.toMillis && stats.startedAt?.toMillis && awardedAt.toMillis() <= stats.startedAt.toMillis()));
      const next = { ...stats,
        correctAnswers: count(stats.correctAnswers) + (correct && !includedInBaseline ? 1 : 0),
        trackedCorrectAnswers: count(stats.trackedCorrectAnswers) + (correct ? 1 : 0),
        totalAnswers: count(stats.totalAnswers) + 1,
      };
      tx.set(userRef, { quizStats: next }, { merge: true });
      tx.create(receiptRef, { runId, correct, recordedAt: stamp() });
      return { duplicate: false };
    });
  };
}
module.exports = { createQuizAnswerStats };
