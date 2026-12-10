'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const lex=require('../js/german-lexicon.js');
const packages=['a1','a2','b1','b2','c1','c2'].map(level=>require('../packages/german-'+level+'.json'));
const largest=packages[5];
const find=head=>largest.words.find(w=>w[0]===head);
const get=head=>lex.lookup(find(head),'de-DE');
const text=s=>typeof s==='string' && s.length && s.trim()===s;
test('census covers all cumulative card positions without case folding, added quiz rows or duplicate ids',()=>{
  assert.deepEqual(packages.map(p=>p.words.length),[820,1579,3620,3868,4099,4371]);
  assert.equal(new Set(largest.words.map(w=>w[0])).size,4371);
  const seen=new Map();
  let slots=0;
  for(const pkg of packages) {
    for(const [idx,row] of pkg.words.entries()) {
      assert.deepEqual(row,largest.words[idx]); assert.equal(row.length,5);
      const e=lex.lookup(row,pkg.lang);if(!e)continue;
      slots++;seen.set(e.head,e);
      assert.deepEqual([e.head,e.gloss,e.pos],row.slice(0,3));
      assert.ok(e.senses?.length||e.relations?.length||e.grammar);
      for(const s of e.senses||[]) {
        assert.equal(s.length,4);assert.ok(s.every(text));assert.ok(/[가-힣]/u.test(s[3]));
      }
      if(e.grammar) {
        const g=e.grammar;
        if('separable' in g)assert.equal(typeof g.separable,'boolean');
        for(const k of ['perfect','complement','usage'])if(k in g)assert.ok(text(g[k]));
        for(const b of g.bySense||[]) {
          assert.ok(text(b.gloss));assert.match(b.article,/^(der|die|das)$/);
          assert.ok((b.plural?.length && b.plural.every(text))||b.singularOnly===true);
        }
      }
      for(const r of e.relations||[]) {
        assert.ok(text(r.gloss)&&text(r.pos)&&text(r.note));
        const targets=[...(r.syn||[]),...(r.ant||[]),...(r.confuse||[])];
        assert.ok(targets.length);
        for(const term of targets){assert.equal(term.length,3);assert.ok(term.every(text));assert.notEqual(term[0],e.head);}
      }
    }
  }
  assert.equal(seen.size,707);
  assert.equal([...seen.values()].reduce((n,e)=>n+(e.senses||[]).length,0),93);
  assert.ok(slots>seen.size);
  for(const row of [find('laut'),find('die Mutter')]) {
    assert.equal(lex.lookup([row[0], '다른 뜻', row[2]],'de'),null);
    assert.equal(lex.lookup([row[0],row[1],'가짜 품사'],'de'),null);
    assert.equal(lex.lookup(row,'en-US'),null);assert.equal(lex.lookup(row,null),null);
  }
  assert.equal(lex.lookup(['die mutter','어머니','명'],'de'),null);
  assert.equal(lex.lookup(null,'de'),null);
});
test('number, false friends, split verb and reflexive contrast are meaning-specific',()=>{
  const forms=(head)=>get(head).grammar.bySense;
  assert.deepEqual(forms('die Mutter').map(s=>s.plural),[['Mütter'],['Muttern']]);
  assert.deepEqual(forms('die Bank').map(s=>s.plural),[['Banken'],['Bänke']]);
  assert.equal(forms('der Rat')[0].singularOnly,true);assert.deepEqual(forms('der Rat')[1].plural,['Räte']);
  assert.deepEqual(forms('der Stock').map(s=>s.plural),[['Stöcke'],['Stock']]);
  assert.ok(largest.wordInfo['die Eltern'].pluralOnly);assert.match(get('die Eltern').grammar.usage,/여성 단수가 아니라 복수/);
  assert.ok(get('die Leiter').relations.some(r=>r.confuse?.[0][0]==='der Leiter'));
  assert.equal(get('abfahren').grammar.separable,true);assert.equal(get('verstehen').grammar.separable,false);
  assert.ok(!('separable' in get('übersetzen').grammar));
  assert.match(get('übersetzen').grammar.complement,/hat übersetzt.*hat uns übergesetzt/);
  assert.match(get('freuen').grammar.complement,/sich auf.*sich über/);
  for(const [h,pos] of [['laut','전'],['erfahren','형'],['sieben','동'],['betreten','형']]){
    assert.ok(get(h).senses.some(s=>s[0]===pos));
  }
  assert.ok(get('die Steuer').relations.some(r=>r.confuse?.some(t=>t[0]==='das Steuer')));
  assert.ok(!get('die Steuer').senses?.some(s=>s[1].includes('운전대')));
  assert.equal(get('abonnieren')?.grammar?.separable,undefined);
});
test('browser and CommonJS share the exact-match contract',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../js/german-lexicon.js'),'utf8'),ctx);
  assert.equal(ctx.VocabGermanLexicon.lookup(find('der Rat'),'de-DE').head,'der Rat');
  assert.equal(ctx.VocabGermanLexicon.lookup(find('der Rat'),'en'),null);
});
