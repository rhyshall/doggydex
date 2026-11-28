const NOT_HERE_ID = '__not_here__';
const NORMAL_ABSENCE_PROBABILITY = 0.10;
const FOLLOWING_ABSENCE_PROBABILITY = 0.28;

function absenceProbability(previousQuestion) {
  return previousQuestion?.isAbsent ? FOLLOWING_ABSENCE_PROBABILITY : NORMAL_ABSENCE_PROBABILITY;
}

// The previous playable question, never a guess or a speculative queue entry,
// determines the roll. Failed decoy selection leaves the normal question intact.
function withExploration(question, { enabled, previousQuestion, replacements = [], random = Math.random, forceAbsent = false }) {
  const normal = { ...question, explorationEnabled: enabled, isAbsent: false };
  if (!enabled || (!forceAbsent && random() >= absenceProbability(previousQuestion))) return normal;
  const target = question.choices[question.targetIndex];
  if (!target) return normal;
  const distractors = question.choices.filter((_, index) => index !== question.targetIndex);
  const sources = choice => [choice.uri, ...(choice.images || [])].filter(Boolean);
  const candidates = typeof replacements === 'function' ? replacements() : replacements;
  const replacement = candidates.find(candidate => candidate && candidate.breed !== target.breed
    && (!target.breedId || candidate.breedId !== target.breedId)
    && !distractors.some(choice => choice.id === candidate.id || sources(choice).some(uri => sources(candidate).includes(uri))));
  if (!replacement) return forceAbsent ? { ...normal, choices: [], targetIndex: -1 } : normal;
  const choices = question.choices.map((choice, index) => index === question.targetIndex ? replacement : choice);
  if (choices.some(choice => choice.breed === target.breed || target.breedId && choice.breedId === target.breedId)) return forceAbsent ? { ...normal, choices: [], targetIndex: -1 } : normal;
  return { ...normal, choices, targetChoice: target, targetIndex: -1, isAbsent: true, ...(forceAbsent ? { isNotHereIntroduction: true } : {}) };
}

function isCorrectExplorationAnswer(question, choiceId) {
  return choiceId === (question.isAbsent ? NOT_HERE_ID : question.choices[question.targetIndex]?.id);
}

function absentCollectionUpdate(previous = {}) {
  return { isNewBreed: false, newlyUnlockedCoats: [], unlockedCoats: previous.unlockedCoats || [],
    isComplete: previous.completed === true, didCompleteBreed: false };
}

module.exports = { NOT_HERE_ID, absenceProbability, withExploration, isCorrectExplorationAnswer, absentCollectionUpdate };
