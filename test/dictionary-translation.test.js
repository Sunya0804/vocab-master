'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const create=require('../js/dictionary-translation');
test('device translation takes priority and sends nothing to the network',async()=>{
 const trans=create({native:()=>({availability:async()=> 'available',create:async()=>({translate:async()=> '박물관에는 편지가 전시되었다.'})}),fetch:async()=>assert.fail('network call')});
 const r=await trans.translate('The letter was exhibited in the museum.');assert.equal(r.status,'ready');assert.equal(r.kind,'device');
});
test('mobile fallback uses the public text only, has no referrer and does not persist network translations',async()=>{
 const fetchCalls=[];
 const trans=create({native:()=>undefined,fetch:async(url,opts)=>{fetchCalls.push([new URL(url),opts]);return Response.json({responseStatus:200,responseData:{translatedText:'강한 제국의 영향력.'}});}});
 const r=await trans.translate('The influence of a powerful empire.');
 assert.equal(r.kind,'network');assert.match(r.text,/영향력/);assert.equal(fetchCalls.length,1);
 assert.equal(fetchCalls[0][0].searchParams.get('langpair'),'en|ko');
 assert.equal(fetchCalls[0][0].searchParams.get('q'),'The influence of a powerful empire.');
 assert.equal(fetchCalls[0][1].referrerPolicy,'no-referrer');assert.equal(fetchCalls[0][1].credentials,'omit');
 assert.equal(fetchCalls[0][1].cache,'no-store');
});
test('byte cap, rate cap and unusable replies are handled without fabricating a translation',async()=>{
 const fetch=async()=>Response.json({responseStatus:429,quotaFinished:true,responseData:{translatedText:'LIMIT'}});
 const trans=create({native:()=>undefined,fetch});
 assert.ok(trans.groups('é '.repeat(220)).every(x=>Buffer.byteLength(x)<=480));
 assert.equal((await trans.translate('archive')).status,'rate');
 assert.equal((await trans.translate('x'.repeat(1000))).status,'long');
});
