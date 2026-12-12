'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {explain}=require('../js/cloze-feedback.js');
test('polite contrasts with honest, sincere, and true in familiar contexts',()=>{
 const base={answer:'polite',head:'polite',lang:'en-US'};
 for(const [input,gloss] of [['honest','정직'],['sincere','진심'],['true','사실']]){
   const info=explain({...base,input});assert.ok(info.meaning.includes(gloss));
   assert.ok(info.example);assert.match(info.targetNote,/예의/);
 }
});
test('spacing, exact known expressions, and unverified words are distinct',()=>{
 assert.deepEqual(explain({input:'followingweek',answer:'following week',lang:'en-US'}),{spacing:true});
 assert.equal(explain({input:' We   can ',answer:'we can',lang:'en-US'}),null);
 const books=[{words:[['generous','너그러운','형','a generous offer','관대한 제안']]}];
 const found=explain({input:'Generous',answer:'polite',lang:'en-GB',books});
 assert.equal(found.meaning,'너그러운');assert.equal(found.example,'a generous offer');
 const unknown=explain({input:'qzabunknown',answer:'polite',lang:'en-US',books});
 assert.equal(unknown.unknown,true);assert.equal(unknown.meaning,undefined);
});
test('German article lookup preserves distinct attested senses and never fabricates a gloss',()=>{
 const books=[{name:'독일어',words:[['die Bank','은행','명','Die Bank öffnet heute.', '은행은 오늘 문을 연다.',
   [null,['벤치','Sie sitzt auf der Bank.','그녀는 벤치에 앉아 있다.']]]]}];
 const found=explain({input:'Bank',answer:'Haus',lang:'de-DE',books});
 assert.equal(found.meaning,'은행');assert.equal(found.other[0].meaning,'벤치');
 assert.equal(explain({input:'Banke',answer:'Haus',lang:'de-DE',books}).unknown,true);
});
