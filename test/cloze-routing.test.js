'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const path=require('node:path'),routing=require('../js/cloze-routing'),manifest=require('../data/cloze-lookup.json');
test('all bundled books route without false negatives; generated index stays current',()=>{
 const output=execFileSync(process.execPath,[path.join(__dirname,'..','scripts','build-cloze-lookup.cjs'),'--check'],{encoding:'utf8'});
 const audit=JSON.parse(output);assert.equal(audit.rows,29161);assert.equal(audit.eligibleRows,27951);
 assert.ok(audit.uniquePromptExamples.en>10000);assert.ok(audit.uniquePromptExamples.de>4000);
});
test('article aliases are restricted to German nouns; routing never crosses languages',()=>{
 assert.deepEqual(routing.keys('die Bank','de','명'),['die bank','bank']);
 assert.deepEqual(routing.keys('die casting','en','명'),['die casting']);
 assert.ok(routing.candidates(manifest,'Haus','de').includes('german-a1'));
 assert.ok(routing.candidates(manifest,'following week','en').includes('toeic'));
 assert.ok(routing.candidates(manifest,'Bank','en').every(id=>!id.startsWith('german-')));
});
