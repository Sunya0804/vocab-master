/* Global search over loaded wordbooks. Offline discovery reads Cache Storage only. */
'use strict';
let searchQuery = '', searchLimit = 100, discoveryJob = null, discoveryFinished = false;
let searchReturn = null, searchDayFocused = '';

async function discoverCachedPackage(entry) {
  if (!('caches' in window)) return false;
  try {
    const response = await caches.match(new URL(`./packages/${entry.file}`, location.href).href);
    if (!response?.ok) return false;
    const pkg = await response.json(), index = builtins.indexOf(entry);
    if (!validPackage(pkg) || pkg.id !== entry.id) return false;
    if (index >= 0) builtins[index] = pkg;
    return true;
  } catch (_) { return false; }
}

async function discoverWordbooks(retry = false) {
  if (discoveryJob || (discoveryFinished && !retry)) return discoveryJob;
  discoveryFinished = false;
  discoveryJob = (async () => {
    const unloaded = builtins.filter(pkg => !packageReady(pkg));
    if (navigator.onLine) await loadPackages(unloaded.map(pkg => pkg.id));
    else await Promise.all(unloaded.map(discoverCachedPackage));
  })().finally(() => {
    discoveryJob = null;
    discoveryFinished = true;
    if (location.hash === '#/search') updateSearchResults();
    if (location.hash === '#/stats') render();
  });
  return discoveryJob;
}

function discoveryNotice(readyText = '기본 단어장과 가져온 단어장 전체를 검색해요.') {
  const missing = packages().filter(pkg => !packageReady(pkg)).length;
  return !discoveryFinished ? '단어장을 불러오고 있어요. 준비된 단어장부터 보여 드려요.'
    : !navigator.onLine ? `오프라인에서는 저장된 단어장만 이용할 수 있어요.${missing ? ` ${missing}개 단어장은 연결 후 이용할 수 있어요.` : ''}`
    : missing ? `${missing}개 단어장을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.` : readyText;
}

function lexicalSearchDetails(word, pkg) {
  const details = typeof wordDetails === 'function' ? wordDetails(word, pkg.id) : null;
  const senses = typeof additionalSenses === 'function' ? additionalSenses(word, pkg.id) : [];
  if (!/^de/i.test(pkg.lang || '') || !String(word[2] || '').split('/').includes('명')) return {senses};
  const info = pkg.wordInfo?.[word[0]], map = details?.grammar?.bySense;
  const review = Array.isArray(map) ? map.filter(row => row?.gloss && (row.singularOnly || row.plural?.length)) : [];
  // A reviewed mapping supersedes the coarse source list (e.g. Rat is not the singular of Ratschläge).
  const plurals = review.length ? review.flatMap(row => Array.isArray(row.plural) && !row.singularOnly
    ? row.plural.map(form => [form, '명', row.gloss]) : [])
    : Array.isArray(info?.plural) && !info.pluralOnly && !info.singularOnly
      ? info.plural.map(form => [form, '명', word[1]]) : [];
  return {senses, plurals};
}

// Route token combines the immutable Day row's slot and identity; a changed or removed row cannot silently open its neighbor.
function searchWordToken(word) {
  let hash = 2166136261;
  const row = JSON.stringify(word.slice(0, 5));
  for (let i = 0; i < row.length; i++) hash = Math.imul(hash ^ row.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}
function searchTargetIndex(parts, unit) {
  if (parts.length !== 6 || !/^\d+$/.test(parts[2]) || !/^(?:[0-9]|1[0-9])$/.test(parts[4])) return -1;
  const index = Number(parts[4]), word = unit.words[index];
  return word && searchWordToken(word) === parts[5] ? index : -1;
}
const searchDayHash = result => `${dayHash(result.pkgId, result.day)}/w/${result.index}/${searchWordToken(result.word)}`;
const searchReturnLink = () => back('#/search', '검색 결과로 돌아가기');

function focusSearchDay(index, route) {
  const row = main.querySelectorAll('.word-list > .word-row')[index];
  if (!row) return;
  const backLink = main.querySelector('.back-link');
  if (backLink) backLink.outerHTML = searchReturnLink();
  row.setAttribute('tabindex', '-1');
  row.classList.add('search-day-target');
  if (searchDayFocused === route) return;
  searchDayFocused = route;
  row.focus({preventScroll:true});
  row.scrollIntoView({block:'center'});
}

function rememberSearch() {
  const active = document.activeElement;
  searchReturn = {top:window.scrollY || 0, link:active?.matches('.search-result') ? active.getAttribute('href') : null,
    input:active?.id === 'word-search'};
}
function restoreSearch() {
  const {top = 0, link, input} = searchReturn || {};
  const restore = () => {
    if (location.hash !== '#/search') return;
    if (link) Array.from(main.querySelectorAll('.search-result')).find(target => target.getAttribute('href') === link)?.focus({preventScroll:true});
    else if (input) main.querySelector('#word-search')?.focus({preventScroll:true});
    window.scrollTo(0, top);
  };
  restore();
  requestAnimationFrame(restore);
}

const searchPosName = pos => String(pos || '').split('/').filter(Boolean).map(p =>
  ({명:'명사', 동:'동사', 형:'형용사', 부:'부사', 전:'전치사', 접:'접속사', 감:'감탄사', 대:'대명사', 수:'수사', 관:'관사'})[p] || p).join(' · ');

function searchMark(value) {
  const text = String(value || ''), query = searchQuery.trim();
  if (!query || !text) return escape(text);
  const offset = text.toLowerCase().indexOf(query.toLowerCase());
  if (offset < 0) return escape(text);
  return `${escape(text.slice(0, offset))}<mark>${escape(text.slice(offset, offset + query.length))}</mark>${escape(text.slice(offset + query.length))}`;
}

function searchCardHTML(result) {
  const {pkgId, pkgName, day, word, match} = result;
  const lang = escape(packageLang(pkgId));
  const pos = searchPosName(match.pos);
  const plural = match.kind === 'plural' ? `<span class="search-match-form"><small>복수형</small> <strong lang="${lang}">${searchMark(match.field)}</strong></span>` : '';
  const example = match.kind === 'example' ? `<span class="search-match-example" lang="${match.field === 'ko' ? 'ko' : lang}">${searchMark(match.field === 'ko' ? match.translation : match.example)}</span>` : '';
  return `<li><a class="search-result" href="${escape(searchDayHash(result))}">
    <span class="search-result-title"><strong lang="${lang}">${searchMark(word[0])}</strong>${confusedBadge(word, pkgId)}</span>
    ${plural}<span class="search-match-meaning" lang="ko">${pos ? `<span class="search-pos">${escape(pos)}</span> ` : ''}<span>${searchMark(match.gloss)}</span></span>${example}
    <small class="search-location">${escape(pkgName)} · Day ${day + 1}</small>
  </a></li>`;
}

function searchResultsHTML() {
  const results = Core.searchMatches(packages(), searchQuery, lexicalSearchDetails);
  const shown = results.slice(0, searchLimit);
  return `<p class="session-note">${escape(discoveryNotice())}</p>${navigator.onLine && discoveryFinished && packages().some(pkg => !packageReady(pkg)) ? '<button data-action="discover-retry">다시 불러오기</button>' : ''}
    <p class="search-count" role="status">${searchQuery.trim() ? `검색 결과 ${results.length}개${results.length > shown.length ? ` · ${shown.length}개 표시` : ''}` : '단어, 뜻 또는 예문을 입력해 주세요.'}</p>
    ${shown.length ? `<ul class="search-results">${shown.map(searchCardHTML).join('')}</ul>${shown.length < results.length ? '<button class="secondary full" data-action="search-more">검색 결과 더 보기</button>' : ''}` : searchQuery.trim() ? '<p class="session-note">일치하는 단어가 없어요. 다른 단어나 뜻으로 검색해 보세요.</p>' : ''}`;
}

function updateSearchResults() {
  const region = main.querySelector('#search-results');
  if (!region) return;
  const active = document.activeElement, link = active?.matches('.search-result') ? active.getAttribute('href') : null;
  region.innerHTML = searchResultsHTML();
  if (link) Array.from(main.querySelectorAll('.search-result')).find(target => target.getAttribute('href') === link)?.focus({preventScroll:true});
}

function renderSearch() {
  void discoverWordbooks();
  return `${back('#/home')}${intro('', '전체 단어 검색')}<label class="field" for="word-search">단어 · 뜻 · 예문<input id="word-search" type="search" value="${escape(searchQuery)}" placeholder="예: acquire, 계약, Banken" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div id="search-results">${searchResultsHTML()}</div>`;
}

main.addEventListener('input', event => {
  if (event.target.id !== 'word-search') return;
  searchQuery = event.target.value;
  searchLimit = 100;
  updateSearchResults();
});
main.addEventListener('click', event => {
  if (event.target.closest('[data-action="search-more"]')) {
    const firstNew = searchLimit;
    searchLimit += 100;
    updateSearchResults();
    main.querySelectorAll('.search-result')[firstNew]?.focus();
  }
  if (event.target.closest('[data-action="discover-retry"]')) {
    void discoverWordbooks(true);
    if (location.hash === '#/search') { updateSearchResults(); main.querySelector('#word-search')?.focus(); }
    else render();
  }
});
window.addEventListener('online', () => {
  if (location.hash === '#/search') { void discoverWordbooks(true); updateSearchResults(); }
  else if (location.hash === '#/stats') { void discoverWordbooks(true); render(); }
});
window.addEventListener('offline', () => {
  if (location.hash === '#/search') { void discoverWordbooks(true); updateSearchResults(); }
  else if (location.hash === '#/stats') render();
});
function featureLinks() { return '<nav class="feature-links" aria-label="학습 도구"><a href="#/stats">학습 통계</a></nav>'; }
