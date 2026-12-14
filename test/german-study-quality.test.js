'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../core.js');
const Progress = require('../js/german-progress-data.js');
const Lex = require('../js/german-lexicon.js');
const aliases = require('../docs/german-reviewed-gloss-aliases.json');
const levels = ['a1','a2','b1','b2','c1','c2'];
const packs = levels.map(l => require('../packages/german-'+l+'.json'));
const get = (l, head) => packs[levels.indexOf(l)].words.find(w => w[0] === head);
const day = '2026-12-14';

test('correct noun and reflexive badges carry through cumulative levels', () => {
  for (const p of packs.slice(1)) {
    assert.ok(!p.wordInfo.sicher.reflexive);
    assert.ok(!p.wordInfo.vorsichtig.reflexive);
    assert.equal(p.wordInfo.merken.reflexive, true);
  }
  for (const p of packs.slice(2)) {
    assert.equal(p.wordInfo['das Möbel'].article,'das');
    assert.ok(!p.wordInfo['das Möbel'].pluralOnly);
    assert.deepEqual(p.wordInfo['das Möbel'].plural,['Möbel']);
    assert.match(get(p.cefr.toLowerCase(),'die Sechs')[1],/최하/);
    assert.match(get(p.cefr.toLowerCase(),'der Sechser')[1],/최고/);
  }
  assert.match(packs[0].wordInfo['das Jahr'].usage,/der Monat/);
  assert.match(packs[1].wordInfo.besonders.usage,/interessant/);
  assert.match(packs[2].wordInfo.aufnehmen.usage,/einen Kredit aufnehmen/);
});

test('all reviewed gloss updates retain exact learning identity and unfinished deck signature', () => {
  for (const a of aliases) {
    const containing = packs.filter(p=>p.words.some(w=>w[0]===a.head));
    assert.ok(containing.length,a.head);
    for (const p of containing) {
      const current=p.words.find(w=>w[0]===a.head), i=p.words.indexOf(current);
      assert.deepEqual(current.slice(0,3),[a.head,a.gloss,a.pos]);
      const old=[a.head,a.previousGloss,a.pos,current[3],current[4]];
      const id=Core.learningWordId(p.id,old);
      assert.equal(Core.learningWordId(p.id,current),id,a.head);
      assert.equal(Progress.historicalGloss(p.id,current),a.previousGloss,a.head);
      assert.equal(Progress.historicalGloss(p.id,[a.head,'무관한 뜻',a.pos]),undefined);
      const deck=p.words.slice(Math.floor(i/20)*20,Math.floor(i/20)*20+20);
      const legacyDeck=deck.map(w=>w===current?old:w);
      assert.equal(Core.cardDeckSignature(legacyDeck,p.id),Core.cardDeckSignature(deck,p.id),a.head);
      const state=Core.defaultState();
      Core.setLearningKnown(state,p.id,old,true,day);
      assert.ok(Core.learningKnown(state,p.id,current),a.head);
      const legacyLex=Lex.lookup(old,'de');
      if(legacyLex)assert.equal(Lex.lookup(current,'de')?.senses?.length??0,legacyLex.senses?.length??0,a.head);
      assert.equal(Progress.historicalGloss('custom-22',current),undefined);
    }
    if(containing.length>1){
      const state=Core.defaultState();
      const pkg=containing[0].id, id=Core.wordId(pkg,a.head);
      state.wrong[id]={pkg,en:a.head,ko:a.previousGloss,pos:a.pos,ex:'',exKo:'',miss:1,streak:0};
      const loaded=Core.loadState({getItem:()=>JSON.stringify(state),setItem(){}});
      const newest=containing.at(-1);
      const current=newest.words.find(w=>w[0]===a.head);
      const learningId=Core.learningWordId(newest.id,current);
      assert.equal(loaded.wrong[learningId]?.miss,1,a.head);
      assert.ok(Core.validLearningFields(loaded),a.head);
    }
  }
});

test('the two fragile German cloze corrections keep their fill-in exercises',()=>{
  for(const [level,head] of [['a2','die Kenntnisse'],['b2','verlesen']]){
    const task=Core.clozeExample(get(level,head),true);
    assert.ok(task,head);
    assert.ok(Core.clozeCorrect(task.answer,task.answer,true),head);
  }
});
