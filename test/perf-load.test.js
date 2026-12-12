'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core');
const read = file => fs.readFileSync(require.resolve('../'+file),'utf8');
const files = read('index.html').match(/id="vocabulary-files">([^<]+)</)[1];
const tick = () => new Promise(resolve => setImmediate(resolve));

// Keep the package index unresolved so the very first render is observable.
async function open(hash, initial) {
  const io = new Map(), requests = [], scripts = [], listeners = {};
  if (initial) io.set('vocab-master-v1',JSON.stringify(initial));
  let release;
  const index = new Promise(resolve => {release = rows => resolve({ok:true,json:async()=>rows});});
  const element = {
    innerHTML:'', setAttribute(){}, querySelector(){return null;}, querySelectorAll(){return [];},
    addEventListener(name,fn){(listeners[name] ||= []).push(fn);}
  };
  const context = vm.createContext({
    document:{querySelector:()=>element,querySelectorAll:()=>[],addEventListener(){},documentElement:{dataset:{}},
      getElementById:id=>id==='vocabulary-files'?{textContent:files}:null,
      createElement:()=>({remove(){}}),head:{append(script){
        scripts.push(script.src);
        queueMicrotask(()=>{run(read(script.src));script.onload();});
      }}},
    localStorage:{getItem:key=>io.get(key)??null,setItem:(k,v)=>io.set(k,v),removeItem:k=>io.delete(k)},
    history:{},navigator:{onLine:true},location:{hash},addEventListener(){},setTimeout(){},clearTimeout(){},
    fetch(url){
      requests.push(url);
      if(url==='./packages/index.json')return index;
      return new Promise(()=>{});
    }
  });
  context.window=context;
  const run = code=>vm.runInContext(code,context);
  for(const file of ['core.js','js/shared.js','js/study.js','js/listen.js','js/exam.js','js/mock.js',
    'js/settings.js','js/search.js','js/stats.js','app.js']) run(read(file));
  await tick();
  return {requests,scripts,run,element,io,listeners,async finish(rows=[]){release(rows);await tick();}};
}

test('settings, search and mock render before index; late index does not replace active views',async()=>{
  for(const [route,expected] of [['settings',/backup-settings/],['search',/word-search/],['exam/mock/1',/모의고사|불러오/]]){
    const h=await open('#/'+route);
    assert.match(h.element.innerHTML,expected);
    assert.ok(!h.requests.some(url=>url.includes('toeic-part')));
    h.element.innerHTML='in progress';
    await h.finish();
    assert.equal(h.element.innerHTML,'in progress');
  }
});

test('the late package index reveals the language selector without replacing a live search', async()=>{
  const h=await open('#/search');
  assert.match(h.element.innerHTML,/id="search-scope"[^>]*hidden/);
  const input={value:'in progress'}, select={hidden:true};
  h.element.querySelector=selector=>({'#word-search':input,'#search-scope':select})[selector] || null;
  const before=h.element.innerHTML;
  await h.finish(require('../packages/index.json'));
  assert.equal(select.hidden,false);
  assert.equal(input.value,'in progress');
  assert.equal(h.element.innerHTML,before);
});

test('only the requested TOEIC bank loads, and late completion does not redraw a mock',async()=>{
  const h=await open('#/exam/5/set');
  assert.deepEqual(h.requests.filter(url=>url.includes('toeic-part')),['./questions/toeic-part5.json']);
  assert.deepEqual(h.scripts,[]);
  h.run("location.hash='#/exam/mock/1'; fetch=async()=>({status:404});");
  h.element.innerHTML='mock';
  await h.run('fetchExamBank(3)');
  assert.equal(h.element.innerHTML,'mock');
  const home=await open('#/exam');
  assert.equal(home.requests.filter(url=>url.includes('toeic-part')).length,7);
});

test('legacy German state migrates before validation; unrelated starts skip vocabulary scripts',async()=>{
  const old=Core.defaultState(), legacy='german-a1:die Bank';
  old.known[legacy]=true;
  const h=await open('#/exam/5/set',old);
  assert.deepEqual(h.scripts,['./js/german-progress-data.js']);
  assert.ok(h.run("state.germanLegacy.known['german-a1:die Bank']"));
  assert.match(h.run('Object.keys(state.known)[0]'),/^de-card:/);
  const home=await open('#/home');
  await home.finish(require('../packages/index.json'));
  assert.deepEqual(home.scripts,[]);
  home.run("location.hash='#/day/toeic/0';render();render()");
  await tick();
  assert.deepEqual(home.scripts.sort(),['./js/english-details-data.js','./js/word-relations.js']);
});

test('new German records from another tab survive a concurrent vocabulary request',async()=>{
  const h=await open('#/exam/5/set');
  const next=Core.defaultState();
  Core.markKnown(next,'german-a1',require('../packages/german-a1.json').words.find(w=>w[0]==='die Bank'),true,Core.localDay());
  const id=Object.keys(next.review)[0];
  assert.match(id,/^de-card:/);
  h.io.set('vocab-master-learning-v2',JSON.stringify(next));
  h.run("loadVocabulary('VocabGermanProgress');loadSavedState();loadSavedState()");
  await tick();
  assert.equal(h.run('Object.keys(state.review)[0]'),id);
  assert.equal(h.scripts.length,1);
  assert.equal(h.io.has('vocab-master-learning-v2-corrupt'),false);
});

test('search requests one language, skips IME composition and reuses ranking until the book changes',async()=>{
  const h=await open('#/search');
  await h.finish(require('../packages/index.json'));
  assert.equal(h.requests.filter(url=>url.startsWith('./packages/')&&!url.endsWith('index.json')).length,3);
  assert.ok(!h.requests.some(url=>url.includes('german')));
  h.run("searchInput({target:{id:'word-search',value:'가'},isComposing:true})");
  assert.equal(h.run('searchQuery'),'');
  h.run("builtins=[{id:'demo',words:[['able','가능']]}];searchQuery='a';searchResultsHTML();globalThis.first=searchCache;");
  assert.ok(h.run('searchLimit+=100;searchResultsHTML();first===searchCache'));
  assert.ok(h.run("builtins[0].words=[['bat','방망이']];searchResultsHTML();first!==searchCache"));
});

test('quiz sampling excludes all answers for the prompt even when another row shares a gloss',()=>{
  const words=[['run','달리다'],['run','운영하다'],['manage','운영하다'],['eat','먹다'],['see','보다'],['go','가다']];
  let calls=0;
  const choices=Core.buildQuiz([words[0]],'en2ko',words,()=>{calls++;return 0;})[0].choices;
  assert.equal(new Set(choices).size,4);
  assert.ok(!choices.includes('운영하다'));
  calls=0;
  const all=require('../packages/toeic.json').words;
  for (const word of all.slice(0,200)) Core.buildQuiz([word],'en2ko',all,()=>{calls++;return .4;});
  assert.ok(calls<2000);
});

test('review reuses the original row, home includes the active Day and can expand all Days',async()=>{
  const h=await open('#/home');
  await h.finish();
  h.run(`builtins=[{id:'demo',name:'test',words:Array.from({length:2000},(_,i)=>['w'+i,'뜻'])}];
    state.review['demo:w1999']={pkg:'demo',en:'w1999',step:0,due:'2020-01-01'};
    for(let i=0;i<70;i++)state.progress['demo:'+i]={studied:true};render();`);
  assert.ok(h.run('dueEntries()[0].word===builtins[0].words[1999]'));
  assert.match(h.element.innerHTML,/#\/day\/demo\/70"[^>]*aria-current="step"/);
  assert.equal(h.element.innerHTML.match(/class="day-card" href="#\/day/g).length,36);
  h.listeners.click.at(-1)({target:{closest:()=>({dataset:{expandDays:'63'}})}});
  assert.equal(h.element.innerHTML.match(/class="day-card" href="#\/day/g).length,100);
});

test('each grammar or conversation list reads once and filters just the expanded topic',()=>{
  const catalog=require('../questions/learning/index.json');
  for(const bank of ['grammar','conversation']){
    const topic=catalog.banks[bank][0].id, prefix=bank==='grammar'?'gr':'cv';
    const first=prefix+'-'+topic+'-001',second=prefix+'-'+topic+'-002';
    let reads=0;
    const context=vm.createContext({catalogData:catalog,bank,first,topic,window:{LearningBank:{exportBackup(){
      reads++;
      return {banks:{[bank]:{answers:{[first]:{lastCorrect:false},[second]:{lastCorrect:true}}}}};
    }}}});
    vm.runInContext(read('js/learning-ui.js').replace('  window.LearningUI =',`
      manifest.status='ready';manifest.data=catalogData;
      views[bank].expanded=topic;views[bank].level='basic';
      views[bank].topicInfo.set(topic,{status:'ready',ids:{basic:new Set([first])}});
      window.LearningUI =`),context);
    const html=context.window.LearningUI.render(bank);
    assert.match(html,/푼 문제 1 · 오답 1/);
    assert.equal(reads,1);
  }
});

test('cumulative German books assign each Day by its first headword, including partial final Days',()=>{
  const levels=['A1','A2','B1','B2','C1','C2'];
  for(const [i,level] of levels.entries()){
    const book=require('../packages/german-'+level.toLowerCase()+'.json');
    const actual=Core.dayLevels(book);
    assert.deepEqual([...new Set(actual)],levels.slice(0,i+1));
    assert.equal(actual.length,Math.ceil(book.words.length/20));
    actual.forEach((name,day)=>assert.equal(name,book.wordInfo[book.words[day*20][0]].cefr));
  }
});

test('CEFR fallback ignores missing or invalid labels and preserves explicit level definitions',()=>{
  const words=Array.from({length:41},(_,i)=>['w'+i,'뜻']);
  const book={words,wordInfo:{w0:{cefr:'A1'},w1:{cefr:'A2'},w40:{cefr:'C3'}}};
  assert.deepEqual(Core.dayLevels(book),['A1',null,null]);
  assert.deepEqual(Core.dayLevels({...book,levels:[{name:'Lv1',days:1},{name:'Lv2',days:1}]}),['Lv1','Lv2','Lv2']);
  assert.deepEqual(Core.dayLevels({...book,levels:[]}),[null,null,null]);
});

test('German home hides single-level chips and filters before choosing the first 36 Days',async()=>{
  const h=await open('#/home');
  await h.finish();
  const show=h.run('book=>{builtins=[book];selectedPackage=book.id;render();}');
  show(require('../packages/german-a1.json'));
  await tick();
  assert.match(h.element.innerHTML,/german-a1\/0"/);
  assert.doesNotMatch(h.element.innerHTML,/class="level-chip"/);
  show(require('../packages/german-c2.json'));
  const days=()=>Array.from(h.element.innerHTML.matchAll(/class="day-card" href="#\/day\/german-c2\/(\d+)"/g),m=>Number(m[1])+1);
  assert.equal(days().length,36);
  const click=level=>{
    const button={dataset:{action:'filter-level',level}};
    const target={closest:selector=>selector==='button[data-action]'?button:null};
    for(const handler of h.listeners.click)handler({target});
  };
  click('3');
  assert.match(h.element.innerHTML,/aria-pressed="true">B2<\/button>/);
  assert.deepEqual(days(),Array.from({length:13},(_,i)=>182+i));
  assert.doesNotMatch(h.element.innerHTML,/data-expand-days=/);
  click('-1');
  assert.equal(days().length,36);
  assert.equal(days()[0],1);
});
