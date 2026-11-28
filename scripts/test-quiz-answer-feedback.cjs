const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { isCorrectExplorationAnswer, NOT_HERE_ID } = require('../lib/quiz-exploration');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const reveal = source.match(/const revealCorrectAnswer = ([^;]+);/)[1];
const imageConditions = [...source.matchAll(/const isCorrect = ([^;]+);/g)].map(match => match[1]);
assert.equal(imageConditions.length, 2, 'Both quiz layouts use the same reveal rule');
const choices = ['a', 'b', 'c', 'd'].map(id => ({ id }));
for (const isAbsent of [false, true]) {
  const activeQuestion = { isAbsent, choices, targetIndex: isAbsent ? -1 : 0 };
  const correctId = isAbsent ? NOT_HERE_ID : 'a';
  for (const lives of [3, 2, 1, 0]) for (const picked of [null, correctId]) for (const showTimesUp of [false, true]) {
    const selected = picked && { id: picked };
    const context = { activeQuestion, lives, selected, showTimesUp, isCorrectExplorationAnswer,
      targetDog: choices[0], wrongGuesses: isAbsent ? ['b', 'c'] : [NOT_HERE_ID, 'b'], NOT_HERE_ID };
    const expected = Boolean(selected || lives === 0);
    context.revealCorrectAnswer = vm.runInNewContext(reveal, context);
    assert.equal(context.revealCorrectAnswer, expected, 'Wrong guesses and retryable timeouts cannot reveal the answer');
    for (const condition of imageConditions) for (const c of choices) {
      assert.equal(vm.runInNewContext(condition, { ...context, c }), !isAbsent && expected && c.id === correctId);
    }
    assert.equal(vm.runInNewContext('activeQuestion.isAbsent && revealCorrectAnswer', context), isAbsent && expected);
  }
}
assert.equal((source.match(/activeQuestion.isAbsent && revealCorrectAnswer && quizStyles.correctReveal/g) || []).length, 2);
assert.equal((source.match(/activeQuestion.isAbsent && revealCorrectAnswer \? <View pointerEvents="none"/g) || []).length, 2, 'Not Here gets the same green outline when resolved');
assert(!source.includes("wrongGuesses.length > 0 ? 'Not Here — Correct answer'"));
assert(!source.includes('setSelected(targetDog)'), 'Tutorial retries must not pretend the correct answer was selected');
const retry = source.slice(source.indexOf("if (guidedPhase === 'retry')"), source.indexOf("if (guidedPhase !== 'result')"));
assert(!retry.includes('setWrongGuesses([])'));
assert(!retry.includes('wrong: new Set()'));
console.log('PASS: both layouts hide correct answers during retries, retain wrong choices, reveal image/Not Here on success or final life, and do not reveal on retryable timeouts or tutorial retries.');
