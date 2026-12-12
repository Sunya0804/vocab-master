'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Core=require('../core.js'),src=fs.readFileSync(path.join(__dirname,'../js/mock.js'),'utf8');
const mk=()=>{const v=new Map();return {getItem:k=>v.get(k)??null,setItem:(k,s)=>v.set(k,s),removeItem:k=>v.delete(k)}};
const old='vocab-master-mock',fresh='vocab-master-mock-wave2';
const legacy1={test:142,at:1,answers:{'1':0},lc:1,rc:0};
const legacy2={test:145,at:3,answers:{'2':1},lc:1,rc:0};
const draft={answers:{'12':2},section:'lc',unit:0,rcEndsAt:null,revision:1};
const coreContext=storage=>vm.createContext({Core,storage,toast:e=>{throw Error(e)},normal:JSON.stringify});
test('legacy tab can overwrite its own snapshot without losing v67 attempt or draft',()=>{
 const storage=mk(),ctx=coreContext(storage);
 storage.setItem(old,JSON.stringify({attempts:[legacy1],progress:{}}));
 vm.runInContext(src+';mockState=loadMockState()',ctx);
 ctx.draft=draft;
 vm.runInContext("mockState.progress[146]=draft;saveMockState(146);",ctx);
 assert.deepEqual(JSON.parse(storage.getItem(old)),{attempts:[legacy1],progress:{}});
 // An already-open v66 tab writes the whole legacy key from an earlier snapshot.
 storage.setItem(old,JSON.stringify({attempts:[legacy1,legacy2],progress:{}}));
 assert.deepEqual(JSON.parse(vm.runInContext('normal(loadMockState())',ctx)),{attempts:[legacy1,legacy2],progress:{146:draft}});
 assert.deepEqual(JSON.parse(storage.getItem(fresh)),{attempts:[],progress:{146:draft}});
});
test('mixed mock backup restores each range separately and existing order and answers round trip',()=>{
 const storage=mk(),ctx=coreContext(storage), value={attempts:[legacy1,{...legacy2,test:Core.mockTestCount}],progress:{145:draft,146:draft}};
 ctx.value=value;
 vm.runInContext(src+';replaceMockState(value)',ctx);
 assert.deepEqual(JSON.parse(storage.getItem(old)),{attempts:[legacy1],progress:{145:draft}});
 assert.deepEqual(JSON.parse(vm.runInContext('normal(loadMockState())',ctx)),value);
});
test('legacy backup cannot erase new mocks, and a current explicit replacement still can',()=>{
 const storage=mk(),ctx=coreContext(storage), current={attempts:[legacy1,{...legacy2,test:Core.mockTestCount}],progress:{146:draft}};
 const oldBackup={attempts:[legacy2],progress:{145:draft}};
 Object.assign(ctx,{current,oldBackup});
 vm.runInContext(src,ctx);
 const merged=JSON.parse(vm.runInContext('normal(mergeMockBackup(oldBackup,undefined,current))',ctx));
 assert.equal(merged.attempts[0].test,145);
 assert.equal(merged.attempts[1].test,Core.mockTestCount);
 assert.deepEqual(merged.progress,{145:draft,146:draft});
 assert.deepEqual(JSON.parse(vm.runInContext('normal(mergeMockBackup(oldBackup,3,current))',ctx)),oldBackup);
});
test('round 201+ saves are invisible to the round-200 partition and survive an older backup',()=>{
 const storage=mk(),ctx=coreContext(storage),latest='vocab-master-mock-wave3';
 const earlier={...legacy1,test:146}, later={...legacy2,test:201};
 const value={attempts:[earlier,later],progress:{200:draft,300:draft}};
 const backup={attempts:[{...earlier,test:147}],progress:{200:draft}};
 Object.assign(ctx,{value,backup});
 vm.runInContext(src+';replaceMockState(value);mockState=loadMockState();saveMockState(201)',ctx);
 assert.deepEqual(JSON.parse(storage.getItem(fresh)),{attempts:[earlier],progress:{200:draft}});
 assert.deepEqual(JSON.parse(storage.getItem(latest)),{attempts:[later],progress:{300:draft}});
 const merged=JSON.parse(vm.runInContext('normal(mergeMockBackup(backup,2,loadMockState()))',ctx));
 assert.deepEqual(merged,{attempts:[...backup.attempts,later],progress:{200:draft,300:draft}});
 assert.deepEqual(JSON.parse(vm.runInContext('normal(mergeMockBackup(backup,3,loadMockState()))',ctx)),backup);
});
