// A handoff is valid only when every slot has a decoded image. A failed source
// tries another photo of the same coat; it never substitutes a different answer.
export async function loadQuizQuestionImages(question, loadImage) {
  if (question?.choices?.length !== 4 || (question.isAbsent ? question.targetIndex !== -1 || !question.targetChoice : question.targetIndex < 0 || question.targetIndex >= 4)) {
    throw new Error('A quiz question needs four images and one target.');
  }
  const choices = await Promise.all(question.choices.map(async choice => {
    const sources = [...new Set([choice.uri, ...(choice.images || [])].filter(Boolean))];
    for (const uri of sources) {
      try {
        const preloadedSource = await loadImage(uri);
        if (preloadedSource) return { ...choice, uri, preloadedSource };
      } catch { /* Try the next photo without replacing the question. */ }
    }
    throw new Error('Could not load all four question photos.');
  }));
  return { ...question, choices };
}
