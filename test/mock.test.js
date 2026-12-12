'use strict';

// Check each published mock and the development fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../core.js');
const root = path.join(__dirname, '..');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok', name); };
const COUNTS = {1:6, 2:25, 3:13, 4:10, 5:30, 6:4, 7:15};

// MOCK_RANGE=66-75 checks only those drafts (before Core.mockTestCount is raised).
const [lo, hi] = (process.env.MOCK_RANGE || `1-${Core.mockTestCount}`).split('-').map(Number);
const files = Array.from({length:hi - lo + 1}, (_, i) => [lo + i, `questions/mock/mock-${lo + i}.json`]);
files.push([1, 'test/fixtures/mock-1.json']);

const readJs = file => fs.readFileSync(path.join(root, 'js', file), 'utf8');
const {validateBank, formatReading} = vm.runInNewContext(readJs('exam.js') + readJs('mock.js') + `
  ({validateBank: validMockTest, formatReading: readingPassage})`, {
  Core, isObject:value=>!!value && typeof value==='object' && !Array.isArray(value), escape:String
});
const readBank = n => JSON.parse(fs.readFileSync(path.join(root, 'questions/mock', `mock-${n}.json`), 'utf8'));

const publishedPhotos = new Set();
for (const [n, file] of files) test(`${file}: test ${n}, part counts, 200 questions, answers, Part 1 images`, () => {
  const data = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  assert.ok(validateBank(data, n), `app rejected ${file}`);
  assert.equal(data.version, 1);
  assert.equal(data.test, n);
  if (n > 20) assert.doesNotMatch(JSON.stringify(data), /[?]{3,}|\uFFFD/, 'damaged text');
  let total = 0;
  const ids = new Set();
  for (const [part, count] of Object.entries(COUNTS)) {
    const list = data.parts[part];
    assert.ok(Array.isArray(list), `part ${part} list`);
    assert.equal(list.length, count, `part ${part} count`);
    const displayedKeys = [];
    for (const item of list) {
      assert.match(item.id, new RegExp(`^m-p${part}-${n}-\\d+$`), `id ${item.id}`);
      assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
      ids.add(item.id);
      if (item.test !== undefined) assert.equal(item.test, n, `test field ${item.id}`);
      const questions = item.questions || [item];
      if (part === '3' || part === '4') assert.equal(questions.length, 3, item.id);
      if (part === '6') assert.equal(questions.length, 4, item.id);
      for (const q of questions) {
        const choices = part === '2' ? 3 : 4;
        assert.equal(q.choices.length, choices, `${item.id} choices`);
        assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < choices, `${item.id} answer`);
        if (q.choiceOrder !== undefined) {
          assert.deepEqual(q.choiceOrder.slice().sort(), q.choices.map((_, i) => i), `${item.id} choice permutation`);
        }
        displayedKeys.push(q.choiceOrder?.indexOf(q.answer) ?? q.answer);
      }
      total += questions.length;
      if (part === '1') {
        assert.ok(item.image, `${item.id} has an image path`);
        const photo = fs.statSync(path.join(root, item.image), {throwIfNoEntry:false});
        assert.ok(photo?.isFile() && photo.size > 0, `${item.id} image ${item.image}`);
        if (n > 20) {
          assert.match(item.image, new RegExp(`^images/mock/m1-${n}-[1-6](?:-v[2-9]\\d*)?\\.webp$`));
          assert.ok(!publishedPhotos.has(item.image), `reused image path ${item.image}`);
          publishedPhotos.add(item.image);
        }
      }
    }
    if (file.startsWith('questions/mock/')) assert.doesNotMatch(displayedKeys.join(''), /([0-3])\1{3,}|([0-3]{2})\2{2,}|([0-3]{3})\3{2,}|([0-3]{4})\4{2,}/, `Part ${part} repeats its displayed answer key`);
  }
  assert.equal(total, 200, 'questions');
  const lc = ['1', '2', '3', '4'].reduce((sum, part) => sum + data.parts[part].reduce((s, item) => s + (item.questions || [item]).length, 0), 0);
  assert.equal(lc, 100, 'LC questions');
});

test('mock accepts known legacy metadata only with complete, renderable content', () => {
  const data22 = readBank(22), notice = data22.parts[7][4];
  assert.match(formatReading(notice, 7, true, -1).translation, /브린들무어 워터/);
  notice.passagesKo[0].heading = notice.passagesKo[0].heading[0];
  assert.equal(validateBank(data22, 22), false, 'invalid heading still fails');

  const data49 = readBank(49), form = data49.parts[7][10];
  const rendered = formatReading(form, 7, true, -1);
  assert.match(rendered.direction, /notice and form excerpt/);
  assert.match(rendered.passage, /four items/);
  assert.match(rendered.translation, /네 가지 품목/);
  form.passages[1].type = 'form';
  assert.equal(validateBank(data49, 49), false, 'a tabular form still needs a table');
  form.passages[1].type = 'form-notes';
  form.passages[1].body = [];
  assert.equal(validateBank(data49, 49), false, 'a form excerpt needs its body');

  const data70 = readBank(70), ad = data70.parts[7][13].passages.find(p => p.type === 'ad');
  ad.table[1].pop();
  assert.equal(validateBank(data70, 70), false, 'ragged optional tables still fail');

  const data82 = readBank(82), set = data82.parts[3][1];
  set.questions[0].type = 'not-a-type';
  assert.equal(validateBank(data82, 82), false, 'unknown metadata still fails');
  set.questions[0].type = 'where';
  set.script[0].t = '';
  assert.equal(validateBank(data82, 82), false, 'missing listening content still fails');
});

test('mock choice order preserves stored answers across questions, LC narration and results', () => {
  const readJs = file => fs.readFileSync(path.join(root, 'js', file), 'utf8');
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions/mock/mock-36.json'), 'utf8'));
  const index = data.parts[2].findIndex(q => q.choiceOrder && q.choiceOrder.indexOf(q.answer) !== q.answer);
  assert.ok(index >= 0);
  const raw = data.parts[2][index];
  const no = 7 + index;
  let saved;
  const context = {
    Core, data, no,
    isObject: value => !!value && typeof value === 'object' && !Array.isArray(value),
    location:{hash:'#/exam'},
    storage:{getItem:()=>null, setItem:(_, text) => { saved = JSON.parse(text); }},
    escape:String,
    noteActivity:() => {}
  };
  const result = vm.runInNewContext(readJs('exam.js') + readJs('mock.js') + `
    if (!validMockTest(data, 36)) throw Error('Expected a valid bank');
    const {items} = mockUnits(data);
    const item = items[no];
    mockBanks[36].items = items;
    mockRun = {test:36,route:'#/exam/mock/36'};
    mockState.progress[36] = {section:'lc',answers:{[no]:data.parts[2][no-7].answer}};
    const progress = mockState.progress[36];
    const picked = pickedMockChoice(item, progress.answers);
    const choices = mockChoices(item, progress, false);
    const narration = examAudioQueue(2, item.unit.entry, [], no);
    const before = Core.examBreakdown(items, progress.answers).parts.find(row => row.part === 2).right;
    answerMock(no, item.q.answer);
    const after = Core.examBreakdown(items, progress.answers).parts.find(row => row.part === 2).right;
    ({picked, choices, narration, before, after, display:item.q});
  `, context);
  const key = raw.choiceOrder.indexOf(raw.answer);
  assert.equal(result.picked, key);
  assert.match(result.choices, new RegExp(`mock-choice-${no}-${key}" class="choice exam-choice is-picked`));
  assert.equal(result.display.choices[key], raw.choices[raw.answer]);
  assert.equal(result.display.ko.choices[key], raw.ko.choices[raw.answer]);
  assert.ok(result.display.explain.includes(`(${String.fromCharCode(65 + key)})`));
  assert.equal(result.narration[key + 1].text, `(${String.fromCharCode(65 + key)}) ${raw.choices[raw.answer]}`);
  assert.deepEqual([result.before, result.after], [1, 1]);
  assert.equal(saved.progress[36].answers[no], raw.answer);
});

console.log(`${passed} passed`);

// In the browser shared.js declares `let Core` (assigned only in init), shadowing core.js's global while mock.js loads.
{
  const listed = vm.runInNewContext('let Core;\n' + fs.readFileSync(path.join(root, 'js/mock.js'), 'utf8') + '\nMOCK_TESTS.length', {Core, console});
  assert.equal(listed, Core.mockTestCount, 'the mock list covers every published test');
  console.log('ok - mock list length follows Core.mockTestCount before init');
}

// 65 tests fold: touched tests plus the first untouched ones stay visible, the rest sit in a closed <details>.
{
  const src = fs.readFileSync(path.join(root, 'js/mock.js'), 'utf8');
  const html = vm.runInNewContext(src + `
    mockState.progress[40] = {section:'lc', answers:{1:0}};
    for (const n of MOCK_TESTS) mockBanks[n].status = 'available';
    const closed = renderMockHome(); mockListOpen = true;
    [closed, renderMockHome()]`, {Core, console, escape:String, storage:{getItem:() => null}});
  const visible = html[0].split('<details')[0];
  assert.deepEqual([...visible.matchAll(/data-mock-test="(\d+)"/g)].map(m => +m[1]), [1, 2, 3, 4, 40]);
  assert.match(html[0], new RegExp(`<details class="mock-more" data-mock-more><summary>나머지 ${Core.mockTestCount - 5}회 펼쳐 보기`));
  assert.match(html[1], /data-mock-more open>/, 'an opened list stays open on re-render');
  console.log('ok - mock home folds the long test list');
}

// Legacy backups come from before a bank had editorial revision metadata.
{
  const readJs = file => fs.readFileSync(path.join(root, 'js', file), 'utf8');
  const data = JSON.parse(fs.readFileSync(path.join(root, 'questions/mock/mock-37.json'), 'utf8'));
  const old = {test:37, at:0, lc:1, rc:0, answers:{15:data.parts[2][8].answer}};
  const draft = {section:'lc', unit:0, rcEndsAt:null, answers:old.answers};
  const updated = {attempts:[old,{...old,revision:1}], progress:{37:draft}};
  assert.ok(Core.validMockState(updated));
  const out = vm.runInNewContext(readJs('exam.js') + readJs('mock.js') + `
    const dataR1 = {...data, revision:1};
    const loaded = mockUnits(dataR1);
    mockBanks[37].items = loaded.items;
    mockBanks[37].units = loaded.units;
    mockBanks[37].status = 'ready';
    mockBanks[37].revision = 1;
    mockState.attempts = [old];
    const history = renderMockResult(37);
    const newHelp = mockRevisionNotice({...old, revision:1}, mockBanks[37]);
    const oldDraft = mockRevisionNotice(draft, mockBanks[37], true);
    mockState.progress[37] = draft;
    submitMock(37, true);
    const resumed = mockState.attempts.at(-1);
    ({history, newHelp, oldDraft, resumed, revisions:[
      validMockTest(dataR1, 37), validMockTest({...data, revision:-1}, 37),
      validMockTest({...data, revision:'1'}, 37)
    ]});
  `, {
    Core, data, old, draft,
    isObject:value=>!!value && typeof value==='object' && !Array.isArray(value),
    escape:String, icon:()=>'', back:()=>'', intro:()=>'', day:()=>'', toast:()=>{},
    location:{hash:'#/exam/mock/37/result'}, clearTimeout:()=>{}, clearInterval:()=>{},
    storage:{getItem:()=>null, setItem:()=>{}}, haltListening:()=>{}, supportsSpeech:false
  });
  assert.match(out.history, /응시 당시와 현재 문제판이 달라요/);
  assert.match(out.history, /LC 1\/100/);
  assert.equal(out.newHelp, '');
  assert.match(out.oldDraft, /저장된 선택은 유지/);
  assert.equal(out.resumed.lc, 1);
  assert.equal(out.resumed.revision, 0);
  assert.equal(out.resumed.answers[15], old.answers[15]);
  assert.deepEqual(Array.from(out.revisions),[true,false,false]);
  console.log('ok - unchanged scoring and revision notice for an older attempt or draft');
}
