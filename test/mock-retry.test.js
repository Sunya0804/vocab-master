'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core.js');
const source = ['exam', 'mock'].map(name => fs.readFileSync(require.resolve('../js/' + name + '.js'), 'utf8')).join('\n');

function tab(misses, supportsSpeech = true) {
  const bank = structuredClone(require('../questions/mock/mock-1.json'));
  bank.parts[2][0].choiceOrder = [2, 0, 1];
  const context = vm.createContext({
    Core, bank, misses, supportsSpeech, clearTimeout,
    location:{hash:'#/exam/mock/1/retry'}, window:{scrollTo(){}},
    document:{hidden:false, querySelectorAll:()=>[], getElementById:()=>null},
    escape:String, icon:()=>'', intro:()=>'', back:()=>'', render(){},
    cancelSpeech(){}, haltListening(){}, listenVoices:()=>[{lang:'en-US',name:'English'}]
  });
  const run = code => vm.runInContext(code, context);
  run(source + `
    const loaded = mockUnits(bank);
    Object.assign(mockBanks[1], loaded, {status:'ready', revision:bank.revision});
    const answers = Object.fromEntries(loaded.items.slice(1).map(i => [i.no,i.storedAnswer]));
    for (const no of misses) delete answers[no];
    if (misses.includes(7)) answers[7] = (loaded.items[7].storedAnswer + 1) % 3;
    mockState.attempts.push({test:1, answers, at:1, lc:100-misses.filter(n=>n<=100).length,
      rc:100-misses.filter(n=>n>100).length, revision:bank.revision});
    mockState.progress[1] = {section:'rc', rcEndsAt:1, answers:{101:2}, unit:0};
    const before = JSON.stringify(mockState);
    const screen = () => renderMock(1,'retry');
    let audio;
    speakQueue = (queue, controls) => { audio = {queue, controls}; };
  `);
  return run;
}

test('review marks correct parts, units and individual siblings for filtering and handles perfect scores', () => {
  const html = tab([33])('renderMockResult(1)');
  assert.match(html, /틀린 문항만 보기/);
  assert.match(html, /href="#\/exam\/mock\/1\/retry">오답 다시 풀기/);
  assert.match(html, /mock-review-part" data-all-right><summary>Part 1/);
  assert.match(html, /mock-review-unit" data-all-right>/);
  assert.match(html, /<span data-all-right>32번 정답<\/span><span>33번 오답<\/span>/);
  const perfect = tab([])('renderMockResult(1)');
  assert.doesNotMatch(perfect, /오답 다시 풀기/);
  assert.match(perfect, /다시 풀 오답이 없어요/);
});

test('retry uses original question order and numbering, preserves wrong and unanswered items and isolates the score', () => {
  const run = tab([148, 132, 101, 72, 33, 7, 1], false);
  run('readyMockPhotos.add(loaded.items[1].unit.entry.image)');
  for (const no of [1, 7, 33, 72, 101, 132, 148]) {
    const html = run('screen()');
    assert.doesNotMatch(html, /mock-timer|mock-submit|mock-sheet/);
    assert.deepEqual([...new Set([...html.matchAll(/data-action="mock-answer" data-no="(\d+)"/g)].map(m=>+m[1]))], [no]);
    if (no <= 100) assert.match(html, /대본/);
    if (no === 132) assert.match(html, /reading-blank is-active">\(132\)/);
    if (no >= 131) assert.match(html, /id="mock-passage"/);
    run(`advanceMockRetry(${no})`);
    assert.equal(run('mockRun.retry.current.no'), no);
    run(`answerMock(${no}, (loaded.items[${no}].q.answer + ${no === 101 ? 1 : 0}) % 4)`);
    assert.match(run('screen()'), /aria-pressed="true" aria-label=/);
    run(`advanceMockRetry(${no}); advanceMockRetry(${no})`);
  }
  assert.match(run('screen()'), /6\/7 맞힘/);
  assert.equal(run('JSON.stringify(mockState) === before'), true);
});

test('LC replays the dialogue with only the missed question and never advances or saves on audio completion', async () => {
  const run = tab([33, 34]);
  await run('screen(); playMock()');
  assert.equal(run('audio.queue.length'), run('loaded.items[33].unit.entry.script.length + 1'));
  assert.match(run('audio.queue.at(-1).text'), /^Question 33\./);
  run('audio.controls.done()');
  assert.equal(run('mockRun.playing'), false);
  assert.equal(run('mockRun.retry.current.no'), 33);
  await run('playMock()');
  run('answerMock(33,0); advanceMockRetry(33)');
  assert.equal(run('audio.controls.active()'), false);
  await run('playMock()');
  assert.match(run('audio.queue.at(-1).text'), /^Question 34\./);
  run('audio.controls.fail()');
  assert.match(run('screen()'), /대본/);
  assert.equal(run('JSON.stringify(mockState) === before'), true);
});

test('review explains correct answers too, and retry shows the verdict right after answering', () => {
  const run = tab([7, 150]);
  const html = run('renderMockResult(1)');
  // Part 5 (101–130) had no misses and used to be skipped; now it is listed with explanations.
  assert.match(html, /101번 · 정답 · 내 답/);
  assert.match(html, /class="mock-review-item" data-all-right/);
  assert.match(html, /7번 · 오답/);
  run('screen()');
  assert.doesNotMatch(run('screen()'), /mock-retry-feedback/);
  run('answerMock(7, 0)');
  const after = run('screen()');
  assert.match(after, /mock-retry-feedback/);
  assert.match(after, /7번 · (정답|오답) · 내 답/);
  assert.match(after, /data-action="mock-answer" data-no="7"[^>]*disabled/);
});
