'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const file = name => path.join(__dirname, '..', name);
const read = name => fs.readFileSync(file(name),'utf8');
const scope = 'https://example.test/vocab-master/';
const url = key => new URL(key.url || key, scope).href;
const index = 'packages/index.json', part = 'questions/toeic-part1.json', book = 'packages/toeic.json';

function worker() {
  const handlers = {}, stores = new Map(), calls = [];
  const caches = {
    keys:async () => [...stores.keys()],
    delete:async name => stores.delete(name),
    async open(name) {
      if (!stores.has(name)) stores.set(name,new Map());
      const data = stores.get(name);
      return {
        async addAll(keys) { for (const k of keys) data.set(url(k),await fetch(k)); },
        match:async k => data.get(url(k))?.clone(),
        put:async (k,v) => data.set(url(k),v.clone()),
        keys:async () => [...data.keys()].map(k=>new Request(k))
      };
    }
  };
  const self = {registration:{scope},addEventListener:(type,fn)=>handlers[type]=fn,
    skipWaiting:async()=>{},clients:{claim:async()=>{}}};
  const api = {caches,calls,network:async req=>new Response(req.url.endsWith(index)?read(index):'body')};
  function fetch(req) { calls.push(req); return api.network(req); }
  api.shell = Array.from(vm.runInNewContext(read('sw.js')+'\nAPP_SHELL',{self,caches,fetch,Headers,Request,URL}));
  api.dispatch = (type,request) => {
    const waits = [];
    let result;
    handlers[type]({request,waitUntil:p=>waits.push(p),respondWith:p=>{result=p;}});
    return {result,done:async()=>{await result;await Promise.all(waits);}};
  };
  api.get = (name,cache='default')=>api.dispatch('fetch',new Request(url(name),{cache}));
  return api;
}

test('installation covers all local index assets but no book bodies or practice banks',async()=>{
  const sw=worker();
  await sw.dispatch('install').done();
  for(const [,asset] of read('index.html').matchAll(/(?:src|href)="(\.\/[^"]+)"/g))
    assert.ok(sw.shell.includes(asset),asset);
  const actual=sw.calls.map(r=>r.url.slice(scope.length));
  assert.deepEqual(actual.sort(),[...sw.shell.map(x=>x.slice(2)),index,'questions/learning/index.json'].sort());
  assert.ok(!actual.some(x=>/^questions\/toeic-|^packages\/(?!index)/.test(x)));
  const size=names=>names.reduce((sum,name)=>sum+fs.statSync(file(name||'index.html')).size,0);
  const bodies=[...JSON.parse(read(index)).map(b=>'packages/'+b.file),
    ...Array.from({length:7},(_,i)=>'questions/toeic-part'+(i+1)+'.json')];
  assert.ok(read('js/settings.js').includes((size(bodies)/1e6).toFixed(1)+'MB'));
  console.log('install URLs, raw bytes, optional bytes:',actual.length,size(actual),size(bodies));
});

test('cache hit returns before network settles, revalidates by ETag and preserves a 304',async()=>{
  const sw=worker(), cache=await sw.caches.open('vocab-master-packages');
  await cache.put(index,new Response('old',{headers:{ETag:'"v1"'}}));
  let resolve;
  sw.network=()=>new Promise(r=>resolve=r);
  const hit=sw.get(index);
  let delivered;
  hit.result.then(response=>{ delivered=response; });
  await new Promise(r=>setImmediate(r));
  assert.equal(await delivered?.text(),'old');
  assert.equal(sw.calls[0].headers.get('If-None-Match'),'"v1"');
  resolve(new Response(null,{status:304}));
  await hit.done();
  assert.equal(await (await cache.match(index)).text(),'old');
  sw.network=async()=>new Response('new');
  await sw.get(index).done();
  assert.equal(await (await cache.match(index)).text(),'new');
});

test('first use persists a book and a part across a shell update, including offline fallback',async()=>{
  const sw=worker();
  await sw.caches.open('vocab-master-shell-v82-fixes');
  await sw.get(book).done();
  await sw.get(part).done();
  await sw.dispatch('install').done();
  await sw.dispatch('activate').done();
  assert.ok(!(await sw.caches.keys()).includes('vocab-master-shell-v82-fixes'));
  assert.equal(sw.calls.filter(r=>[url(book),url(part)].includes(r.url)).length,2);
  sw.network=async()=>{throw Error('offline');};
  for(const data of [book,part,index,'questions/learning/index.json']){
    const hit=sw.get(data);
    assert.ok((await hit.result).ok);
    await hit.done();
  }
  await assert.rejects(sw.get('packages/unknown.json').result,/offline/);
});

test('old practice caches remain usable and force-cache skips repeated network reads',async()=>{
  const sw=worker();
  await (await sw.caches.open('vocab-master-questions')).put(part,new Response('legacy'));
  await (await sw.caches.open('vocab-master-packages')).put(book,new Response('book'));
  await sw.dispatch('activate').done();
  sw.network=async()=>{throw Error('offline');};
  assert.equal(await (await sw.get(book,'force-cache').result).text(),'book');
  assert.equal(sw.calls.length,0);
  assert.equal(await (await sw.get(part).result).text(),'legacy');
  sw.network=async()=>new Response('expanded');
  assert.equal(await (await sw.get(part).result).text(),'expanded');
  assert.equal(await (await sw.get(part,'force-cache').result).text(),'expanded');
});

test('offline download checks durable writes, limits concurrency and retries only failures',async()=>{
  const js=read('js/settings.js');
  const stored=new Set(['./'+book]), calls=[];
  let active=0, peak=0, failing=true, catalog=read(index);
  const ctx=vm.createContext({
    navigator:{serviceWorker:{controller:{}}}, document:{getElementById:()=>null,addEventListener(){}},
    caches:{match:async name=>name==='./'+index?new Response(catalog):stored.has(name)},
    fetch:async name=>{
      calls.push(name);
      peak=Math.max(peak,++active);
      await new Promise(r=>setImmediate(r));
      active--;
      if(failing && name==='./'+part) throw Error('offline');
      if(!failing || name!=='./packages/teps.json') stored.add(name);
      return new Response('body');
    }
  });
  vm.runInContext(js.slice(js.indexOf('  const offlineSet ='),js.indexOf('  function renderSettings()')),ctx);
  const run=code=>vm.runInContext(code,ctx);
  await run('downloadOfflineSet(true)');
  assert.equal(calls.length,0);
  assert.match(run('offlineStatus()'),/1\/16/);
  await run('Promise.all([downloadOfflineSet(),downloadOfflineSet()])');
  assert.equal(calls.length,15);
  assert.equal(peak,3);
  assert.match(run('offlineStatus()'),/14\/16.*2개 실패/);
  assert.match(run('offlineLabel()'),/다시/);
  calls.length=0;
  failing=false;
  await run('downloadOfflineSet()');
  assert.deepEqual(calls.sort(),['./packages/teps.json','./'+part]);
  assert.match(run('offlineStatus()'),/완료.*100%/);
  catalog=JSON.stringify(JSON.parse(catalog).map(book=>book.file));
  await run('downloadOfflineSet(true)');
  assert.match(run('offlineStatus()'),/완료.*100%/);
});

test('first control saves only opened data, an upgrade offers a manual reload',async()=>{
  const app=read('app.js'), calls=[];
  let change, click, prompt, reloads=0;
  const serviceWorker={controller:null,addEventListener:(type,cb)=>{if(type==='controllerchange')change=cb;},register:async()=>{}};
  const resources=[index,book,book,'app.js'];
  const context={
    examBankRequests:{1:Promise.resolve().then(()=>resources.push(part))},
    navigator:{serviceWorker}, location:{href:scope,protocol:'https:',reload:()=>reloads++}, URL,
    performance:{getEntriesByType:()=>resources.map(x=>({name:url(x)}))},
    fetch:async name=>calls.push(name), toast:text=>{prompt=text;},toastTimer:null, clearTimeout(){},setTimeout(){},
    document:{querySelector:()=>({append:b=>{prompt+=b.textContent;}}),createElement:()=>({addEventListener:(type,cb)=>{click=cb;}})}
  };
  const start=app.indexOf("    if ('serviceWorker' in navigator");
  vm.runInNewContext(app.slice(start,app.indexOf('\n    }',start)+6),context);
  serviceWorker.controller={};
  await change();
  assert.deepEqual(calls,[url(book),url(part)]);
  assert.equal(prompt,undefined);
  await change();
  assert.equal(prompt,'새 버전이 준비됐어요 · 새로고침');
  assert.equal(reloads,0);
  click();
  assert.equal(reloads,1);
});

test('German dictionary checks for a new catalog, isolates revisions and reopens only fetched shards offline',async()=>{
  const sw=worker(), manifest='data/german-dictionary/manifest.json';
  const file='data/german-dictionary/exact/0a.json.gz?rev=';
  const catalog=revision=>({version:1,language:'de',revision,prefix:[],exact:['0a']});
  sw.network=async req=>req.url.endsWith(manifest)?Response.json(catalog('a')):new Response('a');
  assert.deepEqual(await (await sw.get(manifest).result).json(),catalog('a'));
  assert.equal(await (await sw.get(file+'a').result).text(),'a');
  sw.network=async req=>req.url.endsWith(manifest)?Response.json(catalog('b')):new Response('b');
  assert.deepEqual(await (await sw.get(manifest).result).json(),catalog('b'));
  assert.equal(await (await sw.get(file+'b').result).text(),'b');
  sw.network=async()=>new Response('<html>deployment in progress</html>');
  assert.deepEqual(await (await sw.get(manifest).result).json(),catalog('b'));
  sw.network=async()=>{throw Error('offline');};
  assert.deepEqual(await (await sw.get(manifest).result).json(),catalog('b'));
  assert.equal(await (await sw.get(file+'a').result).text(),'a');
  assert.equal(await (await sw.get(file+'b').result).text(),'b');
  await assert.rejects(sw.get(file+'c').result,/offline/);
});

test('first activation preserves the last German catalog across a shell update without fetching it',async()=>{
  const sw=worker(), manifest='data/german-dictionary/manifest.json';
  const file='data/german-dictionary/exact/0a.json.gz?rev=a';
  const catalog={version:1,language:'de',revision:'a',prefix:[],exact:['0a']};
  const old='vocab-master-shell-v99-german-dictionary';
  await (await sw.caches.open(old)).put(manifest,Response.json(catalog));
  await (await sw.caches.open('vocab-master-german-dictionary-v1')).put(file,new Response('offline shard'));
  await sw.dispatch('install').done();
  await sw.dispatch('activate').done();
  assert.ok(!sw.calls.some(req=>req.url.endsWith(manifest)));
  assert.ok(!(await sw.caches.keys()).includes(old));
  sw.network=async()=>{throw Error('offline');};
  assert.deepEqual(await (await sw.get(manifest).result).json(),catalog);
  assert.equal(await (await sw.get(file).result).text(),'offline shard');
});

test('German reading v3 overlays are exact-key offline assets and reject bad bodies',async()=>{
  const sw=worker(), path='questions/german-practice/v3/c2-reading.json';
  const original='questions/german-practice/v2/c2.json';
  const cache=await sw.caches.open('vocab-master-de-practice-v1');
  await cache.put(original,new Response('original practice'));
  const overlay={revision:'v3',base:'v2',level:'C2',teil:3,
    groups:Array.from({length:56},(_,i)=>({n:i+9,row:{items:Array(6).fill({})}}))};
  sw.network=async()=>new Response(JSON.stringify({...overlay,level:'B2'}));
  await sw.get(path).done();
  assert.equal(await cache.match(path),undefined);
  sw.network=async()=>new Response(JSON.stringify(overlay));
  await sw.get(path).done();
  assert.deepEqual(await (await cache.match(path)).json(),overlay);
  assert.equal(await (await cache.match(original)).text(),'original practice');
  sw.network=async()=>{throw Error('offline');};
  assert.deepEqual(await (await sw.get(path).result).json(),overlay);
  await assert.rejects(sw.get('questions/german-practice/v3/b2-reading.json').result,/offline/);
});
