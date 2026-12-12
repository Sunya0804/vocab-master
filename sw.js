'use strict';
const CACHE_VERSION = 'vocab-master-shell-v81-mobile2';
const DICTIONARY_CACHE = 'vocab-master-dictionary-lookups-v1';
const DICTIONARY_ROUTE_CACHE = 'vocab-master-dictionary-routes-v1';
const DICTIONARY_PREFIX_CACHE = 'vocab-master-dictionary-prefix-v1';
const PACKAGE_CACHE = 'vocab-master-packages';
const QUESTION_CACHE = 'vocab-master-questions';
// The expanded banks keep their own cache so a first online visit to the
// updated shell cannot pick up an older practice bank from the mock cache.
const PRACTICE_CACHE = 'vocab-master-practice-v66';
const LEARNING_CACHE = 'vocab-master-extra-practice-content-v1';
const QUESTION_FILES = [1, 2, 3, 4, 5, 6, 7].map(part => `questions/toeic-part${part}.json`);
const SCOPE = self.registration.scope;
const APP_SHELL = ['./', './index.html', './style.css', './ui-meaning.css', './ui-flow.css', './ui-search.css', './ui-context-practice.css', './ui-learning.css', './ui-theme.css', './ui-desktop-study.css', './ui-desktop-mock.css', './ui-desktop-stats.css', './ui-mobile-study.css', './ui-mobile-mock.css', './ui-mobile-stats.css', './ui-mobile-listen.css', './ui-mobile-pages.css', './ui-mobile-exam.css', './js/theme.js', './js/sounds.js', './app.js', './js/search.js', './js/dictionary.js', './js/dictionary-prefix.js', './js/dictionary-overlay.js', './js/dictionary-translation.js', './data/english-dictionary/index.json', './data/english-dictionary/ko-index.json', './js/stats.js', './js/dictation.js', './js/shared.js', './js/word-relations.js', './js/english-details-data.js', './js/german-lexicon.js', './js/german-progress-data.js', './js/context-practice.js', './js/lexical-details.js', './js/cloze-feedback.js', './js/cloze-routing.js', './data/cloze-lookup.json', './js/study.js', './js/listen.js', './js/exam.js', './js/mock.js', './js/learning-bank.js', './js/learning-ui.js', './js/install.js', './js/settings.js', './core.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

const reloadRequest = url => new Request(new URL(url, SCOPE).href, {cache:'reload'});

async function precachePackages() {
  // Packages are optional at installation. One unavailable file must not reject
  // the new app shell or prevent the next package from being cached.
  try {
    const cache = await caches.open(PACKAGE_CACHE);
    const indexRequest = reloadRequest('./packages/index.json');
    const response = await fetch(indexRequest);
    if (!response.ok) return;
    await cache.put(indexRequest, response.clone()).catch(() => {});
    const entries = await response.json();
    if (!Array.isArray(entries)) return;
    const files = entries.map(entry => entry && entry.file);
    await Promise.allSettled(files.filter(file => typeof file === 'string' && /^[\w.-]+\.json$/.test(file)).map(async file => {
      const request = reloadRequest(`./packages/${file}`);
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response);
    }));
  } catch (_) { /* Online requests can fill the package cache after installation. */ }
}

async function precacheToeicPractice() {
  // Preserve the legacy cold-offline practice banks. Upgrades with the same
  // practice revision already cached need not fetch those multi-megabyte files.
  try {
    const cache = await caches.open(PRACTICE_CACHE);
    await Promise.allSettled(QUESTION_FILES.map(async file => {
      const request = reloadRequest('./'+file);
      if (await cache.match(request)) return;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response);
    }));
  } catch (_) { /* An online practice visit can fill a missing file later. */ }
}

async function precacheLearningIndex() {
  // A cold page can request the catalog before its first SW controller is
  // active. Cache this small index only, so already opened topics recover
  // offline without prefetching the new grammar and conversation topics.
  try {
    const url = new URL('./questions/learning/index.json', SCOPE);
    const response = await fetch(reloadRequest(url.href));
    if (response.ok) await (await caches.open(LEARNING_CACHE)).put(url.href,response);
  } catch (_) { /* The next online route can fill this cache. */ }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(APP_SHELL.map(reloadRequest));
    // Keep legacy TOEIC prewarming; only the new topic banks are loaded on demand.
    await Promise.all([precachePackages(),precacheToeicPractice(),precacheLearningIndex()]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('vocab-master-') && ![CACHE_VERSION, PACKAGE_CACHE, QUESTION_CACHE, PRACTICE_CACHE, LEARNING_CACHE, DICTIONARY_CACHE, DICTIONARY_PREFIX_CACHE, DICTIONARY_ROUTE_CACHE].includes(name)).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const url = new URL(request.url);
  const relative = url.pathname.slice(new URL(SCOPE).pathname.length);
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
  if(/^data\/english-dictionary\/(?:(?:[a-z]|other|ko-en)-[a-f0-9]{12}|auto\/ko-auto-[a-f0-9]{16})\.json\.gz$/.test(relative)){
    event.respondWith((async()=>{
      const cache=await caches.open(DICTIONARY_PREFIX_CACHE),hit=await cache.match(request);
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
  const isShell = APP_SHELL.some(asset => asset.slice(2) === relative);
  if (!isPackage && !isQuestion && !isShell && request.mode !== 'navigate') return;
  event.respondWith((async () => {
    if (isPackage || isQuestion) {
      const cache = await caches.open(isPractice ? PRACTICE_CACHE : isQuestion ? QUESTION_CACHE : PACKAGE_CACHE);
      const key = new Request(url.origin + url.pathname);
      const network = (async () => {
        const response = await fetch(new Request(request, {cache:'no-cache'}));
        if (response.ok) await cache.put(key, response.clone()).catch(() => {});
        return response;
      })();
      if (isPractice) {
        event.waitUntil(network.catch(() => {}));
        const cached = await cache.match(key);
        if (cached) return cached;
        // If upgrade precaching was interrupted, try the online bank before
        // falling back to an older offline copy; never copy that into v66.
        try { const response = await network; if (response.ok) return response; } catch (_) {}
        return await (await caches.open(QUESTION_CACHE)).match(key) || await network;
      }
      // Prefer current catalogs and mock questions so revised image paths take effect online.
      if (isMock || relative === 'packages/index.json') {
        try { const response = await network; if (response.ok) return response; } catch (_) {}
        return await cache.match(key) || await network;
      }
      // Serve cached learning data immediately; refresh for next time.
      event.waitUntil(network.catch(() => {}));
      return await cache.match(key) || await network;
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
