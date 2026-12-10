'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Core = require('../core.js');
const root = path.join(__dirname,'..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const load = id => JSON.parse(read('packages/'+id+'.json'));
const wordOf = (pkg, head) => pkg.words.find(w=>w[0]===head);

function env(books) {
  const context = vm.createContext({
    Core, console, document:{querySelector:()=>null}, window:{}, Date, Set, Map, URL
  });
  for (const f of ['js/english-details-data.js','js/german-lexicon.js','js/lexical-details.js']) vm.runInContext(read(f),context,{filename:f});
  context.fixtureBooks = books;
  vm.runInContext(read('js/shared.js') + `
    Core=globalThis.Core;
    builtins=fixtureBooks; state=Core.defaultState();
    globalThis.rc={sensesHTML,wordGrammarHTML,wordRelHTML,wordHTML,additionalSenses};
  `,context,{filename:'shared.js'});
  return {rc:context.rc,api:context.VocabLexical};
}
test('TOEIC Day 2 bottle gains the noun; 수능 bottle retains the noun and adds the verb', () => {
  const toeic=load('toeic'), suneung=load('suneung');
  const t=wordOf(toeic,'bottle'), s=wordOf(suneung,'bottle');
  const {rc,api}=env([toeic,suneung]);
  assert.equal(Math.floor(toeic.words.indexOf(t)/20)+1,2);
  assert.deepEqual(t.slice(0,3),['bottle','병에 담다','동']);
  assert.deepEqual(s.slice(0,3),['bottle','병','명']);
  const tn=api.senseRows(api.lookup(t,'toeic'));
  const sv=api.senseRows(api.lookup(s,'suneung'));
  assert.ok(tn.some(([pos,meaning])=>pos==='명'&&meaning==='병'));
  assert.ok(sv.some(([pos,meaning])=>pos==='동'&&meaning.includes('병에 담다')));
  assert.match(rc.sensesHTML(t,true,false,'toeic'),/class="word-senses" data-meaning hidden/);
  assert.match(rc.sensesHTML(t,false,false,'toeic'),/품사 명/);
  assert.equal(api.lookup(['bottle','다른 뜻','동'],'toeic'),null);
  assert.equal(api.lookup(t,'imported'),null);
  const oldId=Core.wordId('toeic',t[0]);
  const fixture={id:'toeic',words:[t]};
  const match=Core.searchWords([fixture],'bottle '+tn[0][3],(w,id)=>rc.additionalSenses(w,id).flat());
  assert.equal(match.length,1);
  assert.equal(Core.wordId('toeic',match[0].word[0]),oldId);
});
test('German die Bank associates each sense with its own plural and hides the grammar when asked', () => {
  const de=load('german-a1'), t=wordOf(de,'die Bank');
  assert.ok(t);
  const {rc,api}=env([de]);
  assert.ok(api.lookup(t,de.id));
  const html=rc.wordGrammarHTML(t,de.id,true);
  assert.match(html,/data-meaning hidden/);
  assert.match(html,/여성/);
  assert.match(html,/은행<\/b>[^<>]*Banken/);
  assert.match(html,/벤치<\/b>[^<>]*Bänke/);
  assert.doesNotMatch(html,/Banken \/ Bänke/);
  assert.equal(api.lookup(t,'toeic'),null);
  assert.equal(api.lookup(['der Bank',t[1],t[2]],de.id),null);
});
test('search accepts supplemental fields without folding them into stored meanings', () => {
  const words=[['record','기록','명']], pkg={id:'toeic',words};
  assert.equal(Core.searchWords([pkg],'녹음하다').length,0);
  assert.equal(Core.searchWords([pkg],'녹음하다',()=>['녹음하다']).length,1);
  assert.equal(Core.searchWords([pkg],'녹음하다',()=>['작성하다']).length,0);
  assert.equal(Core.searchWords([pkg],'녹음하다').length,0);
  assert.equal(words[0][1],'기록');
});
test('German relations preserve direction and meaning context while verb grammar shows separability and case', () => {
  const de=load('german-c2'), {rc,api}=env([de]);
  const anfangen=wordOf(de,'anfangen'), schließen=wordOf(de,'schließen'), öffnen=wordOf(de,'öffnen');
  const grammar=rc.wordGrammarHTML(anfangen,de.id);
  assert.match(grammar,/분리 동사/);
  assert.match(grammar,/hat angefangen/);
  assert.match(grammar,/mit \+ 3격/);
  const relates=rc.wordRelHTML(anfangen,de.id);
  assert.match(relates,/시작하다.*유의어.*starten/);
  assert.match(rc.wordRelHTML(schließen,de.id),/닫다.*반의어.*öffnen/);
  assert.match(rc.wordRelHTML(öffnen,de.id,true),/data-meaning hidden/);
  assert.equal(api.lookup(['anfangen','전혀 다른 뜻','동'],de.id),null);
  const rat=wordOf(de,'der Rat'), ratGrammar=rc.wordGrammarHTML(rat,de.id);
  assert.match(ratGrammar,/조언<\/b>[^<>]*단수/);
  assert.match(ratGrammar,/평의회<\/b>[^<>]*Räte/);
  assert.doesNotMatch(ratGrammar,/Räte \/ Ratschläge/);
});
