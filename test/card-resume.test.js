'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const Core = require('../core.js');

const words = [['light','빛','명'],['light','가벼운','형'],['the lamp','램프','명']];
const signature = Core.cardDeckSignature(words);
const draft = {version:1,pkg:'demo',unit:'0',token:'draft-in-progress',updatedAt:42,answers:['unknown','confused'],deck:signature,total:words.length};
const stateWith = draft => ({...Core.defaultState(),cardDrafts:{'demo:0':draft}});
const roundTrip = data => Core.loadState({getItem:() => JSON.stringify(data),setItem(){}});
test('same-word homographs and canonical unit route match only the exact ordered deck', () => {
  const loaded = roundTrip(stateWith(draft));
  assert.deepEqual(Core.cardDraftFor(loaded,'demo','00',words),draft);
  assert.equal(Core.cardDraftFor(loaded,'english','0',words),null);
  assert.equal(Core.cardDraftFor(loaded,'demo','1',words),null);
  assert.equal(Core.cardDraftFor(loaded,'demo','t0',words),null);
  assert.equal(Core.cardDraftFor(loaded,'demo','0',[words[1],words[0],words[2]]),null);
  assert.equal(Core.cardDraftFor(loaded,'demo','0',[...words.slice(0,2),['the lamp','전등','명']]),null);
  assert.equal(Core.cardDraftFor(loaded,'demo','0',words.slice(0,1)),null);
  assert.equal(Core.cardDeckSignature(null),null);
});
test('old backups load without drafts; malformed drafts are discarded without changing graded records', () => {
  const old = Core.defaultState();
  delete old.cardDrafts;
  old.progress['demo:0']={studied:true,best:85};
  assert.deepEqual(roundTrip(old).cardDrafts,{});
  for (const patch of [{unit:'00'},{pkg:'different'},{pkg:'__proto__',version:2},{total:2},{deck:undefined},{answers:[]},{answers:['invalid']},{token:'?'},{updatedAt:0}]) {
    const payload={...old,cardDrafts:{'demo:0':{...draft,...patch}}};
    assert.equal(Core.validLearningFields(payload),false);
    const loaded=roundTrip(payload);
    assert.deepEqual(loaded.cardDrafts,{});
    assert.deepEqual(loaded.progress,old.progress);
  }
  assert.equal(Core.validLearningFields(stateWith(draft)),true);
});
test('merge keeps quiz best independent of card draft and does not resurrect removed drafts', () => {
  const base = stateWith(draft);
  const local = {...base,cardDrafts:{}};
  const remote = {...base,progress:{'demo:0':{studied:true,best:95}}};
  const merged = Core.mergeState(base,local,remote);
  assert.deepEqual(merged.cardDrafts,{});
  assert.deepEqual(merged.progress,remote.progress);
  assert.deepEqual(Core.mergeState(base,base,local).cardDrafts,{});
  const later={...base,cardDrafts:{'demo:0':{...draft,answers:['known'],updatedAt:43}}};
  assert.deepEqual(Core.mergeState(base,later,remote).cardDrafts,later.cardDrafts);
});
