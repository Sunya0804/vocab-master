'use strict';
// Read-only coverage report: packaged cards, not user imports or learner history.
const fs = require('node:fs');
const path = require('node:path');
const {lookup} = require('../js/word-relations.js');
const dir = path.join(__dirname, '..', 'packages');
const load = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const unique = new Map();
let matched = 0, total = 0;
const types = ['synonyms', 'antonyms', 'forms', 'confusables'];
console.log('book\tmatched\tcards\t'+types.join('\t'));
for (const {file} of load('index.json')) {
  const book = load(file), lang = book.lang || 'en-US';
  if (!unique.has(lang)) unique.set(lang, new Set());
  const counts = [0, 0, 0, 0];
  let hits = 0;
  for (const word of book.words) {
    const r = lookup(word, lang);
    if (!r) continue;
    hits++;
    unique.get(lang).add(word[0]);
    types.forEach((type, i) => { if (r[type].length) counts[i]++; });
  }
  total += book.words.length;
  matched += hits;
  console.log([book.id,hits,book.words.length,...counts].join('\t'));
}
console.log('matched '+matched+' / '+total+' card positions; distinct matched headwords: '+
  [...unique.entries()].map(([lang, set])=>lang+' '+set.size).join(', '));
