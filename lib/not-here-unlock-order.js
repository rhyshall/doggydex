// Eligibility is not acknowledgement: processedTiers includes a tier as soon
// as its award starts. The completion ledger is written after its unlock rewards.
function hasCompletedTierThreeRewards(state) {
  return Boolean(state?.completedEvents?.includes('tier:3') && state.pending?.tier !== 3);
}

module.exports = { hasCompletedTierThreeRewards };
