'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync, readdirSync} = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n?/g, '\n');
const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/i);
assert.ok(meta && meta.index < html.indexOf('<script'), 'CSP must precede the first script');
const policy = new Map(meta[1].split(';').filter(s => s.trim()).map(s => {
  const [name, ...sources] = s.trim().split(/\s+/);
  return [name, sources];
}));

test('CSP covers external fetch and import sources in js/ and Firebase SDK endpoints', () => {
  const dir = path.join(root, 'js');
  for (const file of readdirSync(dir, {recursive:true}).filter(name => name.endsWith('.js'))) {
    const source = readFileSync(path.join(dir, file), 'utf8');
    // Include URL constants used indirectly by fetch or import, not just literal arguments.
    for (const match of source.matchAll(/https?:\/\/[\w.:-]+(?:\/[\w./-]*)?/g)) {
      const [url] = match;
      const before = source.slice(Math.max(0, match.index - 100), match.index - 1).trimEnd();
      if (url === 'https://creativecommons.org/licenses/by-sa/4.0/' && /(?:href|LICENSE)\s*=$/.test(before)) continue;
      // German source links are ordinary navigation, not a fetch destination.
      if (url === 'https://de.wiktionary.org/wiki/' && /href\s*=$/.test(before)) continue;
      if (file === 'german-exam.js' && /const SOURCE\s*=$/.test(before) &&
          source.includes(`href="'+SOURCE+'"`) && source.match(/\bSOURCE\b/g)?.length === 2) continue;
      const variable = before.match(/\bconst\s+(\w+)\s*=$/)?.[1];
      const imported = /\b(?:import\s*\(?|from)$/.test(before) ||
        (variable && new RegExp('\\bimport\\s*\\(\\s*' + variable + '\\b').test(source));
      const {origin} = new URL(url);
      const media = file === 'pilot-listening-cues.js' && /^https:\/\/github\.com\/Sunya0804\/vocab-master\/releases\/download\/audio-pilot-20261221\/[a-z0-9-]+\.mp3$/.test(url);
      const directive = media ? 'media-src' : imported ? 'script-src' : 'connect-src';
      assert.ok(policy.get(directive).some(s => s === origin || (s.endsWith('/') && url.startsWith(s))),
        file + ': missing ' + url + ' in ' + directive);
    }
  }
  const cloud = readFileSync(path.join(dir, 'cloud-sync.js'), 'utf8');
  const authDomain = cloud.match(/authDomain:\s*['"]([^'"]+)/)[1];
  assert.ok(policy.get('frame-src').includes('https://' + authDomain));
  assert.ok(policy.get('script-src').includes('https://apis.google.com'));
  for (const service of ['identitytoolkit', 'securetoken', 'firestore']) {
    assert.ok(policy.get('connect-src').includes('https://' + service + '.googleapis.com'), service);
  }
});

test('CSP pins the inline cloud loader without permitting arbitrary inline scripts or eval', () => {
  const scripts = policy.get('script-src');
  assert.ok(scripts.includes("'self'"));
  assert.doesNotMatch(meta[1], /'unsafe-eval'/);
  assert.ok(!scripts.includes("'unsafe-inline'"));
  assert.deepEqual(policy.get('script-src-attr'), ["'none'"]);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(inline.length, 1);
  const hash = createHash('sha256').update(inline[0][1]).digest('base64');
  assert.deepEqual(scripts.filter(s => s.startsWith("'sha")), ["'sha256-" + hash + "'"]);
});

test('pilot audio redirects are media-only, not fetch or script destinations', () => {
  for (const domain of ['https://github.com', 'https://release-assets.githubusercontent.com']) {
    assert.ok(policy.get('media-src').includes(domain));
    assert.ok(!policy.get('connect-src').includes(domain));
    assert.ok(!policy.get('script-src').includes(domain));
  }
});
