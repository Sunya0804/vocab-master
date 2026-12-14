'use strict';
const assert = require('node:assert/strict');
const repairs = require('./fixtures/toeic-audit-practice-revisions.json');
// Snapshot assertions in the expansion tests still verify the original
// coverage and exact data. Only the explicitly approved text changes are
// reversed here; every other field must continue matching the historical digest.
function auditedBaseline(items, part) {
  const copy = structuredClone(items);
  const byId = new Map(copy.map(item => [item.id, item]));
  for (const [id, path, before, after] of repairs[part] || []) {
    if (!byId.has(id)) continue; // This expansion snapshot stops before this ID.
    let obj = byId.get(id);
    for (let index = 0; index < path.length - 1; index++) obj = obj[path[index]];
    const key = path.at(-1);
    assert.equal(typeof before, 'string');
    assert.equal(typeof after, 'string');
    assert.notEqual(before, after);
    assert.equal(obj[key], after, `Unexpected revised content in ${id} ${path.join('.')}`);
    obj[key] = before;
  }
  return copy;
}
module.exports = {auditedBaseline};
