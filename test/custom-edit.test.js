'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core');

const id = 'custom-1234', key = id + ':review', changed = id + ':inspect';
const updated = ['inspect', '검사하다', '동', 'We inspect the work.', '작업을 검사한다.'];
const records = ['known','wrong','confused','clozeUnknown','review','stars'];

function editor() {
  const seed = Core.defaultState();
  const words = [['review','검토하다','동','We review the work.','작업을 검토한다.'],['format','형식']];
  seed.custom.push({id, name:'업무', desc:'직접 가져온 단어장', words});
  Core.recordClozeAnswer(seed, id, words[0], false, '2026-01-01', {unknown:true});
  Core.recordConfused(seed, id, words[0], '2026-01-01');
  Core.toggleStar(seed, id, words[0]);
  seed.wrong[key].streak = 1;
  seed.known[key] = seed.known[id + ':format'] = true;
  seed.progress[id + ':0'] = {studied:true,best:80};
  seed.cardDrafts[id + ':0'] = {version:1,pkg:id,unit:'0',token:'start',updatedAt:10,
    total:2,deck:Core.cardDeckSignature(words),answers:['known']};
  const disk = new Map([['vocab-master-learning-v2',JSON.stringify(seed)]]);
  let fail = false;
  const io = {
    getItem:k=>disk.get(k) ?? null, removeItem:k=>disk.delete(k),
    setItem(k,v) {
      if (fail && k === 'vocab-master-preferences-v1') throw Error('quota');
      disk.set(k,v);
    }
  };
  const ctx = vm.createContext({
    core:Core, io, updated, confirm:()=>true, setTimeout(){}, clearTimeout(){},
    window:{addEventListener(){}}, document:{querySelector:()=>({}), addEventListener(){}}
  });
  const run = code => vm.runInContext(code,ctx);
  for (const file of ['shared','settings']) run(fs.readFileSync(require.resolve('../js/' + file), 'utf8'));
  run(`
    Core = core; storage = io; learningStorage = openLearningStore(io);
    preferenceStorage = {getItem:()=>null, setItem:(k,v)=>io.setItem(PREFERENCE_KEY,v)};
    state = loadSavedState(); selectedPackage = state.custom[0].id;
    const edit = (word, name='업무') => saveCustomEdit(state.custom[0],name,0,word);
  `);
  return {run, disk, fail:()=>{ fail = true; }, read:()=>run('Core.loadState(studyStore())')};
}

test('renaming a package preserves its ID and all study data', () => {
  const {run, read} = editor(), before = read();
  assert.equal(run("edit(state.custom[0].words[0], ' 새 이름 ')"), '');
  before.custom[0].name = '새 이름';
  assert.deepEqual(read(), before);
});

test('renaming a word moves learning data, refreshes snapshots and preserves draft and graduation', () => {
  const {run,read} = editor(), before = read();
  assert.equal(run('edit(updated)'), '');
  const after = read();
  for (const field of records) {
    assert.equal(after[field][key], undefined);
    assert.ok(after[field][changed], field);
    if (field !== 'known') assert.equal(after[field][changed].en, 'inspect');
  }
  assert.deepEqual(after.review[changed], {...before.review[key],en:'inspect'});
  assert.deepEqual(after.custom[0].words[0], updated);
  assert.equal(after.confused[changed].ko, '검사하다');
  assert.equal(after.wrong[changed].ex, updated[3]);
  assert.equal(after.clozeUnknown[changed].exKo, updated[4]);
  assert.deepEqual(after.progress, before.progress);
  assert.deepEqual(Core.cardDraftFor(after,id,'0',after.custom[0].words).answers,['known']);
  Core.recordAnswer(after,id,updated,true,'2026-01-02');
  assert.equal(after.wrong[changed], undefined);
});

test('changing a gloss and clearing an example keeps the history except an unusable cloze', () => {
  const {run,read} = editor();
  assert.equal(run("edit(['review','살피다','동'])"), '');
  const state = read();
  assert.equal(state.clozeUnknown[key], undefined);
  assert.equal(state.wrong[key].ko, '살피다');
  assert.equal(state.wrong[key].ex, '');
  assert.equal(state.wrong[key].streak,1);
  assert.ok(state.review[key]);
});

test('deletion removes just that word and invalidates the shifted card draft', () => {
  const {run,read} = editor(), before = read();
  assert.equal(run('edit(null)'), '');
  const state = read();
  assert.deepEqual(state.custom[0].words,[['format','형식']]);
  assert.equal(state.known[id + ':format'],true);
  for (const field of records) assert.equal(state[field][key],undefined);
  assert.equal(state.cardDrafts[id + ':0'],undefined);
  assert.deepEqual(state.activity,before.activity);
});

test('empty fields and duplicate headwords cannot overwrite another word', () => {
  const {run,read} = editor(), before = read();
  for (const call of ["edit(updated,'  ')", "edit(['FORMAT','형식'])", "edit([' ','뜻'])", "edit(['term',' '])"])
    assert.ok(run(call));
  assert.deepEqual(read(),before);
});

test('late preference failure restores memory and exact storage bytes for edits and deletions', () => {
  for (const call of ["edit(updated,'새 이름')", 'edit(null)', 'deletePackage(selectedPackage)']) {
    const {run,disk,fail} = editor(), before = new Map(disk), original = run('JSON.stringify(state)');
    fail();
    run(call);
    assert.equal(run('JSON.stringify(state)'),original);
    assert.equal(run('selectedPackage'),id);
    assert.deepEqual(disk,before);
  }
});
