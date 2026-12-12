/* Palette only; share the previous problem-theme key to migrate preferences without touching learning data. */
(() => {
  'use strict';
  const KEY='vocab-master-learning-theme', DEFAULT='indigo';
  const THEMES=Object.freeze({indigo:'인디고 (기본)',stone:'스톤 (인디고 포인트)',sage:'세이지',amber:'앰버 (어두운 화면)',classic:'기존 테마 (아이보리·그린)'});
  const root=document.documentElement;
  const names=Object.keys(THEMES);
  const read=()=>{
    try { return window.localStorage.getItem(KEY); } catch (_) { return null; }
  };
  const resolve=value=>names.includes(value)?value:DEFAULT;
  const current=()=>resolve(root.dataset.appTheme);
  const setFrameColor=()=>{
    const meta=document.getElementById?.('app-theme-color');
    if(!meta)return;
    const bg=getComputedStyle(root).getPropertyValue('--bg').trim();
    if(bg) meta.content=bg;
  };
  function apply(theme) {
    root.dataset.appTheme=resolve(theme);
    if (document.readyState==='interactive'||document.readyState==='complete') setFrameColor();
    const picker=document.getElementById?.('app-theme-select');
    if(picker) picker.value=current();
  }
  function renderSettings(){
    return '<section class="settings-section"><h2>앱 화면 테마</h2>'
      + '<p id="app-theme-help">단어장, 오답노트, 토익, 문법·회화와 설정 등 앱 전체에 적용돼요. 선택은 이 브라우저에 저장돼요.</p>'
      + '<div class="field app-theme-control"><label class="field-label" for="app-theme-select">화면 테마</label>'
      + '<select id="app-theme-select" aria-describedby="app-theme-help">'
      + names.map(id=>'<option value="'+id+'"'+(id===current()?' selected':'')+'>'+THEMES[id]+'</option>').join('')
      + '</select></div><div class="app-theme-preview" aria-hidden="true"><span></span><b>Aa</b><i></i></div>'
      + '<p class="app-theme-status" role="status" id="app-theme-status"></p></section>';
  }
  apply(read());
  document.addEventListener('DOMContentLoaded',setFrameColor,{once:true});
  window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change',setFrameColor);
  document.addEventListener('change',event=>{
    if (event.target.id!=='app-theme-select'||!names.includes(event.target.value)) return;
    const next=event.target.value;
    let saved=true;
    try { window.localStorage.setItem(KEY,next); } catch (_) { saved=false; }
    apply(next);
    const status=document.getElementById?.('app-theme-status');
    if(status) status.textContent=saved?'테마를 저장했어요.':'이 탭에는 적용했지만 브라우저에 저장하지 못했어요.';
  });
  window.addEventListener('storage',event=>{
    try { if(event.storageArea!==window.localStorage)return; } catch (_) { return; }
    if(event.key===KEY||event.key===null)apply(read());
  });
  window.AppTheme=Object.freeze({renderSettings});
})();
