'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core.js');

const bank = [1, 2, 3].flatMap(difficulty => Array.from({length:40}, (_, i) =>
  ({id:`p5-${difficulty * 100 + i}`, difficulty, type:'vocab'})));
const mix = rows => [1, 2, 3].map(level => rows.filter(q => q.difficulty === level).length);
const answer = at => ({at, correct:true, tries:1});
const pick = (pool, size, answers, level = 0) => Core.selectExamQuestions(pool, size, level, () => .25, answers);

test('fresh questions alone supply the 25/45/30 mix without changing the input', () => {
  const answers = Object.fromEntries(bank.filter((_, i) => i % 2).map(q => [q.id, answer(1)]));
  const before = JSON.stringify([bank, answers]);
  for (const [size, counts] of [[30, [8, 13, 9]], [25, [6, 11, 8]]]) {
    const selected = pick(bank, size, answers);
    assert.deepEqual(mix(selected), counts);
    assert.ok(selected.every(q => !answers[q.id]));
    assert.equal(new Set(selected.map(q => q.id)).size, size);
  }
  assert.equal(JSON.stringify([bank, answers]), before);
});

test('fresh items outrank repeats even when only one difficulty remains unseen', () => {
  const answers = Object.fromEntries(bank.filter(q => q.difficulty !== 2).map(q => [q.id, answer(0)]));
  assert.deepEqual(mix(pick(bank, 30, answers)), [0, 30, 0]);
});

test('a short fresh pool is exhausted before the oldest repeats fill each missing level', () => {
  const answers = Object.fromEntries(bank.filter((_, i) => i % 40 !== 0).map((q, i) => [q.id, answer(i)]));
  const selected = pick(bank, 10, answers);
  assert.deepEqual(mix(selected), [3, 4, 3]);
  assert.ok(selected.slice(0, 3).every(q => !answers[q.id]));
  assert.deepEqual(selected.slice(3).map(q => q.id), ['p5-101','p5-102','p5-201','p5-202','p5-203','p5-301','p5-302']);
});

test('a difficulty chip limits both fresh and repeated questions, with random undated ties', () => {
  const answers = Object.fromEntries(bank.map(q => [q.id, {correct:false}]));
  answers['p5-206'] = answer(12);
  answers['p5-207'] = answer(0);
  const first = pick(bank, 5, answers, 2);
  const other = Core.selectExamQuestions(bank, 5, 2, () => .99, answers);
  assert.deepEqual(mix(first), [0, 5, 0]);
  assert.deepEqual(first.slice(0, 2).map(q => q.id), ['p5-207', 'p5-206']);
  assert.notDeepEqual(first.slice(2), other.slice(2));
});

test('one original subquestion key marks a set seen and the latest answer dates the set', () => {
  for (const part of [3, 4, 6, 7]) {
    const sets = [1, 2, 3].map(i => ({id:`p${part}-00${i}`, difficulty:1, questions:[{}, {}, {}]}));
    const answers = {
      [sets[0].id + '-1']:answer(1), [sets[0].id + '-3']:answer(9),
      [sets[1].id + '-2']:{...answer(5), correct:false}
    };
    assert.deepEqual(pick(sets, 2, answers), [sets[2], sets[1]]);
  }
});

function practice(part, entries, answers) {
  const context = vm.createContext({Core, entries, answers, part, clearTimeout,
    document:{querySelectorAll:() => []}, icon:() => '', intro:() => '', renderMockHome:() => '', escape:String});
  const run = code => vm.runInContext(code, context);
  run(fs.readFileSync(require.resolve('../js/exam.js'), 'utf8'));
  run("examBanks[part] = {questions:entries, status:'ready'}; examState.answers = answers");
  return run;
}

test('Part 7 keeps 10 singles and 5 multiple passages and only retries within the depleted group', () => {
  const sets = Array.from({length:20}, (_, i) => ({id:`p7-${100+i}`, difficulty:2,
    setType:i < 12 ? 'single' : 'double', questions:[{type:'detail'}, {type:'topic'}]}));
  const answers = Object.fromEntries([0,1,2,3,12].map(i => [sets[i].id + '-2', answer(10-i)]));
  const run = practice(7, sets, answers);
  run("examTypeFilter[7] = 'detail'; makeExamSession(7, 'set')");
  const selected = Array.from(run('examSession.questions'));
  assert.equal(selected.length, 15);
  assert.equal(selected.filter(q => q.setType === 'single').length, 10);
  assert.deepEqual(selected.filter(q => answers[q.id + '-2']), [sets[3], sets[2]]);
  assert.match(run('renderExamHome()'), /안 푼 세트 15개/);
});

test('part cards and sessions share the filtered pool while wrong mode keeps only errors', () => {
  const entries = bank.slice(0, 3).concat({...bank[3],type:'tense'}, bank[40]);
  const run = practice(5, entries, {'p5-100':answer(5), 'p5-101':{...answer(1), correct:false}});
  run("examTypeFilter[5] = 'vocab'; examDifficulty = 1");
  assert.match(run('renderExamHome()'), /안 푼 문제 1개 · 안 푼 문제부터 나와요/);
  run("makeExamSession(5, 'set')");
  assert.equal(run('examSession.questions[0].id'), 'p5-102');
  run("makeExamSession(5, 'wrong')");
  assert.deepEqual(Array.from(run('examSession.questions')), [entries[1]]);
  run("examState.answers['p5-102'] = {correct:true, at:2, tries:1}");
  assert.match(run('renderExamHome()'), /모두 풀었어요 · 오래전에 푼 문제부터 다시 나와요/);
  run('examDifficulty = 3');
  assert.match(run('renderExamHome()'), /선택한 조건에 맞는 문제가 없어요/);
});
