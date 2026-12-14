'use strict';
// With firebase@10.14.1 on NODE_PATH (outside this repo), run from the repo root:
// firebase emulators:exec --only firestore --project demo-vocab "node --test test/firestore-rules.test.js"
const {test, describe, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {webcrypto, randomUUID} = require('node:crypto');
const vm = require('node:vm');
const records = require('../js/cloud-merge.js');
const config = require('../firebase.json');
const host = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = 'demo-vocab';

test('local Firestore config points at the root rules and binds only to loopback', () => {
  assert.equal(config.firestore.rules, 'firestore.rules');
  assert.equal(config.emulators.firestore.host, '127.0.0.1');
  assert.ok(readFileSync(require.resolve('../firestore.rules'), 'utf8').startsWith("rules_version = '2'"));
});

describe('Firestore sync rules', {skip: !host && 'Run under the demo-vocab Firestore emulator'}, () => {
  let sdk, firebase, owner, other, guest;
  const uid = randomUUID();
  const root = 'vocabMaster/' + uid;
  const part = root + '/parts/state-0';
  const manifest = {version:1, counts:records.split(records.emptyRecords()).counts,
    hash:'f'.repeat(64), epoch:randomUUID()};
  const apps = [];
  const denied = request => assert.rejects(request, {code:'permission-denied'});

  function client(id) {
    const app = firebase.initializeApp({projectId}, id || 'guest');
    apps.push(app);
    const db = sdk.getFirestore(app);
    sdk.connectFirestoreEmulator(db, '127.0.0.1', config.emulators.firestore.port,
      id ? {mockUserToken:{sub:id}} : {});
    return db;
  }
  before(() => {
    assert.equal(host, '127.0.0.1:' + config.emulators.firestore.port);
    assert.equal(process.env.GCLOUD_PROJECT, projectId);
    firebase = require('firebase/app');
    sdk = require('firebase/firestore/lite');
    sdk.setLogLevel('silent');
    owner = client(uid);
    other = client(randomUUID());
    guest = client();
  });
  after(async () => {
    await Promise.all(apps.map(app => firebase.deleteApp(app)));
  });

  test('owner can create, read, update, enumerate parts and delete without listing users', async () => {
    const head = sdk.doc(owner, root), piece = sdk.doc(owner, part);
    await sdk.setDoc(head, manifest);
    await sdk.setDoc(piece, {text:'{}'});
    assert.deepEqual((await sdk.getDoc(head)).data(), manifest);
    await sdk.updateDoc(head, {hash:'0'.repeat(64)});
    await sdk.updateDoc(piece, {text:'changed'});
    assert.equal((await sdk.getDoc(piece)).data().text, 'changed');
    assert.equal((await sdk.getDocs(sdk.collection(head, 'parts'))).size, 1);
    await denied(sdk.getDocs(sdk.collection(owner, 'vocabMaster')));
    await sdk.deleteDoc(piece);
    await sdk.deleteDoc(head);
    assert.equal((await sdk.getDoc(head)).exists(), false);
  });

  for (const role of ['other user', 'signed out']) {
    test(role + ' cannot create, read, list, overwrite or delete owner data', async () => {
      const db = role === 'other user' ? other : guest;
      const path = 'vocabMaster/' + randomUUID();
      const own = sdk.doc(owner, root), ownPart = sdk.doc(owner, part);
      await denied(sdk.setDoc(sdk.doc(db, path), manifest));
      await denied(sdk.setDoc(sdk.doc(db, path + '/parts/state-0'), {text:'{}'}));
      await sdk.setDoc(own, manifest);
      await sdk.setDoc(ownPart, {text:'{}'});
      for (const [ref, value] of [[sdk.doc(db, root), manifest], [sdk.doc(db, part), {text:'new'}]]) {
        await denied(sdk.getDoc(ref));
        await denied(sdk.setDoc(ref, value));
        await denied(sdk.deleteDoc(ref));
      }
      await denied(sdk.getDocs(sdk.collection(db, root + '/parts')));
      assert.equal((await sdk.getDoc(ownPart)).data().text, '{}');
      await sdk.deleteDoc(ownPart);
      await sdk.deleteDoc(own);
    });
  }

  test('even authenticated users have no access outside the two document paths', async () => {
    for (const path of ['elsewhere/' + uid, root + '/private/data', part + '/nested/child']) {
      const ref = sdk.doc(owner, path);
      await denied(sdk.getDoc(ref));
      await denied(sdk.setDoc(ref, {text:'{}'}));
      await denied(sdk.deleteDoc(ref));
    }
  });

  test('manifest rejects unexpected keys, invalid digests, epochs, versions and counts on writes', async () => {
    const ref = sdk.doc(owner, root);
    const {mock, ...missing} = manifest.counts;
    for (const patch of [
      {version:2}, {version:'1'}, {extra:true}, {hash:'x'.repeat(64)}, {hash:'a'.repeat(63)},
      {epoch:'wrong'}, {epoch:45}, {counts:missing}, {counts:null}, {counts:{...manifest.counts,other:1}},
      ...[0,65,1.5,'1',true].map(n=>({counts:{...manifest.counts,custom:n}}))
    ]) await denied(sdk.setDoc(ref, {...manifest,...patch}));
    await sdk.setDoc(ref, {...manifest,counts:{...manifest.counts,mock:64}});
    await denied(sdk.updateDoc(ref, {hash:sdk.deleteField()}));
    await denied(sdk.updateDoc(ref, {'counts.exam':-1}));
    await sdk.deleteDoc(ref);
  });

  test('only supported part names and nonempty UTF-8 text up to 640 KiB are accepted', async () => {
    for (const id of ['other-0','state-00','exam-64','custom--1','mock-1a','extraPractice-100']) {
      await denied(sdk.setDoc(sdk.doc(owner, root + '/parts/' + id), {text:'{}'}));
    }
    const ref = sdk.doc(owner, root + '/parts/extraPractice-63');
    for (const value of [{},{text:null},{text:7},{text:''},{text:'{}',extra:1}]) {
      await denied(sdk.setDoc(ref, value));
    }
    const text = '𐐀'.repeat(640 * 1024 / 4);
    await sdk.setDoc(ref, {text});
    await denied(sdk.updateDoc(ref, {text:text+'a'}));
    await denied(sdk.updateDoc(ref, {extra:'surprise'}));
    await sdk.deleteDoc(ref);
  });

  test('actual exchange transactions upload, read, shrink and delete a multilingual profile', async t => {
    const local = records.emptyRecords();
    local.state.custom.push({id:'custom-1',name:'문자 테스트',
      words:Array.from({length:18000}, (_,i)=>['word'+i,'한글 단어 𐐀 예문'])});
    assert.ok(records.valid(local));
    // Replace browser storage and the CDN import only. Use actual Firestore Lite transactions.
    const source = readFileSync(require.resolve('../js/cloud-sync.js'),'utf8')
      .replace("import './cloud-merge.js';",'')
      .replace('export async function gradingAccess','async function gradingAccess')
      .replaceAll("await import(sdk+'firebase-firestore-lite.js')",'firestore');
    const env = {globalThis:{CloudMerge:records},firestore:sdk,demoApp:owner.app,uid,local,
      TextEncoder,crypto:webcrypto,clearTimeout,cloudMarker:'signed',cloudOwnerKey:'owner',
      storage:{getItem:key=>key==='signed'?'1':uid,setItem(){},removeItem(){}},
      window:{addEventListener(){}},document:{addEventListener(){}}};
    // Firestore checks plain-object prototypes, so compile in the SDK's realm.
    const exchange = vm.compileFunction(source + [
      'app=demoApp; user={uid}; auth={currentUser:user}; authApi={signOut:async()=>{}};',
      'let saved; baseline=async (id,data)=>data===undefined?saved:(saved=structuredClone(data));',
      'readLocal=()=>structuredClone(local); applyLocal=()=>{}; return exchange;'
    ].join('\n'), Object.keys(env))(...Object.values(env));
    await exchange(uid, 'login');
    const head = sdk.doc(owner, root), pieces = sdk.collection(head, 'parts');
    const info = (await sdk.getDoc(head)).data();
    const parts = Object.fromEntries((await sdk.getDocs(pieces)).docs.map(doc=>[doc.id,doc.data().text]));
    const max = Math.max(...Object.values(parts).map(s=>Buffer.byteLength(s)));
    t.diagnostic('Largest uploaded part in UTF-8 bytes: '+max);
    assert.ok(max >= records.limit-3 && max <= records.limit);
    assert.ok(info.counts.custom > 1);
    assert.deepEqual(records.join(info.counts, parts), local);
    local.state.custom = [];
    await exchange(uid, 'sync');
    assert.equal((await sdk.getDoc(head)).data().counts.custom,1);
    assert.equal((await sdk.getDoc(sdk.doc(pieces,'custom-1'))).exists(),false);
    await exchange(uid, 'delete');
    assert.equal((await sdk.getDoc(head)).exists(),false);
    assert.equal((await sdk.getDocs(pieces)).empty,true);
  });
});
