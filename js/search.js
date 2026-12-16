/* Global search over loaded wordbooks. Offline discovery reads Cache Storage only. */
'use strict';
let searchQuery = '', searchLimit = 100, discoveryJob = null, discoveryFinished = false;
let discoveryScope, searchCache;
const SEARCH_SCOPES={en:'영어',de:'독일어',books:'학습 단어장만'};
const suggestionLabel = scope => scope==='de'?'독한사전 추천':scope==='en'?'영어 사전 추천':'학습 단어장';
let searchScope=null, dictionaryState=null, dictionaryToken=0, suggestionToken=0;
const translationSnippets=[];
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

const inScope = (pkg,scope) => scope === 'books' || (pkg.lang || 'en-US').split('-')[0].toLowerCase() === scope;
async function discoverWordbooks(retry = false) {
  if (typeof packageIndexPending !== 'undefined' && packageIndexPending) return;
  const scope = location.hash === '#/search' ? scopeForSearch() : 'stats';
  // The index can arrive while the user is typing. Keep the existing input in place.
  if (retry && scope !== 'stats') {
    const select = main.querySelector('#search-scope');
    if (select) {
      select.hidden = searchLanguages().length < 2;
      select.value = scope;
      main.querySelector('#word-search').placeholder = searchPlaceholder(scope);
    }
  }
  if (scope === discoveryScope && (discoveryJob || (discoveryFinished && !retry))) return discoveryJob;
  discoveryScope = scope;
  discoveryFinished = false;
  const selected = builtins.filter(pkg => scope === 'stats' || inScope(pkg,scope));
  const unloaded = selected.filter(pkg => !packageReady(pkg));
  const resources = scope === 'stats' ? [] : vocabularyFor('search',selected.map(pkg => pkg.id));
  const books = navigator.onLine ? loadPackages(unloaded.map(pkg => pkg.id)) : Promise.all(unloaded.map(discoverCachedPackage));
  const job = Promise.allSettled([books,...resources.map(name => loadVocabulary(name))]).then(() => {
    if (discoveryJob !== job) return;
    discoveryJob = null;
    discoveryFinished = true;
    if (scope !== 'stats' && location.hash === '#/search') {
      updateSearchResults();
      if (scope === 'de') {
        // The course books can arrive after a fast dictionary hit. Patch only
        // their own section; keep the details, scroll position and focus intact.
        for (const target of main.querySelectorAll('[data-de-book-head]'))
          target.innerHTML = germanBookHTML(target.dataset.deBookHead);
      }
    }
    if (scope === 'stats' && location.hash === '#/stats') render();
  });
  discoveryJob = job;
  return job;
}

function discoveryNotice(readyText = '기본 단어장과 가져온 단어장 전체를 검색해요.', items = packages()) {
  const missing = items.filter(pkg => !packageReady(pkg)).length;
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

// A Day row may appear in both columns. Restore the exact link that had focus.
function focusedSearchKey() {
  const active = document.activeElement;
  return active?.matches('.search-result') ? active.dataset.resultKey : null;
}
function focusSearchKey(key) {
  if (key) Array.from(main.querySelectorAll('.search-result')).find(a => a.dataset.resultKey === key)?.focus({preventScroll:true});
}

function rememberSearch() {
  const active = document.activeElement;
  searchReturn = {top:window.scrollY || 0, link:focusedSearchKey(),
    input:active?.id === 'word-search'};
}
function restoreSearch() {
  const {top = 0, link, input} = searchReturn || {};
  const restore = () => {
    if (location.hash !== '#/search') return;
    if (link) focusSearchKey(link);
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

function searchCardHTML(result, isExample, index) {
  const {pkgId, pkgName, day, word, match} = result;
  const lang = escape(packageLang(pkgId));
  const pos = searchPosName(match.pos);
  const plural = match.kind === 'plural' ? `<span class="search-match-form"><small>복수형</small> <strong lang="${lang}">${searchMark(match.field)}</strong></span>` : '';
  const example = isExample ? `<span class="search-match-example" lang="${match.field === 'ko' ? 'ko' : lang}">${searchMark(match.field === 'ko' ? match.translation : match.example)}</span>` : '';
  const title = `<span class="search-result-title"><strong lang="${lang}">${searchMark(word[0])}</strong>${confusedBadge(word, pkgId)}</span>`;
  const meaning = `<span class="search-match-meaning" lang="ko">${pos ? `<span class="search-pos">${escape(pos)}</span> ` : ''}<span>${searchMark(match.gloss)}</span></span>`;
  const href = escape(searchDayHash(result));
  return `<li><a class="search-result" href="${href}" data-result-key="${isExample ? 'ex' : 'word'}${href}" data-hit="${index}">
    ${example || `${title} ${plural}${meaning}`}
    <small class="search-location">${example ? `${title} · ` : ''}${escape(pkgName)} · Day ${day + 1}</small>
  </a>${isExample ? '' : starButton(word, pkgId)}</li>`;
}

function searchLanguages() {
  const books = packages();
  return ['en','de'].filter(lang => books.some(pkg => inScope(pkg, lang)));
}
function scopeForSearch(languages = searchLanguages()) {
  if (languages.length === 1) return languages[0];
  return searchScope || (/^german-/.test(selectedPackage) || /^de(?:-|$)/i.test(packageLang(selectedPackage)) ? 'de' : 'en');
}
const searchPlaceholder = scope => scope==='de'?'예: Haus, 계약, Banken':scope==='en'?'예: archduke, 계약, imperialism':'예: acquire, 계약, Banken';
const posNames={noun:'명사',verb:'동사',adjective:'형용사',adj:'형용사',adverb:'부사',adv:'부사',pronoun:'대명사',proper_noun:'고유명사',name:'고유명사',preposition:'전치사',prep:'전치사',conjunction:'접속사',interjection:'감탄사',intj:'감탄사',phrase:'구',article:'관사',determiner:'한정사',numeral:'수사'};
const tagNames={slang:'속어','internet-slang':'인터넷 속어',colloquial:'구어',informal:'비격식',vulgar:'비속어',offensive:'모욕적 표현',derogatory:'비하 표현',historical:'역사 용어',archaic:'고어',obsolete:'현재 거의 안 씀',masculine:'남성 (der)',feminine:'여성 (die)',neuter:'중성 (das)'};
function translationButton(raw,kind){
  if(!globalThis.DictionaryTranslation||!raw)return '';
  const index=translationSnippets.push(raw)-1;
  return `<div class="dict-translate-row"><button type="button" class="secondary" data-dict-translate="${index}">한국어 ${kind}</button><p class="dict-translation" aria-live="polite"></p></div>`;
}
async function translateDictionaryText(button){
  const id=Number(button.dataset.dictTranslate);
  const text=translationSnippets[id];
  const status=button.parentElement?.querySelector('.dict-translation');
  if(!text||!status||button.disabled)return;
  button.disabled=true;status.textContent='한국어로 해석하고 있어요.';
  const result=await DictionaryTranslation.translate(text);
  if(!button.isConnected)return;
  if(result.status==='ready'){
    status.textContent=(result.kind==='device'?'기기 자동 번역: ':'MyMemory 자동 번역: ')+result.text;
    button.hidden=true;
  }else{
    status.textContent=result.status==='rate'?'번역 서비스의 오늘 한도에 도달했어요.':result.status==='long'?'문장이 길어 한 번에 번역할 수 없어요.':'한국어 해석을 불러오지 못했어요. 원문은 그대로 볼 수 있어요.';
    button.disabled=false;
  }
}
// Course glosses are not Wiktionary senses. Preserve their articles and
// capitalization (der See, die See; der Morgen vs morgen) and label the source.
const germanCourseIndexes = new WeakMap();
function germanBookRows(head) {
  const result = new Map();
  for (const pkg of builtins) {
    if (!/^german-[abc][12]$/.test(pkg.id) || !Array.isArray(pkg.words)) continue;
    let index = germanCourseIndexes.get(pkg.words);
    if (!index) {
      index = new Map();
      for (const row of pkg.words) {
        const key = row[0].normalize('NFC').replace(/^(?:der|die|das) /u, '');
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(row);
      }
      germanCourseIndexes.set(pkg.words, index);
    }
    for (const row of index.get(head) || []) result.set(JSON.stringify(row.slice(0,2)), row);
  }
  return [...result.values()];
}

function germanBookHTML(head) {
  const rows = germanBookRows(head);
  if (!rows.length) return '';
  return `<section class="dictionary-korean"><h3>학습 단어장</h3>
    ${rows.map(([word,ko])=>`<p><span lang="de">${escape(word)}</span> <strong lang="ko">${escape(ko)}</strong></p>`).join('')}</section>`;
}

function refreshSuggestions(){
  const zone=main.querySelector('#dictionary-suggestions');
  const token=++suggestionToken;
  if(!zone||typeof zone.replaceChildren!=='function')return;
  zone.replaceChildren();
  const scope=scopeForSearch(), q=searchQuery;
  const prefix=scope==='en'?globalThis.DictionaryPrefix:scope==='de'?globalThis.GermanDictionary:null;
  if(!q.trim()||!prefix)return;
  void prefix.suggest(q).then(rows=>{
    if(token!==suggestionToken||!zone.isConnected||scope!==scopeForSearch()||!rows.length)return;
    const previews=scope==='de'?rows.map(([head,flag,ko])=>{
      const course=germanBookRows(head);
      return [head,flag,course.length?'학습 단어장 · '+course.map(row=>row[1]).join(' / '):ko];
    }):rows;
    zone.innerHTML=`<p class="dict-suggest-label">${suggestionLabel(scope)}</p><ul>${previews.map(([word,flag,ko])=>
      `<li><button type="button" data-dictionary-pick="${escape(word)}"><strong lang="${scope}">${escape(word)}</strong>${flag?'<small class="pill">속어 용례 있음</small>':''}${ko?`<small lang="ko">${escape(ko)}</small>`:''}</button></li>`).join('')}</ul>`;
  }).catch(()=>{ /* Existing wordbook search and exact dictionary lookup stay usable. */ });
}

function renderAuthoredDictionary(value){
  if(!value?.groups?.length)return '';
  const groups=value.groups.map(({pos,gloss,koGloss,examples})=>
    `<li><small class="pill">${escape(posNames[pos]||pos)}</small>
      <p lang="en">${escape(gloss)}</p>${koGloss?`<p lang="ko">${escape(koGloss)}</p>`:''}
      <ul>${examples.map(([en,ko])=>`<li class="dictionary-example"><span lang="en">${escape(en)}</span><br><span lang="ko">${escape(ko)}</span></li>`).join('')}</ul></li>`);
  return `<section class="dictionary-authored dictionary-part" aria-label="직접 작성 예문"><h3>직접 작성 예문</h3>
    <p class="small">이 뜻에 맞춰 새로 쓴 예문이에요. 위키낱말사전 원문 예문을 번역한 것이 아니에요.</p>
    <ol>${groups.slice(0,5).join('')}</ol>${groups.length>5?`<details><summary>직접 작성 예문 더 보기</summary><ol start="6">${groups.slice(5).join('')}</ol></details>`:''}</section>`;
}
function loadAuthoredDictionary(state,token,query){
  if(!globalThis.DictionaryAuthoredExamples||!state?.overlay||state.data?.lang!=='en'||
     query.trim().normalize('NFC')!==state.overlay.head||location.hash!=='#/search')return;
  const current=()=>token===dictionaryToken&&dictionaryState===state&&scopeForSearch()==='en'&&location.hash==='#/search';
  const existing=(state.data.entries||[]).flatMap(entry=>
    (entry.senses||[]).flatMap(sense=>sense.examples||[]));
  void Promise.resolve().then(()=>{
    if(!current())return null;
    return DictionaryAuthoredExamples.lookup(query,state.overlay,existing);
  }).then(value=>{
    if(!current()||!value?.groups?.length||value.head!==state.overlay.head)return;
    state.authored=value;
    const region=main.querySelector('#authored-dictionary-examples');
    // Patch only the optional region: never reset original lookup, translation
    // controls, or keyboard focus while a slow static sidecar finishes.
    if(region)region.innerHTML=renderAuthoredDictionary(value);
  }).catch(()=>{ /* Optional data never alters existing dictionary behavior. */ });
}

const germanPosNames={...posNames,abbrev:'약어',pron:'대명사',character:'문자',prefix:'접두사',num:'수사',
  conj:'접속사',suffix:'접미사',particle:'불변화사',det:'한정사',postp:'후치사',circumfix:'접환사',infix:'접요사',other:'기타'};

function renderGermanEntry({head,senses}) {
  const article=encodeURIComponent(head.replace(/ /g,'_'));
  const reused=senses.some(s=>s.credit==='de+ko');
  const items=senses.map(s=>{
    const gender=tagNames[s.gender];
    const notes=[s.label!=null?`원문 ${escape(s.label)}`:'',s.credit==='de+ko'?'한국어판 참고':''].filter(Boolean);
    return `<li><div class="dictionary-tags"><small class="pill">${escape(germanPosNames[s.pos]||s.pos)}</small>
      ${gender?`<small class="pill">${escape(gender)}</small>`:''}</div>
      <strong lang="ko">${escape(s.ko)}</strong>
      ${notes.length?`<small class="dict-original-label">${notes.join(' · ')}</small>`:''}</li>`;
  });
  return `<article class="dictionary-card dictionary-de" aria-label="독한사전 결과">
    <div class="dictionary-title"><h2 lang="de">${escape(head)}</h2><span class="pill">독한사전</span></div>
    <div data-de-book-head="${escape(head)}">${germanBookHTML(head)}</div>
    <section class="dictionary-part"><h3>사전에 수록된 뜻</h3>
    <p class="dictionary-translate-notice">검토한 일부 뜻만 표시해요. 다른 뜻과 예문은 온라인 사전에서도 확인할 수 있어요.</p>
    <ol>${items.slice(0,5).join('')}</ol>${items.length>5?`<details><summary>뜻 더 보기 (${items.length-5}개)</summary><ol start="6">${items.slice(5).join('')}</ol></details>`:''}
    </section>
    <p class="dictionary-source">위키낱말사전 기여자 · <a href="https://de.wiktionary.org/wiki/${article}" target="_blank" rel="noopener noreferrer">독일어 원문</a>
      ${reused?` · <a href="https://ko.wiktionary.org/wiki/${article}#독일어" target="_blank" rel="noopener noreferrer">한국어 원문</a>`:''}
      · <a href="https://kaikki.org/dewiktionary/rawdata.html" target="_blank" rel="noopener noreferrer">Kaikki/Wiktextract</a>
      · 한국어 번역·가공(AI 활용) · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></p>
  </article>`;
}

function dictionarySourceLink(source) {
  // The edition is determined by the article URL, not the language being studied.
  const match=/^https:\/\/(en|de)\.wiktionary\.org\/wiki\/[^\s"<>\\]+$/i.exec(source);
  if(!match)return '위키낱말사전';
  const edition=match[1].toLowerCase()==='de'?'독일어':'영어';
  return `<a href="${escape(source)}" target="_blank" rel="noopener noreferrer">${edition} 위키낱말사전</a>`;
}

function renderDictionary() {
  if(scopeForSearch()==='books')return '';
  if(!dictionaryState)return '';
  const {status,data,cached,local,koHint,supplement,overlay,german}=dictionaryState;
  if(data?.lang&&data.lang!==scopeForSearch())return '';
  const deCards=german?german.map(renderGermanEntry).join(''):'';
  translationSnippets.length=0;
  const messages={loading:'공개 사전에서 찾는 중이에요.',empty:'공개 사전에서 이 표제어를 찾지 못했어요. 철자나 기본형을 확인해 주세요.',
    invalid:'사전은 영어·독일어 표제어를 조회해요. 한국어 뜻 검색은 단어장 결과를 확인해 주세요.',
    offline:'오프라인이에요. 이 브라우저에서 이전에 찾아 저장된 사전 항목만 볼 수 있어요.',
    error:'공개 사전에 연결하지 못했어요. 단어장 검색은 계속 이용할 수 있어요.',rate:'공개 사전의 요청 한도에 도달했어요. 잠시 뒤 다시 조회해 주세요.'};
  if(german&&local)return deCards + (status==='loading' ? '<p role="status">온라인 사전에서 찾는 중이에요.</p>' :
    `${status!=='ready'?`<p class="session-note" role="status">${escape(messages[status]||messages.error)}</p>`:''}
    <button type="button" class="secondary" data-dict-online>온라인 사전 더 보기</button>`);
  if(status!=='ready')return `<p class="session-note" role="status">${escape(messages[status]||'')}</p>`;
  const lang=escape(data.lang),word=escape(data.word);
  const localized=supplement?`<section class="dictionary-korean"><h3>한국어 위키낱말사전</h3>
    <ol>${supplement.entries.map(entry=>`<li>${entry.pos!=='unknown'?`<small class="pill">${escape(posNames[entry.pos]||entry.pos)}</small>` :''}
      <strong lang="ko">${escape(entry.glosses.join(' · '))}</strong>
      ${entry.examples.map(([en,ko])=>`<p class="dictionary-example"><span lang="en">${escape(en)}</span><br><span lang="ko">${escape(ko)}</span></p>`).join('')}</li>`).join('')}</ol>
    <p class="dictionary-source"><a href="https://ko.wiktionary.org/wiki/${encodeURIComponent(supplement.head.replace(/ /g,'_'))}#영어" target="_blank" rel="noopener noreferrer">한국어 위키낱말사전 원문</a> · <a href="https://kaikki.org/kowiktionary/rawdata.html" target="_blank" rel="noopener noreferrer">Kaikki/Wiktextract</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></p>
  </section>`:'';
  function renderOverlay(){
    if(!overlay)return '';
    const items=overlay.rows.map(([pos,kind,en,ko,tags])=>{
      const labels=tags.map(tag=>tagNames[String(tag).toLowerCase().replace(/ /g,'-')]).filter(Boolean);
      return `<li><small class="pill">${escape(posNames[pos]||pos)} · ${kind==='g'?'뜻':'예문'}</small>
        ${labels.map(t=>`<small class="pill dictionary-tag">${escape(t)}</small>`).join('')}
        <strong lang="ko">${escape(ko)}</strong><p lang="en">${escape(en)}</p></li>`;
    });
    return `<section class="dictionary-korean dictionary-overlay"><h3>한국어 해석 · AI 번역</h3>
      <ol>${items.slice(0,5).join('')}</ol>${items.length>5?`<details><summary>해석 더 보기 (${items.length-5}개)</summary><ol start="6">${items.slice(5).join('')}</ol></details>`:''}
      <p class="dictionary-source"><a href="https://en.wiktionary.org/wiki/${encodeURIComponent(overlay.head.replace(/ /g,'_'))}#English" target="_blank" rel="noopener noreferrer">영어 위키낱말사전 원문</a> · <a href="https://kaikki.org/dictionary/English/" target="_blank" rel="noopener noreferrer">Kaikki/Wiktextract</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></p>
      ${local?'<button type="button" class="secondary" data-dict-online>온라인 원문 더 보기</button>':''}
      ${dictionaryState.onlineFailed?'<p role="status">온라인 원문을 불러오지 못했어요. 저장된 해석을 표시해요.</p>':''}</section>`;
  }
  function part(entry){
    function manual(text,kind){
      if(data.lang!=='en')return '';
      const normalized=text.normalize('NFC').trim().replace(/\s+/g,' ');
      const covered=overlay?.head===data.word && text.length<(kind==='g'?1200:380) &&
        overlay.rows.some(([pos,k,en])=>kind===k&&en===normalized&&(posNames[pos]||pos)===(posNames[entry.pos]||entry.pos));
      return covered?'':translationButton(text,kind==='e'?'예문 해석':'뜻 해석');
    }
    const laid=entry.senses.map(sense=>{
      const labels=sense.tags.map(t=>tagNames[t.toLowerCase().replace(/ /g,'-')]).filter(Boolean);
      const col=[...new Set(labels)].map(t=>`<span class="pill dictionary-tag">${escape(t)}</span>`).join('');
      const nativeExamples=sense.examples.map(example=>`<p class="dictionary-example"><small>사전 예문</small> <span lang="${lang}">${escape(example)}</span></p>${manual(example,'e')}`).join('');
      return `<li>${col?`<div class="dictionary-tags">${col}</div>`:''}${sense.ko.length?`<p lang="ko"><strong>${escape(sense.ko.join(' · '))}</strong></p>`:''}
        <p lang="en">${escape(sense.definition)}</p>${!sense.ko.length?manual(sense.definition,'g'):''}${nativeExamples}</li>`;
    });
    return `<section class="dictionary-part"><h3>${escape(posNames[entry.pos]||entry.pos||'뜻')}</h3>
      ${entry.forms.length?`<p class="small"><small>복수형</small> <span lang="${lang}">${escape(entry.forms.join(' · '))}</span></p>`:''}
      <ol>${laid.slice(0,5).join('')}</ol>${laid.length>5?`<details><summary>뜻 더 보기 (${laid.length-5}개)</summary><ol start="6">${laid.slice(5).join('')}</ol></details>`:''}</section>`;
  }
  return deCards + `<article class="dictionary-card" aria-label="공개 사전 결과"><div class="dictionary-title"><h2 lang="${lang}">${word}</h2><span class="pill">${cached?'저장된 조회':local&&overlay?'앱 사전':local?(supplement&&!data.own?'한국어 사전':'앱 보충 자료'):'위키낱말사전'}</span></div>
    ${data.own?`<div class="dictionary-own"><p><strong lang="ko">${escape(data.own.ko)}</strong></p><p><small>앱 예문</small> <span lang="${lang}">${escape(data.own.example)}</span></p><p lang="ko">${escape(data.own.translation)}</p></div>`:''}
    ${localized}
    ${renderOverlay()}
    ${data.lang==='en'&&overlay?`<div id="authored-dictionary-examples" aria-live="polite">${renderAuthoredDictionary(dictionaryState.authored)}</div>`:''}
    ${koHint&&!data.own&&!supplement?`<p class="dictionary-gloss-hint"><small>위키낱말사전 번역 후보</small> · <strong lang="ko">${escape(koHint)}</strong></p>`:''}
    ${data.lang==='en'&&data.entries.length?'<p class="dictionary-translate-notice">출처에 한국어가 없으면 자동 해석을 요청할 수 있어요. 이 기기에서 번역할 수 없으면 선택한 공개 사전 문장만 MyMemory로 보내며, 제공자가 보관할 수 있어요.</p>':''}
    ${data.entries.map(part).join('')}
    ${data.entries.length||data.own?`<p class="dictionary-source">${local?'원문 참고':'출처'}: ${dictionarySourceLink(data.source)} · <a href="https://freedictionaryapi.com/" target="_blank" rel="noopener noreferrer">FreeDictionaryAPI.com</a> · <a href="${escape(data.license)}" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></p>`:''}</article>`;
}
function refreshDictionary(){
  const place=main.querySelector('#public-dictionary-result');
  if(place)place.innerHTML=renderDictionary();
  if(place && dictionaryState && searchCache?.results.length===0) updateSearchResults();
}
function clearDictionary(){dictionaryToken++;dictionaryState=null;refreshDictionary();}
async function submitDictionary(online=false){
  const lang=scopeForSearch();
  if(lang==='books'||!globalThis.PublicDictionary)return;
  const token=++dictionaryToken;
  const previous=online?dictionaryState:null;
  dictionaryState={status:'loading',german:previous?.german,local:!!previous?.german};refreshDictionary();
  const word=searchQuery;
  if(lang==='de'&&globalThis.GermanDictionary){
    const german=previous?.german||await GermanDictionary.lookup(word).catch(()=>null);
    if(token!==dictionaryToken||lang!==scopeForSearch())return;
    // Local lookups are entirely same-origin. An explicit online request keeps
    // the local senses and source credits separate from the English edition.
    const ready=german&&!online?null:await PublicDictionary.lookup(lang,german?.length===1?german[0].head:word);
    if(token!==dictionaryToken||lang!==scopeForSearch())return;
    dictionaryState=german&&ready?.status!=='ready'
      ? {status:ready?.status||'ready',german,local:true,data:{lang,word,entries:[]}}
      : {...ready,german};
    if(location.hash==='#/search')refreshDictionary();
    return;
  }
  const prefix=lang==='en'?globalThis.DictionaryPrefix:null;
  const [overlay,candidates,supplement]=await Promise.all([
    previous?.overlay??(lang==='en'&&globalThis.DictionaryOverlay?DictionaryOverlay.lookup(word).catch(()=>null):null),
    prefix?prefix.suggest(word).catch(()=>[]):[],
    previous?.supplement??(prefix?prefix.korean(word).catch(()=>null):null)]);
  if(token!==dictionaryToken||lang!==scopeForSearch())return;
  const exact=candidates.find(row=>row[0].toLowerCase()===prefix?.clean(word)?.toLowerCase());
  const ready=overlay&&!online?null:await PublicDictionary.lookup(lang,word);
  if(token!==dictionaryToken||lang!==scopeForSearch())return;
  if(ready?.status==='ready'&&!ready.local)dictionaryState={...ready,koHint:exact?.[2],supplement,overlay};
  else if(overlay){
    const data=PublicDictionary.localNote(lang,overlay.head)||{lang,word:overlay.head,entries:[]};
    dictionaryState={status:'ready',local:true,data,koHint:exact?.[2],supplement,overlay,onlineFailed:online};
  }
  else if(ready.status==='ready')dictionaryState={...ready,koHint:exact?.[2],supplement};
  else if(supplement)dictionaryState={status:'ready',local:true,supplement,data:{lang:'en',word:supplement.head,entries:[]}};
  else dictionaryState=ready;
  if(location.hash==='#/search')refreshDictionary();
  if(lang==='en')loadAuthoredDictionary(dictionaryState,token,word);
}

function rankedSearch(items, scope) {
  // The annotation callback is also Core's index cache key. Do not cache a
  // partially populated lexical index while the optional scripts are arriving.
  const decorate = globalThis.vocabularyFor?.('search',items.map(pkg => pkg.id)).length ? undefined : lexicalSearchDetails;
  if (searchCache && searchCache.query === searchQuery && searchCache.scope === scope &&
      searchCache.decorate === decorate && searchCache.items.length === items.length &&
      items.every((pkg,i) => pkg === searchCache.items[i] && pkg.words === searchCache.rows[i])) return searchCache;
  const results = Core.searchMatches(items,searchQuery,decorate);
  // Core can rank an example above a partial headword match for the same entry.
  const term = searchQuery.trim().toLowerCase();
  const words = [], examples = [];
  results.forEach((item, index) => {
    const example = item.match.kind === 'example';
    if (!example || item.word[0].toLowerCase().includes(term)) words.push(index);
    if (example) examples.push(index);
  });
  return searchCache = {query:searchQuery,scope,items,rows:items.map(pkg => pkg.words),decorate,results,words,examples};
}

function searchResultsHTML() {
  const scope=scopeForSearch();
  const items=packages().filter(pkg=>inScope(pkg,scope));
  const {results,words,examples} = rankedSearch(items,scope);
  const shown = results.slice(0, searchLimit);
  const notice = discoveryNotice('',items);
  const group = (label, indices, isExample) => {
    const rows = indices.filter(index => index < searchLimit);
    return `<section class="search-group">
      <h2>${label} <span>${indices.length}</span></h2>
      ${rows.length ? `<ul class="search-results">${rows.map(index => searchCardHTML(results[index],isExample,index)).join('')}</ul>`
        : `<p class="session-note">${indices.length ? '검색 결과 더 보기를 눌러 확인해 주세요.' : '일치하는 결과가 없어요.'}</p>`}
    </section>`;
  };
  const notices = `${notice ? `<p class="session-note">${escape(notice)}</p>` : ''}
    ${navigator.onLine && discoveryFinished && items.some(pkg => !packageReady(pkg)) ? '<button data-action="discover-retry">다시 불러오기</button>' : ''}`;
  const dictionaryHit = scope !== 'books' && (
    (dictionaryState?.status === 'ready' && dictionaryState.data?.lang === scope) ||
    (scope === 'de' && dictionaryState?.local && dictionaryState.german?.length));
  if (!shown.length && dictionaryHit) return notices;
  return `${notices}<p class="${shown.length ? 'pages-sr' : 'session-note'}" role="status">${searchQuery.trim()
      ? `검색 결과 ${results.length}개${results.length > shown.length ? ` · ${shown.length}개 표시` : ''}` : '단어, 뜻 또는 예문을 입력해 주세요.'}</p>
    ${shown.length ? `<div class="search-groups">${group('학습 단어장 · 단어',words,false)}${group('학습 단어장 · 예문',examples,true)}</div>
      ${shown.length < results.length ? '<button class="secondary full" data-action="search-more">검색 결과 더 보기</button>' : ''}`
      : searchQuery.trim() ? '<p class="session-note">단어장에서 일치하는 항목을 찾지 못했어요.</p>' : ''}`;
}

function updateSearchResults() {
  const region = main.querySelector('#search-results');
  if (!region) return;
  const key = focusedSearchKey();
  region.innerHTML = searchResultsHTML();
  focusSearchKey(key);
}

function renderSearch() {
  void discoverWordbooks();
  const languages = searchLanguages(), scope = scopeForSearch(languages);
  const prefix=scope==='en'?globalThis.DictionaryPrefix:scope==='de'?globalThis.GermanDictionary:null;
  if(prefix){void prefix.manifest().catch(()=>{}); Promise.resolve().then(refreshSuggestions);}
  return `<h1 class="pages-heading">전체 단어 검색</h1>
    <form id="public-dictionary-form" role="search">
      <label class="search-query"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <span class="pages-sr">단어 · 뜻 · 예문</span>
        <input id="word-search" type="search" value="${escape(searchQuery)}" placeholder="${searchPlaceholder(scope)}" autocomplete="off" autocapitalize="off" spellcheck="false">
      </label>
      <select id="search-scope" aria-label="검색 언어 및 범위" ${languages.length < 2 ? 'hidden' : ''}>${Object.entries(SEARCH_SCOPES).map(([code,name])=>
        `<option value="${code}" ${scope===code?'selected':''}>${name}</option>`).join('')}</select>
      <button type="submit" aria-describedby="dictionary-info" ${scope==='books'?'disabled':''}>사전 조회</button>
    </form>
    <div class="suggestion-anchor"><div id="dictionary-suggestions" aria-label="${suggestionLabel(scope)}" hidden></div></div>
    <div id="public-dictionary-result" aria-live="polite">${renderDictionary()}</div>
    <div id="search-results">${searchResultsHTML()}</div>
    <p id="dictionary-info" class="session-note">${scope==='books'?'사전 조회는 영어 또는 독일어를 선택하면 사용할 수 있어요.':'단어장과 앱 사전을 먼저 검색해요. 앱 사전에 없거나 온라인 조회를 선택하면 표제어만 공개 사전에 보내요.'}</p>`;
}

function changeSearchScope(scope) {
  if (!Object.hasOwn(SEARCH_SCOPES, scope)) return;
  searchScope = scope;
  searchLimit = 100;
  clearDictionary();
  render();
  main.querySelector('#search-scope')?.focus({preventScroll:true});
}
main.addEventListener('change', event => {
  if (event.target.id === 'search-scope') changeSearchScope(event.target.value);
});

// Keep the menu open when keyboard focus moves from the input to a suggestion.
main.addEventListener('focusin', event => {
  if (event.target.id === 'word-search') main.querySelector('#dictionary-suggestions').hidden = false;
});
main.addEventListener('focusout', event => {
  if (!event.target.closest('#word-search,#dictionary-suggestions')) return;
  if (!event.relatedTarget?.closest?.('#word-search,#dictionary-suggestions')) {
    const menu = main.querySelector('#dictionary-suggestions');
    if (menu) menu.hidden = true;
  }
});

function searchInput(event) {
  if (event.target.id !== 'word-search' || event.isComposing || event.target.value === searchQuery) return;
  searchQuery = event.target.value;
  searchLimit = 100;
  clearDictionary();
  refreshSuggestions();
  updateSearchResults();
}
main.addEventListener('input', searchInput);
main.addEventListener('compositionend', searchInput);
main.addEventListener('submit',event=>{
  if(event.target.id!=='public-dictionary-form')return;
  event.preventDefault();
  ++suggestionToken;
  main.querySelector('#dictionary-suggestions')?.replaceChildren();
  void submitDictionary();
});
main.addEventListener('keydown',event=>{
  const input=main.querySelector('#word-search');
  const current=event.target.closest?.('[data-dictionary-pick]');
  if(event.target!==input&&!current)return;
  if(event.key==='Escape'){
    ++suggestionToken;main.querySelector('#dictionary-suggestions')?.replaceChildren();
    input?.focus({preventScroll:true});return;
  }
  const choices=Array.from(main.querySelectorAll('[data-dictionary-pick]'));
  if(!choices.length||!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();
  const index=current?choices.indexOf(current):-1;
  if(event.key==='ArrowUp'&&index<=0)input?.focus({preventScroll:true});
  else choices[Math.max(0,Math.min(choices.length-1,index+(event.key==='ArrowDown'?1:-1)))]?.focus();
});
main.addEventListener('click', event => {
  if(event.target.closest('[data-dict-online]')?.dataset.dictOnline!==undefined){void submitDictionary(true);return;}
  const translate=event.target.closest('[data-dict-translate]');
  if(translate?.dataset.dictTranslate!==undefined){void translateDictionaryText(translate);return;}
  const selection=event.target.closest('[data-dictionary-pick]');
  if(selection?.dataset.dictionaryPick){
    searchQuery=selection.dataset.dictionaryPick;
    const input=main.querySelector('#word-search');
    input.value=searchQuery;input.focus({preventScroll:true});
    ++suggestionToken;main.querySelector('#dictionary-suggestions')?.replaceChildren();
    updateSearchResults();void submitDictionary();return;
  }
  if (event.target.closest('[data-action="search-more"]')) {
    const firstNew = searchLimit;
    searchLimit += 100;
    updateSearchResults();
    const links = main.querySelectorAll('.search-result');
    (Array.from(links).find(link => Number(link.dataset?.hit) === firstNew) || links[firstNew])?.focus();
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
