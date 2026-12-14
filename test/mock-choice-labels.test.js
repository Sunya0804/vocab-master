const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/mock.js'), 'utf8');
const body = source.slice(source.indexOf('  function orderMockChoices(q)'), source.indexOf('  const pickedMockChoice'));
const orderMockChoices = vm.runInNewContext(body + '\norderMockChoices');

test('shuffled mocks change the leading answer label but not chart codes or grammar variables', () => {
  const q = {
    choices: ['Zone A', 'Zone B', 'Zone C', 'Zone D'],
    ko: { choices: ['A 구역', 'B 구역', 'C 구역', 'D 구역'] },
    answer: 2, choiceOrder: [0, 2, 3, 1],
    explain: '(C)가 정답이다. 표에서 B는 늦고 C는 적절하다.'
  };
  const result = orderMockChoices(q);
  assert.equal(result.answer, 1);
  assert.equal(result.choices[1], 'Zone C');
  assert.equal(result.ko.choices[1], 'C 구역');
  assert.equal(result.explain, '(B)가 정답이다. 표에서 B는 늦고 C는 적절하다.');
  const grammar = { ...q, explain: 'keep A separate from B는 분리한다는 뜻이다.' };
  assert.equal(orderMockChoices(grammar).explain, grammar.explain);
});

test('published mocks without choice ordering keep their original explanation and answer', () => {
  const q = { answer: 0, explain: '(A)가 정답이다.' };
  assert.equal(orderMockChoices(q), q);
});

test('reviewed option explanations follow the same shuffle for correct and incorrect choices', () => {
  const q = {
    choices: ['maintain', 'maintenance', 'maintainers', 'maintainable'],
    answer: 1, choiceOrder: [1, 3, 0, 2],
    explainChoiceRefs: true,
    explain: '(B) is correct. (A) is a verb; (C) is plural; (D) is an adjective. Room C stays literal.'
  };
  const ordered = orderMockChoices(q);
  assert.equal(ordered.choices[ordered.answer], 'maintenance');
  assert.equal(ordered.explain, '(A) is correct. (C) is a verb; (D) is plural; (B) is an adjective. Room C stays literal.');
});
