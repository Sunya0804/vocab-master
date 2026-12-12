'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../js/settings.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness() {
  const data = new Map(), listeners = {}, jobs = [], target = {innerHTML:''};
  const context = vm.createContext({
    window:{addEventListener(type, fn) { listeners[type] = fn; }},
    document:{addEventListener(){}, getElementById:id => id === 'storage-usage' ? target : null},
    storage:{
      get length() { return data.size; },
      key:i => [...data.keys()][i],
      getItem:k => data.get(k) ?? null
    },
    caches:{keys:async()=>[]}, navigator:{}, setTimeout:fn => jobs.push(fn)
  });
  vm.runInContext(source, context);
  return {context, data, jobs, target, leave:listeners.hashchange, open:context.backupSettingsHTML};
}

test('counts only app keys and cached payloads, including responses without a size header', async () => {
  const {context, data} = harness();
  data.set('vocab-master-v1','뜻');
  data.set('vocab-master-mock','문제');
  data.set('other-vocab-master-v1','private');
  assert.equal(context.localRecordBytes(), 2 * ('vocab-master-v1뜻' + 'vocab-master-mock문제').length);
  const opened = [];
  context.caches = {
    keys:async()=>['vocab-master-packages','vocab-master-shell-v1','other'],
    async open(name) {
      opened.push(name);
      return {keys:async()=>[1,2,3,4], async match(request) {
        if (request === 1) return new Response('abc', {headers:{'content-length':'3'}});
        if (request === 2) return new Response('뜻');
        if (request === 3) return new Response('plain', {headers:{'content-encoding':'gzip','content-length':'99'}});
        return undefined;
      }};
    }
  };
  assert.equal(await context.cachedFileBytes(null),22);
  assert.deepEqual(opened,['vocab-master-packages','vocab-master-shell-v1']);
});

test('warns once above either threshold, with no estimated quota row when unavailable', () => {
  const {context} = harness();
  const html = (local, usage) => context.storageUsageHTML({local,cached:1234567,
    estimate:usage == null ? null : {usage,quota:1000}});
  assert.doesNotMatch(html(4e6,800), /백업/);
  assert.match(html(4e6+1), /백업/);
  assert.match(html(0,801), /백업/);
  assert.equal(html(5e6,900).match(/백업/g).length,1);
  assert.match(html(0,800), /800 B \/ 1 KB/);
  assert.match(html(4e6,800), /항목별 합계와 다를 수 있어요/);
  assert.doesNotMatch(html(0), /전체 사용량/);
});

test('measures asynchronously once per settings visit and ignores late results after navigation', async () => {
  const {context, jobs, target, open, leave} = harness();
  let calls = 0, finish;
  context.navigator.storage = {estimate:()=>++calls === 1 ? new Promise(resolve => {finish = resolve;}) : {usage:100,quota:200}};
  assert.match(open(), /계산 중/);
  open();
  assert.equal(calls,0);
  assert.equal(jobs.length,1);
  jobs.shift()();
  await tick();
  assert.equal(calls,1);
  leave();
  open();
  jobs.shift()();
  await tick();
  assert.match(target.innerHTML,/100 B \/ 200 B/);
  finish({usage:99,quota:100});
  await tick();
  assert.match(target.innerHTML,/100 B \/ 200 B/);
  assert.match(open(), /100 B \/ 200 B/);
  assert.equal(jobs.length,0);
});

test('blocked storage and missing or rejected estimates leave backup controls usable', async () => {
  const {context, data, target, open, jobs, leave} = harness();
  data.set('vocab-master-v1','a'.repeat(2100000));
  context.caches.keys = async () => { throw Error('blocked'); };
  context.navigator.storage = {async estimate(){ throw Error('denied'); }};
  open();
  jobs.shift()();
  await tick();
  assert.match(target.innerHTML, /4.2 MB/);
  assert.match(target.innerHTML, /확인 불가/);
  assert.match(target.innerHTML, /백업/);
  assert.doesNotMatch(target.innerHTML, /전체 사용량/);
  leave();
  assert.match(open(), /4.2 MB/, 'a finished snapshot is reused on the next visit');
  assert.equal(jobs.length,0);
  vm.runInContext('Date.now = () => 1e15', context);
  context.storage = new Proxy({}, {get(){ throw Error('blocked'); }});
  delete context.caches;
  delete context.navigator.storage;
  assert.match(open(), /백업 내보내기/);
  jobs.shift()();
  await tick();
  assert.equal(target.innerHTML.match(/확인 불가/g).length,2);
  assert.doesNotMatch(target.innerHTML, /전체 사용량|계산 중/);
});
