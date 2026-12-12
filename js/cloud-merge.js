/* The same schema and three-way merge run in the browser and in node:test. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../core.js'), require('./learning-bank.js')({}));
  } else root.CloudMerge = factory(root.Core, root.LearningBank);
})(globalThis, function (core, bank) {
  'use strict';
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const record = x => object(x) && !Object.hasOwn(x, '__proto__');
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const fields = ['known','wrong','confused','clozeUnknown','progress','cardDrafts','review','stars','activity'];
  const str = x => typeof x === 'string' && !!x.trim();
  const count = x => Number.isSafeInteger(x) && x >= 0;

  function emptyRecords() {
    const practice = () => ({answers:{},session:null});
    return {
      state:{...core.defaultState(),settings:{autoSpeak:false}},
      exam:{answers:{}}, mock:{attempts:[],progress:{}},
      extraPractice:{version:1,banks:{grammar:practice(),conversation:practice()}}
    };
  }

  function hasRecords({state,exam,mock,extraPractice}) {
    const any = value => Object.keys(value || {}).length > 0;
    return fields.some(key => any(state[key])) || any(state.germanLegacy) || state.custom.length > 0
      || state.settings.autoSpeak || state.daily.goal !== core.defaultState().daily.goal
      || any(exam.answers) || mock.attempts.length > 0 || any(mock.progress)
      || Object.values(extraPractice.banks).some(bank => any(bank.answers) || bank.session);
  }

  // A malformed or incomplete snapshot must never look like a mass deletion.
  function valid(data) {
    const s = data?.state;
    return record(s) && fields.every(key => record(s[key])) && record(s.daily) && core.validLearningFields(s)
      && typeof s.settings?.autoSpeak === 'boolean'
      && Object.values(s.known).every(x => typeof x === 'boolean')
      && Object.values(s.wrong).every(x => object(x) && str(x.pkg) && str(x.en) && str(x.ko)
        && count(x.miss) && count(x.streak) && ['pos','ex','exKo'].every(k => x[k] === undefined || typeof x[k] === 'string'))
      && Object.values(s.progress).every(x => object(x) && (x.studied === undefined || typeof x.studied === 'boolean')
        && (x.best === undefined || Number.isFinite(x.best) && x.best >= 0 && x.best <= 100))
      && Array.isArray(s.custom) && s.custom.every(p => record(p) && /^custom-\d+$/.test(p.id) && str(p.name)
        && Array.isArray(p.words) && p.words.every(w => Array.isArray(w) && str(w[0]) && str(w[1])))
      && new Set(s.custom.map(p => p.id)).size === s.custom.length
      && core.validExamState(data.exam) && core.validMockState(data.mock) && bank.validBackup(data.extraPractice);
  }

  // Absence is a change only if the key existed at the last successful sync.
  // Concurrent edit vs deletion keeps the edit. Unrelated keys always survive.
  function choose(base, local, remote, conflict = a => a) {
    if (same(local, base)) return remote;
    if (same(remote, base) || same(local, remote)) return local;
    if (local === undefined) return remote;
    if (remote === undefined) return local;
    return conflict(local, remote, base);
  }

  function entries(base = {}, local = {}, remote = {}, conflict) {
    const result = [];
    for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const get = map => Object.hasOwn(map,key) ? map[key] : undefined;
      const item = choose(get(base), get(local), get(remote), conflict);
      if (item !== undefined) result.push([key,item]);
    }
    return Object.fromEntries(result);
  }

  // Only use maxima on concurrent edits. Single-sided resets still propagate.
  const maxima = (...keys) => (a,b) => {
    const out = {...b,...a};
    for (const key of keys) if (key in out) out[key] = Math.max(a[key] ?? 0, b[key] ?? 0);
    return out;
  };
  const conflicts = {
    progress(a,b) {
      const out = maxima('best')(a,b);
      if (a.studied || b.studied) out.studied = true;
      return out;
    },
    activity:maxima('learned','reviewed','exam','studied'),
    wrong:maxima('miss','streak'),
    confused:maxima('count','streak'),
    // Keep a schedule or a checkpoint intact, including the associated dates/deck.
    review:(a,b) => b.step > a.step ? b : a,
    cardDrafts:(a,b) => b.updatedAt > a.updatedAt ? b : a
  };
  const byId = list => Object.fromEntries((list || []).map(p => [p.id,p]));
  // Imported books are immutable. Preserve distinct rows even on a timestamp collision.
  function book(a,b) {
    const rows = new Set(a.words.map(w => JSON.stringify(w)));
    return {...a, words:[...a.words, ...b.words.filter(w => !rows.has(JSON.stringify(w)))]};
  }
  function examAnswer(a,b,base) {
    const earliest = base || (a.at <= b.at ? a : b);
    return {...(b.at > a.at ? b : a), tries:Math.max(a.tries,b.tries), first:earliest.first ?? earliest.correct};
  }
  // Completed tests are immutable. Include the answers to distinguish equal timestamps.
  const attempts = list => Object.fromEntries((list || []).map(x => [JSON.stringify([x.test,x.at,x.answers]),x]));
  function mockDraft(a,b,base) {
    if (a.revision !== b.revision) return a;
    const rank = p => ['lc','rc-intro','rc'].indexOf(p.section);
    const further = rank(b) > rank(a) || (rank(b) === rank(a) && b.unit > a.unit) ? b : a;
    return {...further, answers:entries(base?.answers,a.answers,b.answers)};
  }
  function checkpoint(a,b) {
    if (!a || !b) return a || b;
    return same(a.ids,b.ids) && (b.index > a.index || b.index === a.index && b.checked) ? b : a;
  }

  function merge(base, local, remote) {
    if (!valid(remote)) return local;
    if (!valid(base)) base = null;
    const prev = base?.state, here = local.state, there = remote.state, state = core.defaultState();
    for (const key of fields) state[key] = entries(prev?.[key],here[key],there[key],conflicts[key]);
    if (here.germanLegacy || there.germanLegacy) {
      state.germanLegacy = entries(prev?.germanLegacy, here.germanLegacy, there.germanLegacy,
        (a,b,old) => entries(old,a,b));
    }
    state.custom = Object.values(entries(byId(prev?.custom),byId(here.custom),byId(there.custom),book));
    // On a fresh device its defaults should not mask an existing goal/preference.
    state.daily = choose(prev?.daily ?? core.defaultState().daily,here.daily,there.daily);
    state.settings = {autoSpeak:choose(prev?.settings.autoSpeak ?? false,here.settings.autoSpeak,there.settings.autoSpeak)};
    const exam = {answers:entries(base?.exam.answers,local.exam.answers,remote.exam.answers,examAnswer)};
    const mock = {
      attempts:Object.values(entries(attempts(base?.mock.attempts),attempts(local.mock.attempts),attempts(remote.mock.attempts)))
        .sort((a,b) => a.at-b.at),
      progress:entries(base?.mock.progress,local.mock.progress,remote.mock.progress,mockDraft)
    };
    const extraPractice = {version:1,banks:{}};
    for (const key of ['grammar','conversation']) {
      const before = base?.extraPractice.banks[key], a = local.extraPractice.banks[key], b = remote.extraPractice.banks[key];
      extraPractice.banks[key] = {
        answers:entries(before?.answers,a.answers,b.answers,(x,y) => y.attempts > x.attempts ? y : x),
        session:choose(before?.session,a.session,b.session,checkpoint)
      };
    }
    return {state,exam,mock,extraPractice};
  }

  // Bound the UTF-8 field itself, even for one very large book or non-BMP text.
  // Firestore stores a single string per part, avoiding nested array/depth limits.
  const limit = 512 * 1024;
  const sections = ['state','custom','exam','mock','extraPractice'];
  function split(data) {
    const {custom,...state} = data.state;
    const values = {...data,state,custom};
    const parts = {}, counts = {}, encoder = new TextEncoder();
    const buffer = new Uint8Array(limit);
    for (const name of sections) {
      let text = JSON.stringify(values[name]), index = 0;
      while (text.length) {
        const {read} = encoder.encodeInto(text,buffer);
        parts[name + '-' + index++] = text.slice(0,read);
        text = text.slice(read);
      }
      counts[name] = index;
    }
    return {counts,parts};
  }
  function partIds(counts) {
    if (!record(counts) || !sections.every(k => count(counts[k]) && counts[k] > 0 && counts[k] <= 64))
      throw new Error('Invalid part manifest');
    return sections.flatMap(k => Array.from({length:counts[k]},(_,i) => k + '-' + i));
  }
  function join(counts,parts) {
    const strings = {};
    for (const id of partIds(counts)) {
      if (typeof parts[id] !== 'string' || !parts[id]) throw new Error('Missing part');
      const name = id.split('-')[0];
      strings[name] = (strings[name] || '') + parts[id];
    }
    const data = Object.fromEntries(sections.map(k => [k,JSON.parse(strings[k])]));
    data.state.custom = data.custom;
    delete data.custom;
    if (!valid(data)) throw new Error('Invalid cloud records');
    return data;
  }
  return {merge,valid,split,partIds,join,limit,emptyRecords,hasRecords};
});
