'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core.js');
const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const key = 'vocab-master-v1', today = '2026-12-10';
const a = {id:'demo-a', name:'검증용 A', words:[['sample','견본'],['letter','편지'],['note','메모']]};
const b = {id:'demo-b', name:'검증용 B', words:[['sample','표본']]};
const row = a.words[0], id = Core.wordId(a.id, row);
function memory() {
  const data = new Map();
  return {getItem:k => data.get(k) ?? null, setItem:(k,v) => data.set(k, String(v)), removeItem:k => data.delete(k)};
}

test('uncertain is a self-assessment, not a quiz miss; repeated ratings and overlapping books stay separate', () => {
  const state = Core.defaultState();
  Core.markKnown(state, a.id, row, true, today);
  Core.markConfusing(state, a.id, row, today);
  Core.markConfusing(state, a.id, row, today);
  Core.markKnown(state, b.id, b.words[0], true, today);
  assert.deepEqual(state.confusing, {[id]:{pkg:a.id, en:'sample'}});
  assert.equal(state.known[id], undefined);
  assert.equal(state.known['demo-b:sample'], true);
  assert.deepEqual(state.wrong, {});
  assert.deepEqual(state.review[id], {pkg:a.id, en:'sample', step:0, due:'2026-12-11'});
  Core.recordAnswer(state, a.id, row, false, today);
  Core.markConfusing(state, a.id, row, today);
  assert.equal(state.wrong[id].miss, 1);
  Core.recordAnswer(state, a.id, row, true, today);
  assert.equal(state.wrong[id].streak, 1);
  assert.ok(state.confusing[id], 'a correct or incorrect quiz is not an explicit confidence rating');
  Core.markKnown(state, a.id, row, true, today);
  assert.equal(state.confusing[id], undefined);
  assert.equal(state.known[id], true);
  assert.equal(state.wrong[id], undefined);
  Core.markConfusing(state, a.id, row, today);
  Core.markKnown(state, a.id, row, false, today);
  assert.equal(state.confusing[id], undefined);
  assert.equal(state.wrong[id].miss, 1);
  assert.equal(state.known['demo-b:sample'], true);
});

test('legacy restore, safe validation, alias normalization and stale-tab explicit ratings', () => {
  const store = memory();
  const legacy = {known:{'old:apple':true}, wrong:{}, custom:[], progress:{}};
  store.setItem(key, JSON.stringify(legacy));
  const base = Core.loadState(store);
  assert.deepEqual(base.confusing, {});
  const malformed = {confusing:{[id]:{pkg:'different', en:'sample'}}};
  assert.equal(Core.validLearningFields(malformed), false);
  store.setItem(key, JSON.stringify({...legacy, ...malformed}));
  assert.deepEqual(Core.loadState(store).confusing, {});
  assert.ok(store.getItem(key + '-corrupt'));
  const local = structuredClone(base), remote = structuredClone(base);
  Core.markConfusing(remote, a.id, row, today);
  Core.markConfusing(remote, b.id, b.words[0], today);
  Core.markKnown(local, a.id, row, false, today);
  const merged = Core.mergeState(base, local, remote, id);
  assert.ok(merged.confusing['demo-b:sample']);
  assert.equal(merged.confusing[id], undefined, 'unchanged local map keys cannot hide a later explicit unknown');
  assert.equal(merged.wrong[id].miss, 1);
  Core.markConfusing(merged, 'toeic', ['claim refund','환불을 청구하다'], today);
  Core.saveState(store, merged);
  assert.equal(Core.loadState(store).confusing['toeic:claim a refund'].en, 'claim a refund');
  assert.equal(Core.validLearningFields(merged), true);
});

// Run the actual app startup, routing, click and storage paths with an isolated
// fake DOM, synthetic package responses and an in-memory localStorage.
async function app(store, hash = '#/home') {
  const mainEvents = {}, windowEvents = {}, elements = {}, fetches = [];
  const add = (map, type, fn) => (map[type] ||= []).push(fn);
  function element(name) {
    return elements[name] ||= {addEventListener:(type,fn) => name === '#main' && add(mainEvents,type,fn),
      setAttribute(){}, querySelector:() => null, querySelectorAll:() => [], focus(){}, innerHTML:'', textContent:''};
  }
  const context = vm.createContext({
    window:{Core, localStorage:store, addEventListener:(k,f)=>add(windowEvents,k,f), scrollTo(){}},
    document:{documentElement:{dataset:{}}, querySelector:element, querySelectorAll:()=>[], addEventListener(){}},
    location:{hash}, navigator:{onLine:true}, history:{}, console, URL, setTimeout(){}, clearTimeout(){}, clearInterval(){},
    requestAnimationFrame:fn => fn(), confirm:()=>true, CSS:{escape:s=>s}, fetch:async url => {
      fetches.push(url);
      const books = [a,b];
      const data = url.endsWith('index.json') ? books.map(({id,name}) => ({id,name,file:id+'.json'}))
        : books.find(book => url.endsWith('/'+book.id+'.json'));
      return {ok:!!data, json:async()=>structuredClone(data)};
    }
  });
  for (const [,file] of read('index.html').matchAll(/<script src="\.\/([^"]+)"/g)) {
    if (file !== 'core.js' && file !== 'js/install.js') vm.runInContext(read(file), context, {filename:file});
  }
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  return {
    html:() => element('#main').innerHTML, fetches, state:() => Core.loadState(store),
    async route(destination = context.location.hash) {
      context.location.hash = destination;
      windowEvents.hashchange.forEach(fn => fn({newURL:'https://app.invalid/'+destination}));
      await flush();
    },
    async click(action, extra = {}) {
      assert.ok(element('#main').innerHTML.includes('data-action="'+action+'"'), 'visible action: '+action);
      const button = {dataset:{action,...extra}, disabled:false};
      const target = {closest:selector => selector === 'button[data-action]' || selector === '[data-action="'+action+'"]' ? button : null};
      for (const fn of mainEvents.click) await fn({target});
      await flush();
    },
    restore:state => {context.sample = JSON.stringify({version:1,state});return vm.runInContext('restoreBackup({text:async()=>sample})',context);},
    get hash(){return context.location.hash;},
    toast:()=>element('#toast').textContent
  };
}

test('day -> three card ratings -> summary -> reload -> isolated confusing list -> targeted card and quiz', async () => {
  const store = memory(), u = await app(store);
  assert.match(u.html(), /href="#\/confusing"/);
  await u.route('#/day/demo-a/0');
  await u.click('start-cards',{pkg:a.id, day:'0'}); await u.route();
  assert.match(u.html(), /data-known="confusing">헷갈려요/);
  for (const known of ['confusing','false','true']) await u.click('card-answer',{known});
  assert.match(u.html(), /<strong>1<\/strong><span>몰라요/);
  assert.match(u.html(), /<strong>1<\/strong><span>헷갈려요/);
  assert.match(u.html(), /<strong>1<\/strong><span>알아요/);
  assert.deepEqual(Object.keys(u.state().wrong), ['demo-a:letter']);
  assert.equal(u.state().progress['demo-a:0'].studied, true);
  const reloaded = await app(store, '#/confusing');
  assert.deepEqual(reloaded.fetches.filter(url => url.startsWith('./packages/')), ['./packages/index.json','./packages/demo-a.json']);
  assert.match(reloaded.html(), /sample/); assert.doesNotMatch(reloaded.html(), /letter|demo-b/);
  assert.match(reloaded.html(), /검증용 A/);
  await reloaded.click('confusing-quiz'); await reloaded.route();
  assert.match(reloaded.html(), /퀴즈 나가기/);
  assert.equal(reloaded.state().confusing[id].pkg, a.id);
  await reloaded.route('#/confusing');
  await reloaded.click('confusing-cards'); await reloaded.route();
  assert.match(reloaded.html(), /sample/);
  await reloaded.click('card-answer',{known:'true'});
  assert.equal(reloaded.state().confusing[id], undefined);
  await reloaded.click('return'); await reloaded.route(); assert.equal(reloaded.hash,'#/confusing');
  assert.match(reloaded.html(), /아직 헷갈리는 단어가 없어요/);
});

test('backup import, due-session negative, manual removal, custom package removal and reset', async () => {
  const store = memory(), u = await app(store);
  const st = Core.defaultState(), day = Core.localDay();
  const custom = {id:'custom-37',name:'가져온 단어장',words:[['sample','보기']]};
  st.custom.push(custom);
  Core.markConfusing(st, custom.id, custom.words[0], day);
  st.review[id]={pkg:a.id,en:row[0],due:day,step:2};
  await u.restore(st);
  assert.ok(u.state().confusing['custom-37:sample']);
  await u.route('#/review');
  assert.doesNotMatch(u.html(), /data-known="confusing"/);
  await u.click('card-answer',{known:'false'});
  assert.equal(u.state().wrong[id].miss, 1);
  assert.equal(u.state().activity[day].reviewed, 1);
  assert.equal(u.state().review[id].due, Core.addDays(day,1));
  assert.ok(u.state().confusing[id]); assert.match(u.html(), /<strong>1<\/strong><span>헷갈려요/);
  await u.route('#/confusing'); await u.click('remove-confusing',{id});
  assert.equal(u.state().confusing[id], undefined); assert.equal(u.state().wrong[id].miss,1);
  assert.ok(u.state().confusing['custom-37:sample']);
  await u.route('#/settings'); await u.click('delete-package',{pkg:custom.id});
  assert.deepEqual(u.state().confusing, {});
  assert.equal(u.state().wrong[id].miss,1);
  await u.restore(st); await u.click('reset');
  assert.deepEqual(u.state().confusing,{}); assert.equal(u.state().custom[0].id,custom.id);
  await u.restore({...st, confusing:{[id]:{pkg:'bad',en:row[0]}}});
  assert.match(u.toast(),/복원하지 못했어요/);
  assert.deepEqual(u.state().confusing, {});
});

test('a failed save stays on the same card and retry records just one rating', async () => {
  const store = memory(), u = await app(store, '#/cards/demo-a/0');
  const save = store.setItem;
  store.setItem = () => {throw Error('test storage full');};
  await u.click('card-answer',{known:'confusing'});
  assert.match(u.toast(), /저장하지 못했어요/);
  assert.match(u.html(), /카드 <strong>1<\/strong> \/ 3/);
  assert.deepEqual(u.state().confusing,{});
  store.setItem = save;
  await u.click('card-answer',{known:'confusing'});
  assert.match(u.html(), /카드 <strong>2<\/strong> \/ 3/);
  assert.ok(u.state().confusing[id]);
  assert.equal(u.state().activity[Core.localDay()].studied,1);
});

test('an explicit later rating in a stale tab wins without removing another book’s uncertain word', async () => {
  const store = memory(), ab = await app(store, '#/cards/demo-a/0'), stale = await app(store, '#/cards/demo-a/0');
  await ab.click('card-answer', {known:'confusing'});
  await ab.route('#/cards/demo-b/0'); await ab.click('card-answer', {known:'confusing'});
  assert.deepEqual(Object.keys(stale.state().confusing).sort(), [id,'demo-b:sample']);
  await stale.click('card-answer',{known:'false'});
  assert.deepEqual(Object.keys(stale.state().confusing), ['demo-b:sample']);
  assert.equal(stale.state().wrong[id].miss,1);
});
