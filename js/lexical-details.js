/* Read-only annotations attached to the exact built-in row, never to quiz keys or storage. */
'use strict';
(function (root) {
  const englishIds = new Set(['toeic','suneung','teps']);
  const germanId = /^german-(?:a[12]|b[12]|c[12])$/;
  function key(word) { return JSON.stringify(word.slice(0, 3)); }
  function lookup(word, pkgId) {
    if (!Array.isArray(word) || word.length < 3 || typeof pkgId !== 'string') return null;
    const item = englishIds.has(pkgId) ? root.VocabEnglishDetails?.[pkgId]?.[key(word)]
      : germanId.test(pkgId) ? root.VocabGermanLexicon?.lookup(word, 'de-DE') : null;
    return item?.head === word[0] && item.gloss === word[1] && item.pos === word[2] ? item : null;
  }
  const senseRows = item => (Array.isArray(item?.senses) ? item.senses : []).filter(row =>
    Array.isArray(row) && row.length === 4 && row.every(x => typeof x === 'string')
      && row[0].trim() && row[1].trim() && Boolean(row[2].trim()) === Boolean(row[3].trim()));
  const api = Object.freeze({lookup, senseRows});
  root.VocabLexical = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
