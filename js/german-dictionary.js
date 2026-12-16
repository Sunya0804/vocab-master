/* German Wiktionary / Korean translations. Only the requested shards are read.
 * Case folding routes requests; it never identifies senses or changes display text. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.GermanDictionary = factory({
    base: new URL('./data/german-dictionary/', document.baseURI),
    fetch: (...args) => root.fetch(...args)
  });
})(globalThis, function makeGermanDictionary(config) {
  'use strict';
  const {base, fetch} = config;
  const pending = new Map();
  let catalog;
  const clean = text => String(text ?? '').normalize('NFC').trim();
  const valid = text => !!text && text.length <= 160 && !/[\p{Cc}\p{Script=Hangul}]/u.test(text);

  function bucket(key) {
    let hash = 2166136261;
    for (const byte of new TextEncoder().encode(key)) hash = Math.imul(hash ^ byte, 16777619);
    return (hash & 63).toString(16).padStart(2, '0');
  }

  function manifest() {
    return catalog ||= Promise.resolve().then(async () => {
      const response = await fetch(new URL('manifest.json', base));
      if (!response.ok) throw Error('German dictionary catalog unavailable');
      const m = await response.json();
      if (m?.version !== 1 || m.language !== 'de' || typeof m.revision !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(m.revision) ||
          !Array.isArray(m.prefix) || !Array.isArray(m.exact)) throw Error('Invalid German catalog');
      return m;
    }).catch(error => { catalog = null; throw error; });
  }

  async function read(file, m) {
    const response = await fetch(new URL(file + '?rev=' + m.revision, base));
    if (!response.ok) throw Error('German dictionary shard unavailable');
    let bytes = new Uint8Array(await response.arrayBuffer());
    // Some hosts transparently decode gzip. GitHub Pages normally serves the original bytes.
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      if (m.sha256?.[file] && globalThis.crypto?.subtle) {
        const hash = await crypto.subtle.digest('SHA-256', bytes);
        const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
        if (hex !== m.sha256[file]) throw Error('German dictionary revision mismatch');
      }
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    if (bytes.length > 6000000) throw Error('Oversized German shard');
    const rows = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
    if (!rows || typeof rows !== 'object' || (file.startsWith('prefix/') !== Array.isArray(rows)))
      throw Error('Invalid German dictionary rows');
    return rows;
  }

  function shard(m, kind, key) {
    const id = bucket(key);
    if (!m[kind].includes(id)) return null;
    const file = kind + '/' + id + '.json.gz';
    if (!pending.has(file)) {
      const task = read(file, m).catch(error => {
        if (pending.get(file) === task) pending.delete(file);
        throw error;
      });
      pending.set(file, task);
      if (pending.size > 6) pending.delete(pending.keys().next().value);
    }
    return pending.get(file);
  }

  async function suggest(input, limit = 10) {
    const word = clean(input), q = word.toLowerCase();
    if (!valid(q) || limit < 1) return [];
    const first = String.fromCodePoint(q.codePointAt(0)), m = await manifest();
    const initial = q === first && m.initial?.[first];
    const rows = initial || await shard(m, 'prefix', first);
    if (!rows) return [];
    const best = [];
    // Distinguish Morgen/morgen, Maß/Mass, etc. Avoid sorting thousands of rows per keystroke.
    for (const [head, ko] of rows) {
      const key = head.toLowerCase();
      if (!key.startsWith(q)) continue;
      const rank = head === word ? -2 : key === q ? -1 : 0;
      const index = best.findIndex(item => item.rank > rank);
      if (index >= 0) best.splice(index, 0, {head, ko, rank});
      else if (best.length < limit) best.push({head, ko, rank});
      if (best.length > limit) best.pop();
    }
    return best.map(({head, ko}) => [head, false, ko]);
  }

  async function lookup(input) {
    const word = clean(input), key = word.toLowerCase();
    if (!valid(key)) return null;
    const rows = await shard(await manifest(), 'exact', key);
    if (!rows || !Object.hasOwn(rows, key)) return null;
    const senses = rows[key];
    if (!Array.isArray(senses) || !senses.length || !senses.every(s =>
      typeof s?.word === 'string' && s.word.toLowerCase() === key &&
      typeof s.ko === 'string' && s.ko.trim() && ['de', 'de+ko'].includes(s.credit))) return null;
    // Multiple source sections can both print "1". Never key by label, gloss or part of speech.
    const heads = [...new Set(senses.map(s => s.word))];
    const selected = heads.includes(word) ? [word] : heads;
    return selected.map(head => ({head, senses:senses.filter(s => s.word === head)}));
  }

  return Object.freeze({manifest, suggest, lookup});
});
