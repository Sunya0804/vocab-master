'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const repo=path.join(__dirname,'..');
const read=file=>JSON.parse(fs.readFileSync(path.join(repo,file),'utf8'));
const digest=b=>createHash('sha256').update(b).digest('hex');
test('all 756 expansion illustrations are unique project assets, never mock photographs',()=>{
  const {questions}=read('questions/toeic-part1.json');
  assert.equal(questions.length,864);
  const old=questions.slice(0,108),newer=questions.slice(108);
  assert.equal(digest(JSON.stringify(old)),'ca97f89f868b98715e52cae1ef959d4a20ce7c6286c71f012f9b72c45728bbe1');
  const compare=['images/part1','images/mock'].flatMap(dir=>fs.readdirSync(path.join(repo,dir)).filter(f=>f.endsWith('.webp')).map(file=>digest(fs.readFileSync(path.join(repo,dir,file)))));
  const photoHashes=new Set(compare),drawings=new Set();
  for(const [i,q] of newer.entries()) {
    assert.equal(q.id,`p1-${i+109}`);
    assert.equal(q.image,`images/part1-drawn/${q.id}.webp`);
    const data=fs.readFileSync(path.join(repo,q.image));
    assert.equal(data.toString('ascii',0,4),'RIFF');
    assert.equal(data.toString('ascii',8,12),'WEBP');
    const sha=digest(data);assert.ok(!photoHashes.has(sha),q.id);assert.ok(!drawings.has(sha),q.id);drawings.add(sha);
  }
  assert.equal(drawings.size,756);
});
test('expanded-bank reassessment keeps all 3,990 answer positions and IDs',()=>{
  const stable=[
    'bc3f9830c5f8c4edccec1385906ccdf5dbb6fbc5bd844eb0bd8cd16a09bae5c8',
    'b5755ba7e2efe19d43228cc293424d0e4c9ca6f54db58034039de794891f938f',
    'f64ff5a3496455117798f595970db2321368f16227801a8683a606ab50d382de',
    '8e7015761ba4de6fa2e359e7b7e82e2f95104656e83aa75f57a142dfacbf522f',
    '7bd6e7e24cfd04aad2604e53c94ed00a1aedc5d619a566e709062aab5690c7c0',
    'd7ccac57593240653a4776f637346724410fe39eb83eb4d6fbb37e2ce6b8587b',
    'a6d77c71e19e1fb3a2f880f69952f6b89b97d806f619415935a4b47e04caa166',
  ];
  for (let p=1;p<=7;p++){
    const d=read(`questions/toeic-part${p}.json`);
    const n=[216,600,164,124,1008,136,210][p-1];
    const seq=(d.questions??d.sets).slice(0,n).flatMap(it=>it.questions?it.questions.map((q,j)=>[it.id+'-'+(j+1),q.answer]):[[it.id,it.answer]]);
    assert.equal(digest(JSON.stringify(seq)),stable[p-1],`Part ${p}`);
  }
});
