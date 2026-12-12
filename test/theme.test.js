'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const js=fs.readFileSync(require.resolve('../js/theme.js'),'utf8');
const key='vocab-master-learning-theme';
function app(initial, deny=false){
  const dataset={}, picker={}, meta={}, status={}, events={}, records=new Map(Object.entries(initial));
  const localStorage={getItem:k=>records.get(k)??null,setItem:(k,v)=>{if(deny)throw Error('no storage');records.set(k,v);}};
  const elements={'app-theme-select':picker,'app-theme-color':meta,'app-theme-status':status};
  const document={documentElement:{dataset},readyState:'complete',getElementById:id=>elements[id],addEventListener:(k,f)=>{events[k]=f;}};
  const window={localStorage,addEventListener:(k,f)=>{events[k]=f;}};
  vm.runInNewContext(js,{document,window,getComputedStyle:()=>({getPropertyValue:()=>dataset.appTheme==='classic'?'#f7f4ee':'#edf1fd'})});
  return {dataset,picker,meta,status,records,html:()=>window.AppTheme.renderSettings(),
    select:value=>events.change({target:{id:'app-theme-select',value}}),
    external:value=>{records.set(key,value);events.storage({key,storageArea:localStorage});}};
}
test('app-wide theme inherits previous selections and defaults invalid values to indigo',()=>{
  assert.equal(app({}).dataset.appTheme,'indigo');
  assert.equal(app({[key]:'unknown'}).dataset.appTheme,'indigo');
  const state=app({[key]:'sage'});
  assert.equal(state.dataset.appTheme,'sage');
  assert.match(state.html(),/<option value="sage" selected>/);
});
test('classic and cross-tab changes update the app and only write the appearance key',()=>{
  const state=app({'vocab-master-extra-practice-v1':'kept'});
  state.select('classic');
  assert.equal(state.dataset.appTheme,'classic');
  assert.equal(state.meta.content,'#f7f4ee');
  assert.equal(state.records.get(key),'classic');
  assert.equal(state.records.get('vocab-master-extra-practice-v1'),'kept');
  state.external('amber');
  assert.equal(state.dataset.appTheme,'amber');
  assert.equal(state.picker.value,'amber');
});
test('a blocked theme write still changes the current window and displays a save warning',()=>{
  const state=app({},true);
  state.select('amber');
  assert.equal(state.dataset.appTheme,'amber');
  assert.equal(state.records.get(key),undefined);
  assert.match(state.status.textContent,/저장하지 못했어요/);
});
