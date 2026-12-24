'use strict';
const CACHE_VERSION = 'vocab-master-shell-v107-english-exams';
const DICTIONARY_CACHE = 'vocab-master-dictionary-lookups-v1';
const DICTIONARY_ROUTE_CACHE = 'vocab-master-dictionary-routes-v1';
const DICTIONARY_PREFIX_CACHE = 'vocab-master-dictionary-prefix-v1';
const GERMAN_DICTIONARY_CACHE = 'vocab-master-german-dictionary-v1';
const GERMAN_CATALOG_CACHE = 'vocab-master-german-catalog-v1';
const GERMAN_CATALOG_PATH = 'data/german-dictionary/manifest.json';
const GERMAN_LEGACY_SHELLS = ['vocab-master-shell-v100-dictionary-search-ui', 'vocab-master-shell-v99-german-dictionary'];
const PACKAGE_CACHE = 'vocab-master-packages';
const QUESTION_CACHE = 'vocab-master-questions';
// The expanded banks keep their own cache so a first online visit to the
// updated shell cannot pick up an older practice bank from the mock cache.
const PRACTICE_CACHE = 'vocab-master-practice-v66';
const GERMAN_EXAM_CACHE = 'vocab-master-de-exam-v1';
const GERMAN_PRACTICE_CACHE = 'vocab-master-de-practice-v1';
const LEARNING_CACHE = 'vocab-master-extra-practice-content-v1';
const QUESTION_FILES = [1, 2, 3, 4, 5, 6, 7].map(part => `questions/toeic-part${part}.json`);
const SCOPE = self.registration.scope;
const APP_SHELL = ['./', './index.html', './style.css', './ui-meaning.css', './ui-flow.css', './ui-search.css', './ui-context-practice.css', './ui-learning.css', './ui-theme.css', './ui-desktop-study.css', './ui-desktop-mock.css', './ui-desktop-stats.css', './ui-mobile-study.css', './ui-mobile-mock.css', './ui-mobile-stats.css', './ui-mobile-listen.css', './ui-mobile-pages.css', './ui-mobile-exam.css', './ui-english-exam.css', './js/theme.js', './js/sounds.js', './app.js', './js/search.js', './js/dictionary.js', './js/dictionary-prefix.js', './js/german-dictionary.js', './js/dictionary-overlay.js', './js/dictionary-translation.js', './data/english-dictionary/index.json', './data/english-dictionary/ko-index.json', './js/stats.js', './js/dictation.js', './js/shared.js', './js/word-relations.js', './js/english-details-data.js', './js/german-lexicon.js', './js/german-progress-data.js', './js/context-practice.js', './js/lexical-details.js', './js/cloze-feedback.js', './js/cloze-routing.js', './data/cloze-lookup.json', './js/study.js', './js/listen.js', './js/exam.js', './js/pilot-listening-cues.js', './js/listening-catalog.js', './js/pilot-listening.js', './js/mock.js', './js/learning-bank.js', './js/learning-ui.js', './js/german-exam.js', './js/english-exam-content.js', './js/english-exam-media.js', './js/english-exam.js', './js/german-grading.js', './js/install.js', './js/settings.js', './core.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

const reloadRequest = url => new Request(new URL(url, SCOPE).href, {cache:'reload'});

// Keep the existing data cache names across shell upgrades. Revalidate by
// file, even if the browser's separate HTTP cache has already been evicted.
async function refreshData(cache, key, hit, mode = 'no-cache') {
  const headers = new Headers();
  const etag = hit?.headers.get('ETag'), modified = hit?.headers.get('Last-Modified');
  if (etag) headers.set('If-None-Match', etag);
  else if (modified) headers.set('If-Modified-Since', modified);
  const response = await fetch(new Request(key, {headers, cache:mode}));
  if (response.status === 304 && hit) return hit;
  if (response.ok) await cache.put(key, response.clone()).catch(() => {});
  return response;
}

async function precacheIndex(name, path) {
  try {
    const cache = await caches.open(name), key = new Request(new URL(path, SCOPE));
    await refreshData(cache, key, await cache.match(key));
  } catch (_) { /* A failed catalog update leaves the previous copy usable. */ }
}

async function serveData(event, name, key, isPractice) {
  const cache = await caches.open(name);
  const hit = await cache.match(key);
  if (hit) {
    // Explicit offline downloads reuse an already stored body without a second transfer.
    if (event.request.cache !== 'force-cache') event.waitUntil(refreshData(cache, key, hit).catch(() => {}));
    return hit;
  }
  // Pre-v66 practice banks share the question cache with mocks. Keep them
  // available offline but do not mark them as the expanded practice revision.
  const old = isPractice && await (await caches.open(QUESTION_CACHE)).match(key);
  try {
    const mode = event.request.cache === 'force-cache' ? 'force-cache' : 'no-cache';
    const response = await refreshData(cache, key, null, mode);
    return !response.ok && old ? old : response;
  } catch (error) {
    if (old) return old;
    throw error;
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(APP_SHELL.map(reloadRequest));
    await Promise.all([
      precacheIndex(PACKAGE_CACHE, './packages/index.json'),
      precacheIndex(LEARNING_CACHE, './questions/learning/index.json')
    ]);
    // The runtime is optional and installs even before the authored dataset exists.
    await precacheIndex(CACHE_VERSION, './js/dictionary-authored-examples.js');
    await self.skipWaiting();
  })());
});

async function validGermanCatalog(response) {
  if (!response?.ok) return false;
  try {
    const m = await response.clone().json();
    return m?.version===1 && m.language==='de' && typeof m.revision==='string' &&
      /^[A-Za-z0-9_-]{1,40}$/.test(m.revision) && Array.isArray(m.prefix) && Array.isArray(m.exact);
  } catch (_) { return false; }
}

async function legacyGermanCatalog(key, names) {
  for (const name of GERMAN_LEGACY_SHELLS) {
    if (!names.includes(name)) continue;
    const response = await (await caches.open(name)).match(key);
    if (await validGermanCatalog(response)) return {name, response};
  }
  return null;
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Earlier shells stored the German catalog alongside code, but shards were already independent.
    let preserveLegacy;
    const key = new Request(new URL(GERMAN_CATALOG_PATH, SCOPE));
    const legacy = await legacyGermanCatalog(key, names);
    if (legacy) {
      try {
        const catalog = await caches.open(GERMAN_CATALOG_CACHE);
        if (!(await validGermanCatalog(await catalog.match(key)))) await catalog.put(key, legacy.response);
      } catch (_) { preserveLegacy = legacy.name; } // Keep the last usable catalog if migration cannot write.
    }
    await Promise.all(names.filter(name => name.startsWith('vocab-master-shell-') && name !== CACHE_VERSION && name !== preserveLegacy)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const url = new URL(request.url);
  const relative = url.pathname.slice(new URL(SCOPE).pathname.length);
  // The tiny index is network-first so data-only releases don't require a shell bump.
  // Content-addressed manifests are immutable. No release media enters the offline shell.
  if (/^audio\/catalog\/(?:index|[a-z0-9-]+\.[a-f0-9]{12,64})\.json$/.test(relative)) {
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_VERSION), hit=await cache.match(request);
      if(hit && relative!=='audio/catalog/index.json')return hit;
      try{
        const res=await fetch(request);
        if(res.ok && /^application\/json\b/i.test(res.headers.get('Content-Type')||'')){
          await cache.put(request,res.clone()).catch(()=>{});return res;
        }
        return hit||res;
      }catch(err){if(hit)return hit;throw err;}
    })());return;
  }
  // Only cache the opened, content-addressed exam form. Audio tracks never enter the shell.
  if (/^questions\/english-exams\/v1\/(?:toefl|teps)\/(?:0[1-9]|1\d|20)\.[a-f0-9]{16}\.json$/.test(relative)) {
    event.respondWith((async () => {
      const cache=await caches.open('vocab-master-en-exams-v1'), hit=await cache.match(request);
      if (hit && request.cache!=='reload') return hit;
      const response=await fetch(request);
      if (response.ok && /^application\/json\b/i.test(response.headers.get('Content-Type')||'')) {
        await cache.put(request,response.clone()).catch(()=>{});
      }
      return response;
    })());
    return;
  }
  const readingRevision = /^questions\/german-practice\/v3\/(b2|c2)-reading\.json$/.exec(relative);
  if (readingRevision) {
    event.respondWith((async ()=>{
      const cache=await caches.open(GERMAN_PRACTICE_CACHE), key=new Request(url.origin+url.pathname);
      const hit=await cache.match(key);
      if (hit && request.cache!=='reload') return hit;
      const response=await fetch(new Request(key,{cache:'no-cache'}));
      if (response.ok) {
        try {
          const data=await response.clone().json();
          if (data?.base==='v2' && data.revision==='v3' &&
              data.level===readingRevision[1].toUpperCase() && data.teil===(readingRevision[1]==='b2'?2:3) &&
              Array.isArray(data.groups) && data.groups.length===56 &&
              data.groups.every((g,i)=>g?.n===i+9 && g.row?.items?.length===6)) {
            await cache.put(key,response.clone()).catch(()=>{});
          }
        } catch (_) { /* Never cache an HTML error or a mismatched revision. */ }
      }
      return response;
    })());
    return;
  }
  if (/^questions\/german-practice\/v[12]\/(?:a1|a2|b1|b2|c1|c2)\.json$/.test(relative)) {
    event.respondWith(serveData(event, GERMAN_PRACTICE_CACHE, new Request(url.origin + url.pathname), false));
    return;
  }
  if (/^questions\/german-exam\/v[12]\/(?:a1|a2|b1|b2|c1|c2)\.json$/.test(relative)) {
    event.respondWith(serveData(event, GERMAN_EXAM_CACHE, new Request(url.origin + url.pathname), false));
    return;
  }
  const isPackage = relative.startsWith('packages/');
  // Part 1 photos, mock tests and their photos are cached once opened, like question files, so they open offline.
  const isMock = /^questions\/mock\/mock-[1-9]\d*\.json$/.test(relative);
  const isPractice = QUESTION_FILES.includes(relative);
  const isQuestion = isMock || isPractice || /^images\/(?:part1|part1-drawn|mock)\/[\w.-]+\.webp$/.test(relative);
  const isLearningIndex = relative === 'questions/learning/index.json';
  const isLearningTopic = /^questions\/learning\/(?:grammar|conversation)\/[a-z-]+\.[a-f0-9]{20}\.json$/.test(relative);
  if (isLearningIndex || isLearningTopic) {
    event.respondWith((async () => {
      const cache = await caches.open(LEARNING_CACHE);
      const key = new Request(url.origin + url.pathname);
      const hit = await cache.match(key);
      if (isLearningTopic && request.cache !== 'reload' && hit) return hit;
      try {
        const response = await fetch(new Request(request, {cache:'no-cache'}));
        if (response.ok) {
          await cache.put(key, response.clone()).catch(() => {});
          // Keep at most 60 topic revisions plus the index. Old revisions remain
          // independently cacheable for clients still holding the old catalog.
          const keys = await cache.keys();
          const topics = keys.filter(req => !req.url.endsWith('/index.json'));
          await Promise.all(topics.slice(0,Math.max(0,topics.length-60)).map(req=>cache.delete(req)));
          return response;
        }
        return hit || response;
      } catch (error) {
        if(hit) return hit;
        throw error;
      }
    })());
    return;
  }
  if(/^data\/english-dictionary\/auto\/route-[0-7](?:-\d+)?\.json$/.test(relative)){
    event.respondWith((async()=>{
      const cache=await caches.open(DICTIONARY_ROUTE_CACHE);
      try{
        const response=await fetch(request);
        if(response.ok)await cache.put(request,response.clone()).catch(()=>{});
        return response.ok?response:(await cache.match(request))||response;
      }catch(error){
        const previous=await cache.match(request);
        if(previous)return previous;
        throw error;
      }
    })());
    return;
  }
  // Keep the catalog fresh even when a data-only release does not bump the shell.
  // A deployment error must not replace the last usable copy with an HTML error page.
  if(relative===GERMAN_CATALOG_PATH){
    event.respondWith((async()=>{
      const cache=await caches.open(GERMAN_CATALOG_CACHE), key=new Request(url.origin+url.pathname);
      const fallback=async()=>await cache.match(key) || (await legacyGermanCatalog(key, await caches.keys()))?.response;
      try{
        const response=await fetch(new Request(key,{cache:'no-cache'}));
        if(await validGermanCatalog(response)){
          await cache.put(key,response.clone()).catch(()=>{});
          return response;
        }
        return await fallback() || response;
      }catch(error){
        const cached=await fallback();
        if(cached)return cached;
        throw error;
      }
    })());
    return;
  }
  const isGermanShard = /^data\/german-dictionary\/(?:prefix|exact)\/[0-3][0-9a-f]\.json\.gz$/.test(relative) &&
    /^\?rev=[A-Za-z0-9_-]{1,40}$/.test(url.search);
  if(isGermanShard || /^data\/english-dictionary\/(?:(?:[a-z]|other|ko-en)-[a-f0-9]{12}|auto\/ko-auto-[a-f0-9]{16})\.json\.gz$/.test(relative)){
    event.respondWith((async()=>{
      const cache=await caches.open(isGermanShard ? GERMAN_DICTIONARY_CACHE : DICTIONARY_PREFIX_CACHE),hit=await cache.match(request);
      if(hit)return hit;
      const network=await fetch(request);
      if(network.ok)try{
        await cache.put(request,network.clone());
        const keys=await cache.keys();
        await Promise.all(keys.slice(0,Math.max(0,keys.length-24)).map(key=>cache.delete(key)));
      }catch(_){}
      return network;
    })());
    return;
  }
  const isShell = relative === 'js/dictionary-authored-examples.js' || APP_SHELL.some(asset => asset.slice(2) === relative);
  if (!isPackage && !isQuestion && !isShell && request.mode !== 'navigate') return;
  event.respondWith((async () => {
    if (isPackage || isPractice) {
      return serveData(event, isPractice ? PRACTICE_CACHE : PACKAGE_CACHE, new Request(url.origin + url.pathname), isPractice);
    }
    if (isQuestion) {
      const cache = await caches.open(QUESTION_CACHE), key = new Request(url.origin + url.pathname);
      const hit = await cache.match(key);
      // Mocks prefer the current revision so online image paths stay consistent.
      if (hit && !isMock) {
        event.waitUntil(refreshData(cache, key, hit).catch(() => {}));
        return hit;
      }
      try {
        const response = await refreshData(cache, key, hit);
        return response.ok ? response : hit || response;
      } catch (error) {
        if (hit) return hit;
        throw error;
      }
    }
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request, {ignoreSearch:true});
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && isShell) {
        const copy = response.clone();
        event.waitUntil(cache.put(request, copy).catch(() => {}));
      }
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const shell = await cache.match(new URL('./index.html', SCOPE).href);
        if (shell) return shell;
      }
      throw error;
    }
  })());
});
