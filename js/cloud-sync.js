// Loaded by the login button or an existing sign-in marker only.
import './cloud-merge.js';

const records = globalThis.CloudMerge;
const sdk = 'https://www.gstatic.com/firebasejs/10.14.1/';
const config = {
  apiKey:'AIzaSyCy56LhMMcOJ0Cp28LHQ_0dsg6wvcOqXYU', authDomain:'vocab-master-pwa.firebaseapp.com',
  projectId:'vocab-master-pwa', storageBucket:'vocab-master-pwa.firebasestorage.app',
  messagingSenderId:'808666633744', appId:'1:808666633744:web:cc46fa86f49f01fd0a9c95'
};
let app, authApi, auth, user, last, timer, running = false, pending = false;
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

let authPreparing;
async function prepareAuth() {
  if (auth) return;
  if (!authPreparing) authPreparing = (async () => {
    const [firebase, api] = await Promise.all([import(sdk+'firebase-app.js'),import(sdk+'firebase-auth.js')]);
    app = firebase.initializeApp(config,'vocab-master');
    authApi = api;
    auth = api.getAuth(app);
    api.onAuthStateChanged(auth, current => {
      if (user && current?.uid !== user.uid) {
        clearSession();
        showAccount({message:'로그인 상태가 바뀌어 동기화를 멈췄어요.'});
      }
    });
  })().finally(() => { authPreparing = null; });
  await authPreparing;
}

// Sharing the existing Firebase auth does not activate cloud study-record sync.
export async function gradingAccess() {
  await prepareAuth();
  await auth.authStateReady();
  return {
    fs: await import(sdk+'firebase-firestore-lite.js'),
    app, auth,
    login: () => authApi.signInWithPopup(auth,new authApi.GoogleAuthProvider()),
    logout: () => authApi.signOut(auth),
    watch: cb => authApi.onAuthStateChanged(auth, cb)
  };
}

// Account-scoped baselines must not consume the localStorage space needed to study.
async function baseline(uid, value) {
  const db = await new Promise((resolve,reject) => {
    const open = indexedDB.open('vocab-master-cloud',1);
    open.onupgradeneeded = () => open.result.createObjectStore('bases');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('bases',value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('bases');
      const request = value === undefined ? store.get(uid) : value === null ? store.delete(uid) : store.put(value,uid);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function readLocal() {
  // Fail closed on corrupt storage. The normal UI readers can fall back to empty
  // records, which here could be mistaken for an intentional reset.
  const raw = JSON.parse(storage.getItem(LEARNING_KEY));
  if (!raw || !['known','wrong','progress','custom'].every(k => Object.hasOwn(raw,k)))
    throw new Error('Missing learning state');
  const queue = storage.getItem(CLOZE_UNKNOWN_KEY);
  if (queue !== null) raw.clozeUnknown = JSON.parse(queue);
  const prefs = JSON.parse(storage.getItem(PREFERENCE_KEY) ?? '{}');
  const local = Core.defaultState();
  for (const key of [...Object.keys(local),'germanLegacy']) if (Object.hasOwn(raw,key)) local[key] = raw[key];
  local.settings = {autoSpeak:!!prefs.known?.['preferences:autoSpeak']};
  const exam = JSON.parse(storage.getItem(EXAM_KEY) ?? '{"answers":{}}');
  for (const key of mockStorageKeys) {
    const text = storage.getItem(key);
    if (text !== null && !Core.validMockState(JSON.parse(text))) throw new Error('Invalid mock records');
  }
  const snapshot = {state:local,exam,mock:loadMockState(),extraPractice:LearningBank.exportBackup()};
  if (!records.valid(snapshot)) throw new Error('Invalid local records');
  return snapshot;
}

function applyLocal(before, next) {
  if (!records.valid(next)) throw new Error('Invalid merged records');
  const studyChanged = !same(before.state,next.state), examChanged = !same(before.exam,next.exam);
  const mockChanged = !same(before.mock,next.mock), extraChanged = !same(before.extraPractice,next.extraPractice);
  if (!studyChanged && !examChanged && !mockChanged && !extraChanged) return;
  const originals = [...studyKeys(),EXAM_KEY,...mockStorageKeys,LearningBank.KEY].map(k => [k,storage.getItem(k)]);
  try {
    if (studyChanged) {
      if (!Core.saveState(studyStore(),next.state)) throw new Error('Save failed');
      if (before.state.settings.autoSpeak !== next.state.settings.autoSpeak) {
        const prefs = Core.loadState(preferenceStorage);
        if (next.state.settings.autoSpeak) prefs.known['preferences:autoSpeak'] = true;
        else delete prefs.known['preferences:autoSpeak'];
        if (!Core.saveState(preferenceStorage,prefs)) throw new Error('Preference save failed');
      }
    }
    if (examChanged) storage.setItem(EXAM_KEY,JSON.stringify(next.exam));
    if (mockChanged) replaceMockState(next.mock);
    if (extraChanged) storage.setItem(LearningBank.KEY,JSON.stringify(next.extraPractice));
  } catch (error) {
    // Restore only our writes, freeing newly allocated space first.
    const changed = originals.filter(([k,v]) => storage.getItem(k) !== v);
    for (const [key] of changed) storage.removeItem(key);
    for (const [key,value] of changed) if (value !== null) storage.setItem(key,value);
    throw error;
  }
  if (studyChanged) {
    state = structuredClone(next.state);
    savedState = structuredClone(state);
    if (!findPackage(selectedPackage)) selectedPackage = packages()[0]?.id || '';
  }
  if (examChanged) examState = structuredClone(next.exam);
  if (mockChanged) mockState = structuredClone(next.mock);
  if (extraChanged) {
    const bank = learningRouteBank(location.hash);
    if (bank && !same(before.extraPractice.banks[bank].session,next.extraPractice.banks[bank].session)) {
      window.LearningUI.leave(bank);
    }
  }
  render();
}

function checkUser(uid) {
  if (uid !== user?.uid || uid !== auth.currentUser?.uid || storage.getItem(cloudMarker) !== '1')
    throw new Error('Session changed');
}

async function checksum(parts) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b => b.toString(16).padStart(2,'0')).join('');
}

// The manifest and all parts change in one transaction. If another device
// commits first, Firestore retries the read + merge against the new version.
async function exchange(uid, action) {
  checkUser(uid);
  const fs = await import(sdk+'firebase-firestore-lite.js');
  const db = fs.getFirestore(app), root = fs.doc(db,'vocabMaster',uid);
  const parts = fs.collection(root,'parts');
  const ref = id => fs.doc(parts,id);
  if (action === 'delete') {
    await fs.runTransaction(db,async tx => {
      // Every writer updates the root. Re-list on retry, even if the manifest
      // itself is corrupt, so confirmed deletion also clears orphan parts.
      await tx.get(root);
      const listed = await fs.getDocs(parts);
      checkUser(uid);
      for (const doc of listed.docs) tx.delete(ref(doc.id));
      tx.delete(root);
    });
    await logout();
    return '서버에 저장된 기록을 지우고 로그아웃했어요. 이 기기의 기록은 유지돼요.';
  }

  // A new login cannot interpret offline gaps as deliberate deletions.
  const owner = storage.getItem(cloudOwnerKey);
  const switching = !!owner && owner !== uid;
  const saved = action === 'login' || switching ? null : await baseline(uid);
  last = saved?.at;
  const local = readLocal();
  // This guard also covers retries, page reloads and automatic sync. Keep the
  // prompt and download outside the retryable Firestore transaction.
  let replace = false;
  if (switching && records.hasRecords(local)) {
    const choice = await chooseAccountRecords(user.email,local);
    checkUser(uid);
    if (choice !== 'merge' && choice !== 'replace') {
      await logout();
      return '로그인을 취소했어요. 이 기기의 기록은 유지돼요.';
    }
    replace = choice === 'replace';
  }
  function checkOwner() {
    checkUser(uid);
    if (storage.getItem(cloudOwnerKey) !== owner) throw new Error('Account changed');
  }
  const result = await fs.runTransaction(db,async tx => {
    checkOwner();
    const head = await tx.get(root), info = head.data();
    if (head.exists() && (info.version !== 1 || typeof info.epoch !== 'string')) throw new Error('Unknown format');
    // A server deletion from another device must not silently republish this copy.
    const reset = saved && saved.epoch !== info?.epoch;
    if (reset && action !== 'login') return null;
    let remote = null;
    const old = {};
    if (head.exists()) {
      const ids = records.partIds(info.counts);
      const docs = await Promise.all(ids.map(id => tx.get(ref(id))));
      ids.forEach((id,i) => { old[id] = docs[i].data()?.text; });
      if (info.hash !== await checksum(old)) throw new Error('Incomplete cloud snapshot');
      remote = records.join(info.counts,old);
    }
    if (replace) return {epoch:info?.epoch,data:remote ?? records.emptyRecords()};
    const data = records.merge(saved?.data,local,remote);
    if (!records.valid(data)) throw new Error('Invalid merge');
    const {counts,parts:next} = records.split(data);
    const hash = await checksum(next), epoch = info?.epoch ?? crypto.randomUUID();
    checkOwner();
    if (hash !== info?.hash) {
      for (const [id,text] of Object.entries(next)) if (old[id] !== text) tx.set(ref(id),{text});
      for (const id of Object.keys(old)) if (!(id in next)) tx.delete(ref(id));
      tx.set(root,{version:1,counts,hash,epoch});
    }
    return {epoch,data};
  });
  checkOwner();
  if (!result) {
    await logout();
    return '다른 기기에서 서버 기록을 지워 동기화를 멈췄어요. 이 기기의 기록은 유지돼요.';
  }
  // Rebase answers saved while the network was busy. Only the committed data
  // becomes the baseline, so these additional changes are sent next time.
  const latest = readLocal();
  const edited = !same(local,latest);
  if (switching && edited) {
    await logout();
    return '기기 기록이 바뀌어 계정 전환을 멈췄어요. 다시 로그인해 주세요.';
  }
  if (owner !== uid) storage.setItem(cloudOwnerKey,uid);
  try {
    applyLocal(latest,edited ? records.merge(local,latest,result.data) : result.data);
  } catch (error) {
    if (owner) storage.setItem(cloudOwnerKey,owner);
    else storage.removeItem(cloudOwnerKey);
    throw error;
  }
  if (edited) pending = true;
  const at = Date.now();
  await baseline(uid,{...result,at});
  last = at;
  return '학습 기록을 동기화했어요.';
}

function clearSession() {
  clearTimeout(timer);
  user = null;
  last = null;
  pending = false;
}
async function logout() {
  const uid = user?.uid;
  clearSession();
  storage.removeItem(cloudMarker);
  try { if (uid) await baseline(uid,null); }
  finally { await authApi.signOut(auth); }
}
function display(busy,message) {
  showAccount({busy,message,last,email:user && (user.email || 'Google 계정')});
}
function failure(code) {
  if (code === 'auth/operation-not-allowed') return '아직 Google 로그인이 켜져 있지 않아요. 관리자가 로그인 기능을 켠 뒤 다시 시도해 주세요.';
  if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
    return '로그인 창을 열 수 없어요. 브라우저에서 팝업을 허용한 뒤 다시 눌러 주세요.';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '로그인 창을 닫았어요. 다시 로그인해 주세요.';
  return user ? '동기화하지 못했어요. 이 기기의 기록은 유지돼요. 연결과 저장 공간을 확인하고 다시 시도해 주세요.'
    : '로그인 상태를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
}

async function run(action) {
  if (running) { if (action === 'sync' && user) pending = true; return; }
  if (!user && !['login','resume'].includes(action)) return;
  running = true;
  clearTimeout(timer);
  try {
    display(true,user ? '처리하고 있어요.' : '로그인을 준비하고 있어요.');
    await prepareAuth();
    if (action === 'logout') {
      await logout();
      display(false,'로그아웃했어요. 이 기기의 기록은 유지돼요.');
      return;
    }
    if (action === 'login') {
      const result = await authApi.signInWithPopup(auth,new authApi.GoogleAuthProvider());
      // A failed first exchange must also retry without a stale baseline.
      await baseline(result.user.uid,null);
      storage.setItem(cloudMarker,'1');
      user = result.user;
    } else if (action === 'resume') {
      await auth.authStateReady();
      user = auth.currentUser;
      if (!user) { storage.removeItem(cloudMarker); display(false,''); return; }
    }
    display(true,action === 'delete' ? '서버 기록을 지우고 있어요.' : '동기화하고 있어요.');
    const uid = user.uid;
    const work = () => exchange(uid,action);
    const message = navigator.locks?.request ? await navigator.locks.request('vocab-master-cloud',work) : await work();
    display(false,message);
  } catch (error) {
    display(false,failure(error.code));
  } finally {
    running = false;
    if (pending) { pending = false; changed(); }
  }
}
function changed() {
  requestPersistentStorage();
  if (!user) return;
  clearTimeout(timer);
  timer = setTimeout(() => run('sync'),3000);
}
window.addEventListener('online',() => { if (user) void run('sync'); });
document.addEventListener('visibilitychange',() => { if (document.hidden && user) void run('sync'); });
window.CloudSync = {run,changed};
