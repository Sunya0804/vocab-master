'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const input = process.argv.slice(2).find(arg => arg !== '--check') || path.join(root, 'docs/lexical-audit/en-additions.json');
const additions = JSON.parse(fs.readFileSync(input, 'utf8'));
const output = {};
for (const id of ['toeic', 'suneung', 'teps']) {
  const {words} = JSON.parse(fs.readFileSync(path.join(root,'packages',id+'.json'),'utf8'));
  const records = additions[id];
  if (!records || Array.isArray(records)) throw Error('Missing package: '+id);
  output[id] = {};
  for (const [number, item] of Object.entries(records)) {
    const word = /^\d+$/.test(number) && words[Number(number)];
    if (!word || item.head !== word[0] || item.gloss !== word[1] || item.pos !== word[2]) throw Error('Stale package row: '+id+':'+number);
    const k = JSON.stringify(word.slice(0, 3));
    if (Object.hasOwn(output[id], k) && JSON.stringify(output[id][k]) !== JSON.stringify(item)) throw Error('Ambiguous row: '+id+':'+number);
    if (!Array.isArray(item.senses) || !item.senses.length || item.senses.some(s => !Array.isArray(s) || s.length !== 4
      || s.some(v=>typeof v !== 'string' || v !== v.trim()) || !s[0] || !s[1] || Boolean(s[2]) !== Boolean(s[3]))) {
      throw Error('Malformed sense: '+id+':'+number);
    }
    output[id][k] = item;
  }
}
const segments = Object.entries(output).map(([id, rows]) =>
  '  '+JSON.stringify(id)+': {\n'+Object.entries(rows).map(([id,record]) => '    '+JSON.stringify(id)+':'+JSON.stringify(record)).join(',\n')+'\n  }');
const generated = '/* Generated with scripts/build-english-details.cjs; do not edit directly. */\n'+
  "'use strict';\n"+'globalThis.VocabEnglishDetails = {\n'+segments.join(',\n')+'\n};\n';
const target = path.join(root,'js/english-details-data.js');
if (process.argv.includes('--check')) {
  if (fs.readFileSync(target,'utf8') !== generated) throw Error('English runtime data does not match its audited input');
} else fs.writeFileSync(target, generated, 'utf8');
console.log('Verified English row guards:', Object.fromEntries(Object.entries(output).map(([id,rows]) => [id,Object.keys(rows).length])));
