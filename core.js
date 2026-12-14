(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var catalog = require('./js/german-progress-data.js');
    module.exports = factory(function () { return catalog; });
  } else {
    root.Core = factory(function () { return root.VocabGermanProgress; });
  }
}(typeof window !== 'undefined' ? window : globalThis, function (germanCatalog) {
  'use strict';

  var STATE_KEY = 'vocab-master-v1';
  // Corrected TOEIC phrases retain records created by older package versions.
  var TOEIC_WORD_ALIASES = {
    'set down to work': 'get down to work',
    'claim refund': 'claim a refund',
    'put a rush': 'put a rush on',
    'take an action against': 'take action against'
  };

  function canonicalWord(pkgId, en) {
    return pkgId === 'toeic' && Object.prototype.hasOwnProperty.call(TOEIC_WORD_ALIASES, en)
      ? TOEIC_WORD_ALIASES[en] : en;
  }

  function migrateToeicAliases(state) {
    Object.keys(TOEIC_WORD_ALIASES).forEach(function (oldWord) {
      var en = TOEIC_WORD_ALIASES[oldWord];
      var oldId = 'toeic:' + oldWord;
      var newId = 'toeic:' + en;
      if (Object.prototype.hasOwnProperty.call(state.known, oldId)) {
        state.known[newId] = state.known[newId] || state.known[oldId];
        delete state.known[oldId];
      }
      var oldEntry = state.wrong[oldId];
      if (!oldEntry || oldEntry.pkg !== 'toeic') return;
      var entry = state.wrong[newId];
      if (entry && entry.pkg !== 'toeic') return;
      if (entry) {
        // Separate old/new records may coexist after an offline package update.
        entry.miss += oldEntry.miss;
        entry.streak = Math.min(entry.streak, oldEntry.streak);
        ['ko', 'pos', 'ex', 'exKo'].forEach(function (key) {
          entry[key] = entry[key] || oldEntry[key];
        });
      } else {
        entry = oldEntry;
        state.wrong[newId] = entry;
      }
      entry.en = en;
      delete state.wrong[oldId];
    });
    return state;
  }

  function chunkDays(words, size = 20) {
    if (!Number.isInteger(size) || size < 1) {
      throw new RangeError('Day size must be a positive integer');
    }
    var days = [];
    for (var i = 0; i < words.length; i += size) {
      days.push(words.slice(i, i + size));
    }
    return days;
  }

  function dayLevels(pkg) {
    var days = chunkDays(pkg.words);
    var levels = pkg.levels;
    if (levels == null && pkg.wordInfo) {
      // A Day spanning two CEFR levels belongs to the level of its first word.
      return days.map(function (day) {
        var cefr = pkg.wordInfo[day[0][0]]?.cefr;
        return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(cefr) ? cefr : null;
      });
    }
    var names = new Array(days.length).fill(null);
    if (!Array.isArray(levels)) return names;
    // Validate all entries before assigning, including levels beyond the final Day.
    for (var i = 0; i < levels.length; i += 1) {
      var level = levels[i];
      if (!level || typeof level.name !== 'string' || !level.name.trim()
        || !Number.isInteger(level.days) || level.days <= 0) return names;
    }
    var start = 0;
    levels.forEach(function (level, index) {
      var end = index === levels.length - 1 ? names.length : Math.min(names.length, start + level.days);
      names.fill(level.name, start, end);
      start = end;
    });
    return names;
  }

  // A study unit is a Day ("3") or a topic ("t2" = pkg.topics[2], whose words are headwords looked up in pkg.words).
  function studyUnit(pkg, key) {
    var match = /^(t?)(\d+)$/.exec(String(key));
    if (!match) return null;
    var index = Number(match[2]);
    if (!match[1]) {
      var day = chunkDays(pkg.words)[index];
      return day ? { words: day, label: 'Day ' + String(index + 1).padStart(2, '0') } : null;
    }
    var topic = Array.isArray(pkg.topics) ? pkg.topics[index] : null;
    if (!topic || typeof topic.name !== 'string' || !Array.isArray(topic.words)) return null;
    var byHeadword = new Map();
    pkg.words.forEach(function (word) { if (!byHeadword.has(word[0])) byHeadword.set(word[0], word); });
    var words = topic.words.map(function (headword) { return byHeadword.get(headword); }).filter(Boolean);
    // A long topic is split into several entries with the same name; number them in the label.
    var same = pkg.topics.filter(function (item) { return item && item.name === topic.name; });
    return words.length ? { words: words, label: same.length > 1 ? topic.name + ' ' + (same.indexOf(topic) + 1) : topic.name } : null;
  }

  function wordId(pkgId, word) {
    return pkgId + ':' + canonicalWord(pkgId, Array.isArray(word) ? word[0] : word);
  }

  // wordId is still the identity of a displayed card, star, or search destination.
  function learningWordId(pkgId, word) {
    return germanCatalog()?.lookup(pkgId, word)?.id || wordId(pkgId, word);
  }

  function learningBooks(id) {
    return germanCatalog()?.get(id)?.books || [];
  }

  function learningKnown(state, pkgId, word) {
    return !!state.known[learningWordId(pkgId, word)];
  }

  var GERMAN_FIELDS = ['known', 'review', 'wrong', 'confused'];
  function germanLegacyEntry(field, id, entry, card) {
    if (field === 'known') return typeof entry === 'boolean';
    if (field === 'wrong' && !isWrongEntry(entry)) return false;
    if (field !== 'wrong' && !learningChecks[field](id, entry)) return false;
    return id === wordId(entry.pkg, entry.en) && entry.en === card.head
      && (field === 'review' || entry.ko === card.gloss || entry.ko === card.previousGloss)
      && (field !== 'wrong' || !entry.pos || entry.pos === card.pos);
  }

  function validGermanHistory(value) {
    if (!isRecord(value)) return false;
    var catalog = germanCatalog();
    return Object.keys(value).every(function (field) {
      if (!GERMAN_FIELDS.includes(field) || !isRecord(value[field])) return false;
      return Object.entries(value[field]).every(function ([id, entry]) {
        var card = catalog?.legacy(id);
        return card && germanLegacyEntry(field, id, entry, card);
      });
    });
  }

  // Keep the original per-book keys/payloads in a read-only archive, but never use
  // them to revive active state after a subsequent Learn/Forget action. Legacy
  // files contain no reliable per-word edit timestamp; use conservative outcomes.
  function migrateGermanProgress(state) {
    var catalog = germanCatalog();
    if (!catalog) return state;
    var touched = new Map(), ambiguous = new Set();
    GERMAN_FIELDS.forEach(function (field) {
      Object.entries(state[field]).forEach(function ([id, entry]) {
        var card = catalog.legacy(id);
        if (!card) return;
        if (!germanLegacyEntry(field, id, entry, card)) {
          if (field !== 'known') ambiguous.add(card.id);
          return; // Do not combine legacy evidence for a mismatched Korean gloss or POS.
        }
        var archive = state.germanLegacy || (state.germanLegacy = {});
        var values = archive[field] || (archive[field] = {});
        if (!Object.hasOwn(values, id)) values[id] = entry;
        var group = touched.get(card.id) || {};
        (group[field] || (group[field] = [])).push(entry);
        touched.set(card.id, group);
        delete state[field][id];
      });
    });
    touched.forEach(function (group, id) {
      var safeSum = function (items, key) {
        return items.reduce(function (total, item) { return Math.min(Number.MAX_SAFE_INTEGER, total + item[key]); }, 0);
      };
      var reviews = (group.review || []).concat(state.review[id] || []);
      if (reviews.length) {
        var earliest = reviews.reduce(function (a, b) { return b.due < a.due ? b : a; });
        var merged = Object.assign({}, earliest, {step:Math.min(...reviews.map(entry => entry.step))});
        if (state.review[id]?.introduced) merged.introduced = state.review[id].introduced;
        if (state.review[id]?.lastReviewed) merged.lastReviewed = state.review[id].lastReviewed;
        state.review[id] = merged;
      }
      ['wrong', 'confused'].forEach(function (field) {
        var values = (group[field] || []).concat(state[field][id] || []);
        if (!values.length) return;
        var key = field === 'wrong' ? 'miss' : 'count';
        state[field][id] = Object.assign({}, state[field][id] || values[0],
          {[key]:safeSum(values,key), streak:Math.min(...values.map(entry => entry.streak))});
      });
      var unresolved = ambiguous.has(id) || !!state.confused[id] || state.wrong[id]?.miss > 0 || group.known?.includes(false);
      if (unresolved) delete state.known[id];
      else if (group.known?.includes(true)) state.known[id] = true;
    });
    return state;
  }

  function shuffle(arr, rand = Math.random) {
    var result = arr.slice();
    for (var i = result.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rand() * (i + 1));
      var temp = result[i];
      result[i] = result[j];
      result[j] = temp;
    }
    return result;
  }

  function makeChoices(answer, pool, n = 4, rand = Math.random) {
    var limit = Math.max(0, Math.floor(n));
    if (!limit) return [];
    var alternatives = Array.from(new Set(pool)).filter(function (item) {
      return item !== answer;
    });
    var choices = [answer].concat(shuffle(alternatives, rand).slice(0, limit - 1));
    return shuffle(choices, rand);
  }

  // Sessions build one question at a time, sometimes alternating between
  // books. Cache by the immutable word array, never by a user-facing book ID.
  var quizPools = new WeakMap();
  function quizChoices(pool, prompt, answer, answerIndex, rand) {
    var cache = quizPools.get(pool);
    if (!cache || cache.length !== pool.length) {
      cache = {length:pool.length};
      quizPools.set(pool,cache);
    }
    if (!cache[answerIndex]) {
      var prompts = new Map();
      for (var row of pool) {
        var label = row[1-answerIndex];
        if (!prompts.has(label)) prompts.set(label,new Set());
        prompts.get(label).add(row[answerIndex]);
      }
      cache[answerIndex] = {prompts, values:Array.from(new Set(pool.map(row => row[answerIndex])))};
    }
    var index = cache[answerIndex], excluded = index.prompts.get(prompt);
    // Sparse partial Fisher-Yates: draw without replacement, even with a
    // constant RNG or a small pool where most answers must be excluded.
    var swaps = new Map(), choices = [answer];
    for (var end = index.values.length; end && choices.length < 4; end--) {
      var pick = Math.floor(rand() * end);
      var value = index.values[swaps.get(pick) ?? pick];
      swaps.set(pick,swaps.get(end-1) ?? end-1);
      if (value !== answer && !excluded?.has(value)) choices.push(value);
    }
    return shuffle(choices,rand);
  }

  function buildQuiz(words, mode, pool, rand = Math.random) {
    if (mode !== 'en2ko' && mode !== 'ko2en') {
      throw new RangeError('Unknown quiz mode: ' + mode);
    }
    var answerIndex = mode === 'en2ko' ? 1 : 0;
    var promptIndex = 1 - answerIndex;
    return words.map(function (word) {
      return {
        word: word,
        prompt: word[promptIndex],
        answer: word[answerIndex],
        choices: quizChoices(pool, word[promptIndex], word[answerIndex], answerIndex, rand)
      };
    });
  }

  // Only delimiters outside quoted fields count. Tabs take precedence over commas.
  function findSeparator(line) {
    var quoted = false;
    var comma = -1;
    var tab = -1;
    for (var i = 0; i < line.length; i += 1) {
      if (line[i] === '"') {
        if (quoted && line[i + 1] === '"') i += 1;
        else quoted = !quoted;
      } else if (!quoted) {
        if (line[i] === '\t' && tab === -1) tab = i;
        if (line[i] === ',' && comma === -1) comma = i;
      }
    }
    return { index: tab === -1 ? comma : tab, valid: !quoted };
  }

  function unquote(field) {
    var value = field.trim();
    if (value[0] === '"' && value[value.length - 1] === '"') {
      value = value.slice(1, -1).replace(/""/g, '"');
    }
    return value.trim();
  }

  function splitFields(line, separator) {
    var fields = [];
    var quoted = false;
    var start = 0;
    for (var i = 0; i < line.length; i += 1) {
      if (line[i] === '"') {
        if (quoted && line[i + 1] === '"') i += 1;
        else quoted = !quoted;
      } else if (!quoted && line[i] === separator) {
        fields.push(line.slice(start, i));
        start = i + 1;
      }
    }
    fields.push(line.slice(start));
    return fields;
  }

  function parseImport(text) {
    var words = [];
    var seen = new Set();
    words.duplicates = 0;
    String(text).split(/\r\n|\n|\r/).forEach(function (rawLine) {
      // Preserve tabs until after splitting so an empty English/meaning field stays empty.
      var line = rawLine.replace(/^\uFEFF/, '').replace(/^ +| +$/g, '');
      if (!line.trim() || line.trimStart()[0] === '#') return;
      var separator = findSeparator(line);
      if (!separator.valid) return;
      var fields;
      if (separator.index !== -1) {
        // Comma imports have two fields; only tabs introduce optional metadata.
        fields = line[separator.index] === '\t'
          ? splitFields(line, '\t')
          : [line.slice(0, separator.index), line.slice(separator.index + 1)];
      } else {
        // A phrase such as "take part in 참여하다" keeps the complete English phrase.
        var match = line.match(/^(.+?)\s+([^A-Za-z0-9\s]*[ㄱ-ㅎㅏ-ㅣ가-힣].*)$/)
          || line.match(/^(\S+)\s+(.+)$/);
        if (!match) return;
        fields = [match[1], match[2]];
      }
      fields = fields.slice(0, 5).map(unquote);
      if (!fields[0] || !fields[1]) return;
      var key = fields[0].toLowerCase();
      if (seen.has(key)) {
        words.duplicates += 1;
        return;
      }
      seen.add(key);
      while (fields.length > 2 && fields[fields.length - 1] === '') fields.pop();
      words.push(fields);
    });
    return words;
  }

  // review: {id: {pkg, en, step, due}} · stars: {id: {pkg, en}} · activity: {"YYYY-MM-DD": {learned, reviewed, exam}} · daily: {goal}
  function defaultState() {
    return { known: {}, wrong: {}, confused: {}, clozeUnknown: {}, custom: [], progress: {}, cardDrafts: {}, review: {}, stars: {}, activity: {}, daily: { goal: DEFAULT_GOAL } };
  }

  // Store a small, exact sequence signature separately from scored Day completion.
  // Saving it with known/wrong/review data makes each rating one state write.
  var CARD_DRAFT_WORD_LIMIT = 100;
  var CARD_DRAFT_SIGNATURE_LIMIT = 96 * 1024;
  function cardUnitKey(key) {
    var match = /^(t?)(\d+)$/.exec(String(key));
    var n = match ? Number(match[2]) : NaN;
    return Number.isSafeInteger(n) ? match[1] + n : null;
  }

  function cardDeckSignature(words, pkgId) {
    if (!Array.isArray(words) || words.length < 2 || words.length > CARD_DRAFT_WORD_LIMIT) return null;
    if (words.some(function (word) { return !Array.isArray(word) || typeof word[0] !== 'string' || typeof word[1] !== 'string'; })) return null;
    var catalog = germanCatalog();
    var signature = JSON.stringify(words.map(function (word) {
      var gloss = catalog?.historicalGloss?.(pkgId, word) || word[1];
      return [word[0], gloss, typeof word[2] === 'string' ? word[2] : ''];
    }));
    return signature.length <= CARD_DRAFT_SIGNATURE_LIMIT ? signature : null;
  }

  function validCardDraft(key, value) {
    return isRecord(value) && value.version === 1 && typeof value.pkg === 'string' && /^[\w.-]{1,128}$/.test(value.pkg)
      && typeof value.unit === 'string' && cardUnitKey(value.unit) === value.unit && key === value.pkg + ':' + value.unit
      && typeof value.token === 'string' && /^[\w-]{1,96}$/.test(value.token)
      && Number.isSafeInteger(value.updatedAt) && value.updatedAt > 0
      && Number.isInteger(value.total) && value.total > 1 && value.total <= CARD_DRAFT_WORD_LIMIT
      && typeof value.deck === 'string' && value.deck.length > 0 && value.deck.length <= CARD_DRAFT_SIGNATURE_LIMIT
      && Array.isArray(value.answers) && value.answers.length > 0 && value.answers.length < value.total
      && value.answers.every(function (answer) { return ['known','unknown','confused'].includes(answer); });
  }

  function cardDraftFor(state, pkgId, day, words) {
    var unit = cardUnitKey(day), key = pkgId + ':' + unit;
    var draft = unit !== null && state.cardDrafts && state.cardDrafts[key];
    if (!validCardDraft(key, draft) || !Array.isArray(words) || words.length !== draft.total) return null;
    return cardDeckSignature(words, pkgId) === draft.deck ? draft : null;
  }

  var DEFAULT_GOAL = 20;
  var REVIEW_INTERVALS = [1, 3, 7, 14, 30];
  var DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

  function validDay(day) {
    if (typeof day !== 'string' || !DAY_KEY.test(day)) return false;
    var parts = day.split('-').map(Number), d = new Date(0);
    d.setUTCFullYear(parts[0], parts[1] - 1, parts[2]);
    return parts[0] > 0 && d.getUTCFullYear() === parts[0] && d.getUTCMonth() === parts[1] - 1 && d.getUTCDate() === parts[2];
  }

  function validSavedWord(id, e) {
    return isRecord(e) && typeof e.pkg === 'string' && !!e.pkg.trim() && typeof e.en === 'string' && !!e.en.trim()
      && (id === wordId(e.pkg, e.en) || germanCatalog()?.legacy(wordId(e.pkg, e.en))?.id === id);
  }

  var learningChecks = {
    cardDrafts: validCardDraft,
    confused: function (id, e) {
      return validSavedWord(id, e) && typeof e.ko === 'string' && !!e.ko.trim()
        && Number.isSafeInteger(e.count) && e.count > 0 && Number.isSafeInteger(e.streak) && e.streak >= 0;
    },
    clozeUnknown: function (id, e) {
      return validSavedWord(id, e) && typeof e.ko === 'string' && !!e.ko.trim()
        && typeof e.ex === 'string' && !!e.ex.trim() && ['pos','exKo','sense'].every(key => typeof e[key] === 'string');
    },
    review: function (id, e) { return validSavedWord(id, e) && Number.isInteger(e.step) && e.step >= 0
      && e.step < REVIEW_INTERVALS.length && validDay(e.due)
      && (e.pendingLearn === undefined || e.pendingLearn === true && e.introduced === undefined)
      && (e.introduced === undefined || validDay(e.introduced)) && (e.lastReviewed === undefined || validDay(e.lastReviewed)); },
    stars: function (id, e) { return validSavedWord(id, e) && id === wordId(e.pkg, e.en); },
    activity: function (day, e) { return validDay(day) && isRecord(e) && ['learned', 'reviewed', 'exam'].every(function (k) { return Number.isSafeInteger(e[k]) && e[k] >= 0; }) && (e.studied === undefined || Number.isSafeInteger(e.studied) && e.studied >= 0); }
  };

  function validLearningFields(value) {
    return Object.keys(learningChecks).every(function (key) {
      return value[key] === undefined || isRecord(value[key]) && Object.keys(value[key]).every(function (id) { return learningChecks[key](id, value[key][id]); });
    }) && (value.germanLegacy === undefined || validGermanHistory(value.germanLegacy)) && (value.daily === undefined || isRecord(value.daily) && Number.isInteger(value.daily.goal) && value.daily.goal >= 1 && value.daily.goal <= 200);
  }

  // Device-local calendar date, so a streak day ends at the learner's midnight.
  function localDay(date) {
    var d = date === undefined ? new Date() : new Date(date);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function addDays(day, n) {
    var parts = day.split('-').map(Number);
    return localDay(new Date(parts[0], parts[1] - 1, parts[2] + n));
  }

  function logActivity(state, today, kind) {
    if (!validDay(today) || !['learned', 'reviewed', 'exam', 'studied'].includes(kind)) throw new RangeError('Invalid activity');
    var entry = state.activity[today] || (state.activity[today] = { learned: 0, reviewed: 0, exam: 0 });
    entry[kind] = (entry[kind] || 0) + 1;
    return state;
  }

  // Correct on a new or due word advances 1 → 3 → 7 → 14 → 30 days; a word not yet due keeps its date
  // (a Day's cards and quizzes answer it several times in one sitting). Wrong always returns to 1 day.
  function scheduleReview(state, pkgId, word, correct, today, qualifies = correct) {
    logActivity(state, today, 'studied');
    var id = learningWordId(pkgId, word);
    var entry = state.review[id], shared = id !== wordId(pkgId, word);
    if (!entry) {
      state.review[id] = { pkg: pkgId, en: canonicalWord(pkgId, Array.isArray(word) ? word[0] : word), step: 0, due: addDays(today, REVIEW_INTERVALS[0]) };
      // Older records without either marker were already counted when scheduled.
      state.review[id].pendingLearn = true;
    }
    var review = state.review[id];
    if (qualifies && review.pendingLearn) {
      delete review.pendingLearn;
      review.introduced = today;
      logActivity(state, today, 'learned');
    }
    if (!entry) return state;
    var wasDue = entry.due <= today;
    if (!correct) {
      entry.step = 0;
      entry.due = addDays(today, REVIEW_INTERVALS[0]);
    } else if (entry.due <= today) {
      entry.step = Math.min(entry.step + 1, REVIEW_INTERVALS.length - 1);
      entry.due = addDays(today, REVIEW_INTERVALS[entry.step]);
    }
    if (shared) entry.pkg = pkgId; // Review in the last-used book; the row is exact in both books.
    if (wasDue && (!shared || entry.lastReviewed !== today)) {
      if (shared) entry.lastReviewed = today;
      logActivity(state, today, 'reviewed');
    }
    return state;
  }

  function dueReviews(state, today, limit) {
    return Object.keys(state.review).filter(function (id) { return state.review[id].due <= today; })
      .sort(function (a, b) { return state.review[a].due.localeCompare(state.review[b].due) || state.review[a].step - state.review[b].step; })
      .slice(0, limit === undefined ? Infinity : limit)
      .map(function (id) { return Object.assign({ id: id }, state.review[id]); });
  }

  // Known words from before scheduling existed are spread 30 a day from tomorrow, so they never arrive all at once.
  function seedReviews(state, today) {
    var count = 0;
    Object.keys(state.known).forEach(function (id) {
      var at = id.indexOf(':');
      if (!state.known[id] || state.review[id] || at < 1 || at === id.length - 1) return;
      var card = germanCatalog()?.get(id);
      if (id.startsWith('de-card:') && !card) return; // Unknown version; never seed an invalid destination.
      var pkg = card?.books.find(book => state.germanLegacy?.known?.[wordId(book, card.head)] === true) || card?.books[0];
      state.review[id] = { pkg: pkg || id.slice(0, at), en: card?.head || id.slice(at + 1),
        step: 0, due: addDays(today, 1 + Math.floor(count / 30)) };
      count += 1;
    });
    // Earliest backup versions kept misses but no schedules. Still give a
    // migrated unresolved German card a review, rather than treating it as new.
    var unfinished = new Set(Object.keys(state.wrong).concat(Object.keys(state.confused || {})));
    unfinished.forEach(function (id) {
      var card = germanCatalog()?.get(id), record = state.confused?.[id] || state.wrong[id];
      if (!card || state.review[id] || !record || !card.books.includes(record.pkg)) return;
      state.review[id] = {pkg:record.pkg, en:card.head, step:0, due:addDays(today, 1 + Math.floor(count / 30))};
      count += 1;
    });
    return count;
  }

  function toggleStar(state, pkgId, word) {
    var id = wordId(pkgId, word);
    if (state.stars[id]) delete state.stars[id];
    else state.stars[id] = { pkg: pkgId, en: canonicalWord(pkgId, Array.isArray(word) ? word[0] : word) };
    return !!state.stars[id];
  }

  // A day counts once any study, review or exam happened; today still open does not break yesterday's streak.
  function streak(activity, today) {
    var active = function (day) { return !!activity[day] && ['learned', 'reviewed', 'exam', 'studied'].some(function (key) { return activity[day][key] > 0; }); };
    var day = active(today) ? today : addDays(today, -1);
    var count = 0;
    while (active(day)) { count += 1; day = addDays(day, -1); }
    var week = [];
    for (var i = 6; i >= 0; i -= 1) week.push(active(addDays(today, -i)));
    return { count: count, week: week };
  }

  // Answer/card actions update the supplied state so UI callers can save that same object.
  function recordAnswer(state, pkgId, word, correct, today) {
    scheduleReview(state, pkgId, word, correct, today || localDay());
    var id = learningWordId(pkgId, word);
    var confused = state.confused?.[id];
    if (confused) {
      confused.streak = correct ? confused.streak + 1 : 0;
      if (confused.streak >= 2) delete state.confused[id];
    }
    var entry = state.wrong[id];
    if (!correct) {
      state.wrong[id] = {
        pkg: pkgId,
        en: canonicalWord(pkgId, word[0]),
        ko: word[1],
        pos: word[2] || '',
        ex: word[3] || '',
        exKo: word[4] || '',
        miss: (entry ? entry.miss : 0) + 1,
        streak: 0
      };
      delete state.known[id];
    } else if (entry) {
      entry.en = canonicalWord(pkgId, word[0]);
      entry.pos = word[2] || '';
      entry.ex = word[3] || '';
      entry.exKo = word[4] || '';
      entry.streak += 1;
      if (entry.streak >= 2) delete state.wrong[id];
    }
    return state;
  }

  function markKnown(state, pkgId, word, known, today, { review = false } = {}) {
    if (known) {
      var id = learningWordId(pkgId, word);
      state.known[id] = true;
      if (!review && state.confused) delete state.confused[id];
      recordAnswer(state, pkgId, word, true, today);
    } else recordAnswer(state, pkgId, word, false, today);
    return state;
  }

  function recordClozeAnswer(state, pkgId, word, correct, today, {unknown=false, example=word, sense=''} = {}) {
    const pending=state.clozeUnknown ||= {};
    const id=learningWordId(pkgId,word);
    if(correct) {
      markKnown(state,pkgId,word,true,today,{review:true});
      delete pending[id];
    } else {
      recordAnswer(state,pkgId,word,false,today);
      if(unknown)pending[id]={pkg:pkgId,en:canonicalWord(pkgId,word[0]),ko:word[1],pos:word[2]||'',
        ex:example[3]||'',exKo:example[4]||'',sense};
    }
    return state;
  }

  // Day-page checkbox keeps its existing semantics (no artificial quiz miss).
  function setLearningKnown(state, pkgId, word, checked, today = localDay()) {
    var id = learningWordId(pkgId, word);
    if (checked) {
      state.known[id] = true;
      delete state.confused[id];
      scheduleReview(state, pkgId, word, true, today);
    } else {
      delete state.known[id];
      if (state.review[id]) scheduleReview(state, pkgId, word, false, today);
    }
    return state;
  }

  function recordConfused(state, pkgId, word, today) {
    // Confusion qualifies for the goal but keeps tomorrow's short review interval.
    scheduleReview(state, pkgId, word, false, today || localDay(), true);
    var id = learningWordId(pkgId, word);
    var confused = state.confused || (state.confused = {});
    confused[id] = { pkg: pkgId, en: canonicalWord(pkgId, word[0]), ko: word[1], count: (confused[id]?.count || 0) + 1, streak: 0 };
    delete state.known[id];
    if (state.wrong[id]) state.wrong[id].streak = 0;
    return state;
  }

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function backupCorrupt(storage, raw) {
    try {
      storage.setItem(STATE_KEY + '-corrupt', raw);
    } catch (error) {
      // A full or blocked storage must not prevent loading the recoverable state.
    }
  }

  function isWrongEntry(entry) {
    return isRecord(entry)
      && typeof entry.pkg === 'string'
      && typeof entry.en === 'string' && typeof entry.ko === 'string'
      && Number.isInteger(entry.miss) && entry.miss >= 0
      && Number.isInteger(entry.streak) && entry.streak >= 0
      && ['pos', 'ex', 'exKo'].every(function (key) {
        return entry[key] === undefined || typeof entry[key] === 'string';
      });
  }

  function loadState(storage) {
    var raw;
    try {
      raw = storage.getItem(STATE_KEY);
    } catch (error) {
      return defaultState();
    }
    if (raw === null || raw === undefined) return defaultState();
    try {
      var parsed = JSON.parse(raw);
      if (!isRecord(parsed)) throw new TypeError('Invalid state');
      var state = defaultState();
      var discarded = false;
      Object.keys(state).forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(parsed, key)) return;
        var valid = key === 'custom' ? Array.isArray(parsed[key]) : isRecord(parsed[key]);
        if (valid) state[key] = parsed[key];
        else discarded = true;
      });
      // Entries of the scheduling fields are checked one by one; bad ones are dropped like bad wrong entries.
      var entryChecks = learningChecks;
      Object.keys(entryChecks).forEach(function (key) {
        Object.keys(state[key]).forEach(function (id) {
          if (entryChecks[key](id, state[key][id])) return;
          delete state[key][id];
          discarded = true;
        });
      });
      if (!(Number.isInteger(state.daily.goal) && state.daily.goal >= 1 && state.daily.goal <= 200)) {
        if (state.daily.goal !== undefined) discarded = true;
        state.daily = { goal: DEFAULT_GOAL };
      }
      Object.keys(state.wrong).forEach(function (id) {
        var entry = state.wrong[id];
        if (!isWrongEntry(entry)) {
          delete state.wrong[id];
          discarded = true;
        } else {
          // Older two-column records have no optional metadata; migrate without data loss.
          entry.pos = entry.pos || '';
          entry.ex = entry.ex || '';
          entry.exKo = entry.exKo || '';
        }
      });
      if (parsed.germanLegacy !== undefined) {
        if (!germanCatalog() || validGermanHistory(parsed.germanLegacy)) state.germanLegacy = parsed.germanLegacy;
        else discarded = true;
      }
      if (discarded) backupCorrupt(storage, raw);
      return migrateGermanProgress(migrateToeicAliases(state));
    } catch (error) {
      backupCorrupt(storage, raw);
      return defaultState();
    }
  }

  function saveState(storage, state) {
    try {
      storage.setItem(STATE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      return false;
    }
  }

  // Rebase only this tab's changes onto the latest saved state. Deletions are
  // changes too; an unchanged stale tab must not resurrect a removed star.
  function mergeState(base, local, remote) {
    var merged = JSON.parse(JSON.stringify(remote));
    var equal = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
    ['known', 'wrong', 'confused', 'clozeUnknown', 'progress', 'cardDrafts', 'review', 'stars', 'activity'].forEach(function (field) {
      var baseEntries = base[field] || {}, localEntries = local[field] || {};
      if (!merged[field]) merged[field] = {};
      Object.keys(Object.assign({}, baseEntries, localEntries)).forEach(function (id) {
        if (equal(baseEntries[id], localEntries[id])) return;
        if (localEntries[id] === undefined) delete merged[field][id];
        else if (field === 'activity') {
          var before = baseEntries[id] || {}, after = localEntries[id], latest = merged[field][id] || {};
          merged[field][id] = Object.assign({}, after);
          ['learned', 'reviewed', 'exam', 'studied'].forEach(function (kind) {
            if (kind === 'studied' && after[kind] === undefined && latest[kind] === undefined) return;
            merged[field][id][kind] = Math.max(0, (latest[kind] || 0) + (after[kind] || 0) - (before[kind] || 0));
          });
        } else merged[field][id] = JSON.parse(JSON.stringify(localEntries[id]));
      });
    });
    // Two tabs can see the same first introduction/due review before either saves.
    // Use the canonical review ID's first-seen marker to avoid counting it twice.
    Object.entries(local.review || {}).forEach(function ([id, entry]) {
      var latest = remote.review?.[id], prior = base.review?.[id], target = merged.review[id];
      if (!latest || !target) return;
      var subtract = function (day, field) {
        if (merged.activity[day]?.[field] > 0) merged.activity[day][field] -= 1;
      };
      if (!prior || prior.pendingLearn) {
        // A concurrent miss must not put an already learned word back into the pending pool.
        if (entry.introduced && latest.introduced) {
          target.introduced = entry.introduced < latest.introduced ? entry.introduced : latest.introduced;
          subtract(entry.introduced > latest.introduced ? entry.introduced : latest.introduced, 'learned');
        } else if (entry.pendingLearn && !latest.pendingLearn) {
          delete target.pendingLearn;
          if (latest.introduced) target.introduced = latest.introduced;
        }
      }
      if (entry.lastReviewed && entry.lastReviewed !== prior?.lastReviewed && entry.lastReviewed === latest.lastReviewed) {
        subtract(entry.lastReviewed,'reviewed');
      }
    });
    if (local.germanLegacy) {
      merged.germanLegacy ||= {};
      GERMAN_FIELDS.forEach(function (field) {
        if (local.germanLegacy[field]) merged.germanLegacy[field] =
          Object.assign({}, local.germanLegacy[field], merged.germanLegacy[field]);
      });
    }
    if (!equal(base.daily, local.daily)) merged.daily = Object.assign({}, local.daily);
    var packages = new Map(remote.custom.map(function (pkg) { return [pkg.id, pkg]; }));
    var old = new Map(base.custom.map(function (pkg) { return [pkg.id, pkg]; }));
    var current = new Map(local.custom.map(function (pkg) { return [pkg.id, pkg]; }));
    new Set(Array.from(old.keys()).concat(Array.from(current.keys()))).forEach(function (id) {
      if (equal(old.get(id), current.get(id))) return;
      if (!current.has(id)) packages.delete(id); else packages.set(id, current.get(id));
    });
    merged.custom = Array.from(packages.values());
    return merged;
  }

  // A partly answered set counts once, at its last answered subquestion.
  // A null timestamp records an attempt with no known date.
  function examAnswerTimes(questions, answers) {
    var times = new Map();
    questions.forEach(function (question) {
      function record(id) {
        if (!Object.hasOwn(answers, id)) return;
        var at = answers[id].at;
        if (Number.isFinite(at)) times.set(question.id, Math.max(times.get(question.id) ?? 0, at));
        else if (!times.has(question.id)) times.set(question.id, null);
      }
      if (question.questions) {
        question.questions.forEach(function (_, i) { record(question.id + '-' + (i + 1)); });
      } else record(question.id);
    });
    return times;
  }

  function examDifficultyQuotas(size) {
    // Largest remainders preserve the 25/45/30 mix at both 30 and 25 questions.
    var raw = [.25, .45, .30].map(function (weight) { return size * weight; });
    var quotas = raw.map(Math.floor);
    var order = [0, 1, 2].sort(function (a, b) {
      return (raw[b] - quotas[b]) - (raw[a] - quotas[a]) || a - b;
    });
    var extra = size - quotas.reduce(function (sum, value) { return sum + value; }, 0);
    order.slice(0, extra).forEach(function (index) { quotas[index] += 1; });
    return quotas;
  }

  function selectExamQuestions(questions, count, difficulty = 0, rand = Math.random, answers) {
    if (!Array.isArray(questions)) throw new TypeError('Questions must be an array');
    if (!Number.isInteger(count) || count < 0 || ![0, 1, 2, 3].includes(difficulty)) {
      throw new RangeError('Invalid exam selection');
    }
    var seen = new Set();
    var pool = questions.filter(function (question) {
      if (!question || typeof question.id !== 'string' || ![1, 2, 3].includes(question.difficulty)
        || seen.has(question.id) || (difficulty && question.difficulty !== difficulty)) return false;
      seen.add(question.id);
      return true;
    });
    var size = Math.min(count, pool.length);
    if (answers && size) {
      var times = examAnswerTimes(pool, answers);
      var unseen = pool.filter(function (q) { return !times.has(q.id); });
      if (unseen.length < size) {
        // Shuffle ties and undated records, then fill the remaining level quotas oldest first.
        var retries = shuffle(pool.filter(function (q) { return times.has(q.id); }), rand);
        retries.sort(function (a, b) { return (times.get(a.id) ?? Infinity) - (times.get(b.id) ?? Infinity); });
        var needed = examDifficultyQuotas(size);
        unseen.forEach(function (q) { needed[q.difficulty - 1] -= 1; });
        var repeatCount = size - unseen.length;
        var preferred = new Set();
        for (var q of retries) {
          if (needed[q.difficulty - 1] <= 0) continue;
          preferred.add(q);
          needed[q.difficulty - 1] -= 1;
          if (preferred.size === repeatCount) break;
        }
        // If a level runs out, take the oldest remaining items regardless of level.
        for (var retry of retries) {
          if (preferred.size === repeatCount) break;
          preferred.add(retry);
        }
        return shuffle(unseen, rand).concat(retries.filter(function (item) { return preferred.has(item); }));
      }
      pool = unseen;
    }
    if (difficulty || !size) return shuffle(pool, rand).slice(0, size);
    var quotas = examDifficultyQuotas(size);
    var selected = [];
    [1, 2, 3].forEach(function (level, index) {
      selected.push.apply(selected, shuffle(pool.filter(function (question) {
        return question.difficulty === level;
      }), rand).slice(0, quotas[index]));
    });
    // Sample files and filtered banks may lack a level; fill from unused questions.
    var ids = new Set(selected.map(function (question) { return question.id; }));
    selected.push.apply(selected, shuffle(pool.filter(function (question) {
      return !ids.has(question.id);
    }), rand).slice(0, size - selected.length));
    return shuffle(selected, rand);
  }

  // Part 1·2·5 question ids are p5-001; set questions are set id + number (p3-001-1, p6-001-4, p7-001-5).
  var EXAM_ID = /^p(?:[125]-\d+|[34]-\d+-[1-3]|6-\d+-[1-4]|7-\d+-[1-5])$/;

  function validExamState(value) {
    return isRecord(value) && isRecord(value.answers)
      && Object.entries(value.answers).every(function (pair) {
        var id = pair[0], answer = pair[1];
        return EXAM_ID.test(id) && isRecord(answer)
          && typeof answer.correct === 'boolean'
          && (answer.first === undefined || typeof answer.first === 'boolean')
          && Number.isFinite(answer.at) && answer.at >= 0
          && Number.isSafeInteger(answer.tries) && answer.tries > 0;
      });
  }

  function recordExamAnswer(exam, id, correct, at = Date.now()) {
    if (!validExamState(exam) || !EXAM_ID.test(id) || typeof correct !== 'boolean'
      || !Number.isFinite(at) || at < 0) throw new TypeError('Invalid exam answer');
    var previous = exam.answers[id];
    var answers = Object.assign({}, exam.answers);
    answers[id] = { correct: correct, first: previous ? previous.first ?? previous.correct : correct, at: at, tries: Math.min(Number.MAX_SAFE_INTEGER, (previous ? previous.tries : 0) + 1) };
    return { answers: answers };
  }

  function examStats(questions, answers) {
    var seen = new Set(), solved = 0, correct = 0, firstCorrect = 0, wrong = [];
    questions.forEach(function (question) {
      if (seen.has(question.id)) return;
      seen.add(question.id);
      var answer = answers[question.id];
      if (!answer || typeof answer.correct !== 'boolean') return;
      solved += 1;
      if (answer.first ?? answer.correct) firstCorrect += 1;
      if (answer.correct) correct += 1;
      else wrong.push(question);
    });
    return { total: seen.size, solved: solved, correct: correct, accuracy: solved ? Math.round(correct / solved * 100) : 0,
      firstCorrect: firstCorrect, firstAccuracy: solved ? Math.round(firstCorrect / solved * 100) : 0, wrong: wrong };
  }

  // Part 3·4: stats over each set's questions; a set is wrong while any question is still wrong.
  function examSetStats(sets, answers) {
    var items = [];
    sets.forEach(function (set) {
      set.questions.forEach(function (question, index) {
        items.push(Object.assign({}, question, { id: set.id + '-' + (index + 1), setId: set.id }));
      });
    });
    var stats = examStats(items, answers);
    var wrongSets = new Set(stats.wrong.map(function (question) { return question.setId; }));
    return Object.assign(stats, { items: items, wrong: sets.filter(function (set) { return wrongSets.has(set.id); }) });
  }

  // Example highlighting rule: headword letter runs, German article/sich skipped, long parts lose a final e/y.
  var EXAMPLE_TOKEN = /\p{L}+(?:['’-]\p{L}+)*/gu;
  function exampleStems(headword, german) {
    return (String(headword).toLowerCase().match(/\p{L}+/gu) || [])
      .filter(function (part) { return !german || ['der', 'die', 'das', 'sich'].indexOf(part) < 0; })
      .map(function (part) { return part.length > 4 ? part.replace(/[ey]$/, '') : part; });
  }

  // Long stems match by prefix; stems of 3 letters or fewer ("in", "as", "for") only as the whole word,
  // in English also with s/es/d/ed/ing, so "in" never grabs "interview".
  function stemMatches(token, stem, german) {
    return strictStemMatch(token, stem, german) || (!!german && verbFormMatches(token, stem));
  }
  function strictStemMatch(token, stem, german) {
    token = token.toLowerCase();
    if (stem.length > 3) return token.indexOf(stem) === 0;
    if (token === stem) return true;
    if (stem.length < 2 || token.indexOf(stem) !== 0) return false;
    // German: adjective/noun endings (gut → gutes). English: s/es/d/ed/ing, a doubled final consonant counts (running, hugged).
    return german ? /^(e|es|er|en|em)$/.test(token.slice(stem.length))
      : new RegExp('^' + stem.slice(-1) + '?(s|es|d|ed|ing)$').test(token.slice(stem.length));
  }

  // German verbs: an explicit set of forms, matched as whole tokens, used only where stemMatches finds nothing.
  // Present/imperative/weak past endings, vowel change a→ä, au→äu, o→ö, e→i/ie (2nd/3rd person and imperative),
  // participles ge…t/ge…en, and for separable verbs the attached forms (anfängt, angefangen, anzufangen).
  // shortcut: no irregular past or ablaut participles (ging, gesprochen); add a form table if those matter.
  var SEPARABLE = ['zusammen', 'zurück', 'vorbei', 'herein', 'heraus', 'herunter', 'hinein', 'hinaus', 'hinunter', 'weiter',
    'kennen', 'statt', 'teil', 'fest', 'fort', 'nach', 'ab', 'an', 'auf', 'aus', 'bei', 'ein', 'her', 'hin', 'los', 'mit',
    'um', 'vor', 'weg', 'zu'];
  var germanVerbCache = Object.create(null);
  function verbStem(infinitive) {
    if (/[^e]en$/.test(infinitive) || /een$/.test(infinitive)) return infinitive.slice(0, -2);
    if (/(e[lr]n|un)$/.test(infinitive)) return infinitive.slice(0, -1);
    return null;
  }
  function vowelChanges(stem) {
    var out = [];
    [[/au/g, 'äu'], [/a(?!u)/g, 'ä'], [/o/g, 'ö'], [/e/g, 'i'], [/e/g, 'ie']].forEach(function (rule) {
      var match;
      while ((match = rule[0].exec(stem))) out.push(stem.slice(0, match.index) + rule[1] + stem.slice(match.index + match[0].length));
    });
    return out;
  }
  // Finite forms (present, imperative, weak past) of an infinitive without a separable prefix.
  function finiteForms(infinitive, add) {
    var stem = verbStem(infinitive);
    if (!stem || stem.length < 2) return;
    ['', 'e', 'st', 't', 'et', 'est', 'en', 'n', 'te', 'test', 'ten', 'tet', 'ete', 'eten'].forEach(function (ending) {
      if (ending || /[^aeiouäöü]$/.test(stem)) add(stem + ending);
    });
    vowelChanges(stem).forEach(function (changed) {
      ['st', 't', ''].forEach(function (ending) { add(changed + ending); });
    });
  }
  function participles(infinitive, add) {
    var stem = verbStem(infinitive);
    if (!stem || stem.length < 2) return;
    add('ge' + stem + 't'); add('ge' + stem + 'et'); add('ge' + infinitive);
  }
  function germanVerb(stem) {
    if (germanVerbCache[stem]) return germanVerbCache[stem];
    var verb = { forms: new Set(), prefix: '', finite: new Set() };
    if (stem.length >= 4 && (/(en|ern|eln)$/.test(stem) || stem === 'tun')) {
      var add = function (form) { verb.forms.add(form); };
      finiteForms(stem, add);
      participles(stem, add);
      var prefix = SEPARABLE.find(function (p) { return stem.indexOf(p) === 0 && stem.length - p.length >= 3; });
      var body = prefix && stem.slice(prefix.length);
      if (prefix && verbStem(body)) {
        verb.prefix = prefix;
        finiteForms(body, function (form) { verb.finite.add(form); add(prefix + form); });
        participles(body, function (form) { add(prefix + form); });
        add(prefix + 'zu' + body);
      }
    }
    germanVerbCache[stem] = verb;
    return verb;
  }
  function verbFormMatches(token, stem) {
    return germanVerb(stem).forms.has(token.toLowerCase());
  }
  // The separated prefix closes its clause: last word, or followed by punctuation or und/oder/aber/denn.
  function closesClause(text, token, next) {
    var rest = text.slice(token.index + token.text.length);
    return !next || /^\s*[.,;:!?)–—"“”»]/.test(rest) || /^(und|oder|aber|denn)$/i.test(next.text);
  }

  // Optional 6th field: other senses as [[sense, ex, exKo], ...]. Malformed rows (e.g. in an old backup) are dropped, never rendered.
  function wordSenses(word) {
    var senses = Array.isArray(word) ? word[5] : null;
    return Array.isArray(senses) ? senses.filter(function (sense) {
      return Array.isArray(sense) && sense.length === 3 && sense.every(function (field) { return typeof field === 'string' && field.trim() !== ''; });
    }) : [];
  }

  // Splits word[3] into text and blanks: each stem takes its first matching token after the previous blank.
  // Prefix entries ("Feier-") are skipped: the blank would be a whole compound, not the headword.
  function clozeExample(word, german) {
    var text = String(word[3] || '');
    var stems = exampleStems(word[0], german);
    if (!text || !stems.length || /-$/.test(String(word[0]).trim())) return null;
    var tokens = [];
    var match;
    EXAMPLE_TOKEN.lastIndex = 0;
    while ((match = EXAMPLE_TOKEN.exec(text))) tokens.push({ text: match[0], index: match.index });
    var picked = [];
    var from = 0;
    var find = function (test, start) {
      for (var k = start; k < tokens.length; k++) if (test(tokens[k])) return k;
      return -1;
    };
    for (var i = 0; i < stems.length; i++) {
      var stem = stems[i];
      var at = find(function (token) { return strictStemMatch(token.text, stem, german); }, from);
      if (at < 0 && german) at = find(function (token) { return verbFormMatches(token.text, stem); }, from);
      if (at >= 0) { picked.push(tokens[at]); from = at + 1; continue; }
      // Separated verb: finite form, then the prefix closing its clause ("fängt … an"); last such prefix wins.
      var verb = german ? germanVerb(stem) : null;
      var finite = verb && verb.prefix ? find(function (token) { return verb.finite.has(token.text.toLowerCase()); }, from) : -1;
      if (finite < 0) return null;
      var particle = -1;
      for (var k = finite + 1; k < tokens.length; k++) {
        if (tokens[k].text.toLowerCase() === verb.prefix && closesClause(text, tokens[k], tokens[k + 1])) particle = k;
      }
      if (particle < 0) return null;
      picked.push(tokens[finite], tokens[particle]);
      from = particle + 1;
    }
    var segments = [];
    var cursor = 0;
    picked.forEach(function (token) {
      if (token.index > cursor) segments.push(text.slice(cursor, token.index));
      segments.push({ blank: token.text });
      cursor = token.index + token.text.length;
    });
    if (cursor < text.length) segments.push(text.slice(cursor));
    return { segments: segments, answer: picked.map(function (token) { return token.text; }).join(' ') };
  }

  function normalizeCloze(value, german) {
    var text = String(value || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[’‘`´]/g, "'");
    return german ? text.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss') : text;
  }

  function clozeCorrect(input, answer, german) {
    return normalizeCloze(input, german) === normalizeCloze(answer, german);
  }

  // "ihr / Ihr" is spoken once: only the part before " / ". Ellipses ("entweder ... oder") stay as they are.
  function spokenText(text) {
    return String(text).split(' / ')[0];
  }

  function normalizeSearch(value, german = false) {
    var text = String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/ß/g, 'ss');
    if (german) text = text.replace(/\b(?:der|die|das)\s+/g, '');
    return text.trim().replace(/\s+/g, ' ');
  }

  // Loaded word rows are immutable; imports/restores replace the word array.
  // Cache derived text only, so repeated keystrokes do not renormalize every example.
  var searchIndexes = new WeakMap();
  function searchFields(words, german, withSenses, extraKey) {
    var cached = searchIndexes.get(words), mode = (german ? 'german' : 'default') + (withSenses ? ':' + extraKey : '');
    if (!cached || cached.length !== words.length) {
      cached = {length:words.length};
      searchIndexes.set(words, cached);
    }
    if (!cached[mode] || cached[mode].callback !== withSenses) cached[mode] = {callback: withSenses, fields: words.map(function (word) {
      return word.slice(0, 5).concat(wordSenses(word).flat(), withSenses ? withSenses(word, extraKey) : []).map(function (field) {
        return normalizeSearch(field, german);
      }).join(' ');
    })};
    return cached[mode].fields;
  }

  function searchWords(packages, query, extraFields) {
    if (!String(query || '').trim()) return [];
    // German books are cumulative (B1 contains A1 and A2), so one German word is listed once, in the first book that has it.
    var results = [], germanSeen = new Set();
    packages.forEach(function (pkg) {
      if (!Array.isArray(pkg.words)) return;
      // Imported wordbooks have no language tag; a German article in the query
      // still works there, while explicitly English books keep "die casting" intact.
      var german = /^de/i.test(pkg.lang || '') || (!pkg.lang && /^(?:der|die|das)\s/i.test(String(query).trim()));
      var terms = normalizeSearch(query, german).split(' ').filter(Boolean);
      if (!terms.length) return;
      var fields = searchFields(pkg.words, german, extraFields || null, pkg.id);
      pkg.words.forEach(function (word, index) {
        if (terms.every(function (term) { return fields[index].includes(term); })) {
          if (pkg.cefr) { var key = word[0] + " " + word[1]; if (germanSeen.has(key)) return; germanSeen.add(key); }
          results.push({pkgId:pkg.id, pkgName:pkg.name, day:Math.floor(index / 20), word:word});
        }
      });
    });
    return results;
  }

  // A richer view for Search without changing the established searchWords result shape.
  // Search rows/annotations are read-only; nothing in this index is persisted.
  var searchDetailsCache = new WeakMap();
  function normalizeSearchExact(value) {
    return String(value || '').normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
  }
  function searchMatches(packages, query, decorate) {
    var raw = normalizeSearchExact(query);
    if (!raw) return [];
    var ranked = [[],[],[],[],[],[]], cumulative = new Set();
    packages.forEach(function (pkg) {
      if (!Array.isArray(pkg.words)) return;
      if (pkg.cefr) cumulative.add(pkg.id);
      var lang = /^de/i.test(pkg.lang || '');
      var german = lang || (!pkg.lang && !/^(?:toeic|suneung|teps)$/.test(pkg.id) && /^(?:der|die|das)\s/i.test(raw));
      var norm = normalizeSearch(raw, german), terms = norm.split(' ').filter(Boolean);
      if (!terms.length) return;
      var exact = german ? raw.replace(/^(?:der|die|das)\s+/, '') : raw;
      var list = searchDetailsCache.get(pkg);
      if (!list || list.words !== pkg.words || list.length !== pkg.words.length || list.decorate !== decorate) {
        list = {words:pkg.words, length:pkg.words.length, decorate:decorate, modes:{}};
        searchDetailsCache.set(pkg, list);
      }
      var entries = list.modes[german] ||= pkg.words.map(function (word, index) {
        var meta = decorate ? decorate(word, pkg, index) || {} : {};
        var base = word.slice(1, 5);
        var reviewed = (meta.senses || []).map(function (row) { return [row[1], row[0], row[2], row[3]]; });
        var textKey = function (s) { return String(s || '').normalize('NFKC').trim().replace(/\s+/g, ' '); };
        var original = wordSenses(word).map(function (row) {
          // Only attach a reviewed POS when the same exact gloss identifies it unambiguously.
          var pos = new Set([base, ...reviewed].filter(function (r) {
            return textKey(r[0]) === textKey(row[0]) && r[1];
          }).map(function (r) { return r[1]; }));
          return [row[0], pos.size === 1 ? [...pos][0] : '', row[1], row[2]];
        });
        var head = normalizeSearch(word[0], german);
        var exactHead = normalizeSearchExact(word[0]);
        if (german) exactHead = exactHead.replace(/^(?:der|die|das)\s+/, '');
        var plurals = lang ? (meta.plurals || []).filter(function (r) {
          // Accept full forms only, never shorthand such as -, -en, or explanatory labels.
          return typeof r[0] === 'string' && /^\p{L}[\p{L}\u0300-\u036f '-]*\p{L}$|^\p{L}$/u.test(r[0]);
        }).map(function (r) {
          return {text:r[0], exact:normalizeSearchExact(r[0]), norm:normalizeSearch(r[0], true), pos:r[1], gloss:r[2]};
        }) : [];
        var rows = [base, ...reviewed, ...original].map(function (row) {
          return {gloss:row[0], pos:row[1], example:row[2], translation:row[3],
            normGloss:normalizeSearch(row[0], german),
            normEx:normalizeSearch(row[2], german), normKo:normalizeSearch(row[3], german)};
        });
        return {head:head, exactHead:exactHead, rows:rows, plurals:plurals,
          flat:[head, normalizeSearch(word[2], german), ...rows.flatMap(function (r) { return [r.normGloss, r.normEx, r.normKo]; })].join(' ')};
      });
      var includes = terms.length === 1 ? s => s.includes(norm)
        : s => terms.every(t => s.includes(t));
      pkg.words.forEach(function (word, index) {
        var e = entries[index];
        var plural = e.plurals.length && (e.plurals.find(function (p) { return p.exact === exact; }) ||
          e.plurals.find(function (p) { return p.norm === norm; }));
        if (!plural && !includes(e.flat)) return;
        var row = e.rows[0], kind = 'word', field = '', rank = 5;
        if (e.exactHead === exact) rank = 0;
        else if (plural) {
          row = {gloss:plural.gloss || row.gloss, pos:plural.pos || row.pos}; kind = 'plural'; field = plural.text;
          rank = plural.exact === exact ? 0 : 1;
        } else if (e.head === norm) rank = 1;
        else {
          var found = e.rows.find(function (r) { return r.normGloss === norm; }) ||
            e.rows.find(function (r) { return includes(r.normGloss); });
          if (found) { row = found; kind = 'gloss'; rank = 2; }
          else if ((found = e.rows.find(function (r) { return includes(r.normEx) || includes(r.normKo); }))) {
            row = found; kind = 'example';
            field = includes(row.normKo) ? 'ko' : 'source'; rank = 4;
          } else if (includes(e.head)) rank = 3;
        }
        ranked[rank].push({pkgId:pkg.id,pkgName:pkg.name,day:Math.floor(index / 20),index:index % 20,word:word,
          match:{kind:kind,field:field,gloss:row.gloss,pos:row.pos,example:row.example,translation:row.translation}});
      });
    });
    var germanSeen = new Map(), hits = [];
    for (var bucket of ranked) for (var result of bucket) {
      if (cumulative.has(result.pkgId)) {
        const [head,gloss] = result.word;
        if (!germanSeen.has(head)) germanSeen.set(head,new Set());
        const meanings = germanSeen.get(head);
        if (meanings.has(gloss)) continue;
        meanings.add(gloss);
      }
      hits.push(result);
    }
    return hits;
  }

  // Statistics derive from existing persisted records; no new backup schema is needed.
  function learningStats(state, packages, exam, mock) {
    var books = packages.map(function (pkg) {
      var loaded = Array.isArray(pkg.words), totalDays = loaded ? chunkDays(pkg.words).length : null;
      var studiedDays = loaded ? Array.from({length:totalDays}, function (_, i) { return i; }).filter(function (i) {
        return !!state.progress[pkg.id + ':' + i]?.studied;
      }).length : null;
      var seen = new Set();
      var known = loaded ? pkg.words.filter(function (word) {
        var id = learningWordId(pkg.id, word);
        if (seen.has(id)) return false;
        seen.add(id);
        return !!state.known[id];
      }).length : null;
      return {id:pkg.id, name:pkg.name, totalDays:totalDays, studiedDays:studiedDays, known:known};
    });
    var parts = Array.from({length:7}, function (_, i) { return {part:i + 1, solved:0, correct:0, accuracy:null}; });
    Object.entries(exam?.answers || {}).forEach(function (pair) {
      var match = /^p([1-7])-/.exec(pair[0]), answer = pair[1];
      if (!match || typeof answer?.correct !== 'boolean') return;
      var part = parts[Number(match[1]) - 1];
      part.solved++;
      if (answer.correct) part.correct++;
    });
    parts.forEach(function (part) { if (part.solved) part.accuracy = Math.round(part.correct / part.solved * 100); });
    // One point per test, using its latest attempt (not its best attempt).
    var latest = new Map();
    (mock?.attempts || []).forEach(function (attempt) {
      if (!latest.has(attempt.test) || latest.get(attempt.test).at <= attempt.at) latest.set(attempt.test, attempt);
    });
    var scores = Array.from(latest.values()).sort(function (a, b) { return a.test - b.test; }).map(function (attempt) {
      var lc = mockScore(attempt.lc), rc = mockScore(attempt.rc);
      return {test:attempt.test, at:attempt.at, lc:lc, rc:rc, total:lc + rc};
    });
    return {books:books, wrong:Object.keys(state.wrong).length, confused:Object.keys(state.confused || {}).length, parts:parts, scores:scores};
  }

  function dictationAnswer(word) {
    return spokenText(word[0]).trim();
  }

  // Mock test section score (5-495) from correct answers out of 100: midpoints of the approximate table in
  // docs/research/toeic-p1-p6-p7.md 4-4 (count bucket middle -> score range middle), linear between them, 5-point steps.
  var MOCK_SCALE = [[0, 5], [9.5, 35], [24.5, 87.5], [34.5, 132.5], [44.5, 180], [54.5, 230], [64.5, 282.5], [72, 327.5],
    [77, 355], [82, 385], [87, 415], [92, 447.5], [97.5, 480], [100, 495]];
  function mockScore(correct) {
    if (!Number.isInteger(correct) || correct < 0 || correct > 100) throw new RangeError('Invalid correct count');
    for (var i = 1; i < MOCK_SCALE.length; i++) {
      var a = MOCK_SCALE[i - 1], b = MOCK_SCALE[i];
      if (correct <= b[0]) return Math.round((a[1] + (b[1] - a[1]) * (correct - a[0]) / (b[0] - a[0])) / 5) * 5;
    }
  }

  // Keep types scoped to their part: e.g. LC detail and reading detail are different practice pools.
  function examBreakdown(items, answers) {
    var parts = new Map(), types = new Map();
    (items || []).filter(Boolean).forEach(function (item) {
      var q = item.q || item, part = item.part;
      var type = q.type || item.unit?.entry?.photoType || q.photoType;
      if (!Number.isInteger(part) || !type) return;
      var correct = answers[item.no] === (item.storedAnswer ?? q.answer);
      var add = function (map, key, fields) {
        if (!map.has(key)) map.set(key, Object.assign({total:0, right:0}, fields));
        var row = map.get(key); row.total++; if (correct) row.right++;
      };
      add(parts, part, {part:part}); add(types, part + ':' + type, {part:part, type:type});
    });
    var rows = function (map) { return Array.from(map.values()).map(function (row) {
      return Object.assign(row, {accuracy:Math.round(row.right / row.total * 100)});
    }).sort(function (a, b) { return a.right / a.total - b.right / b.total || b.total - a.total || a.part - b.part || (a.type || '').localeCompare(b.type || ''); }); };
    return {parts:rows(parts), types:rows(types)};
  }

  function mockWeakness(attempts, banks) {
    var groups = new Map(), included = 0;
    attempts.forEach(function (attempt) {
      var items = banks[attempt.test];
      if (!items?.length) return;
      included++;
      examBreakdown(items, attempt.answers).types.forEach(function (row) {
        var key = row.part + ':' + row.type, sum = groups.get(key) || {part:row.part, type:row.type, total:0, right:0};
        sum.total += row.total; sum.right += row.right; groups.set(key, sum);
      });
    });
    return {included:included, types:Array.from(groups.values()).map(function (row) {
      return Object.assign(row, {accuracy:Math.round(row.right / row.total * 100)});
    }).sort(function (a, b) { return a.right / a.total - b.right / b.total || b.total - a.total || a.part - b.part || a.type.localeCompare(b.type); })};
  }

  function examVoiceCast(voices, speakers) {
    var gender = function (voice) {
      var name = voice?.name || '';
      return /\b(female|zira|aria|jenny|hazel|susan|samantha|karen|libby|sonia)\b/i.test(name) ? 'W'
        : /\b(male|david|mark|guy|daniel|george|ryan)\b/i.test(name) ? 'M' : '';
    };
    var english = voices.filter(function (v) { return /^en(?:[-_]|$)/i.test(v.lang || ''); });
    var used = new Set(), cast = {}, pitches = {M:.72, W:1.35, M2:.58, W2:1.6};
    Array.from(new Set(speakers)).forEach(function (speaker) {
      var matches = english.filter(function (v) { return gender(v) === speaker[0]; });
      // Prefer distinct voices even if the device labels none of them with a gender.
      var voice = matches.find(function (v) { return !used.has(v); })
        || english.find(function (v) { return !used.has(v) && !gender(v); })
        || english.find(function (v) { return !used.has(v); }) || matches[0] || english[0];
      var natural = voice && gender(voice) === speaker[0] && !used.has(voice);
      used.add(voice);
      cast[speaker] = {voice:voice, pitch:natural ? 1 : pitches[speaker] || pitches[speaker[0]] || 1};
    });
    return cast;
  }

  function lcSentences(text) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      return Array.from(new Intl.Segmenter('en', {granularity:'sentence'}).segment(text), function (s) { return s.segment.trim(); }).filter(Boolean);
    }
    return text.split(/(?<=[.!?])\s+(?=[A-Z"“])/).filter(Boolean);
  }

  // Mock answers map question number 1-200 to a choice index.
  function validMockAnswers(answers) {
    return isRecord(answers) && Object.keys(answers).every(function (no) {
      var value = answers[no];
      return /^(?:[1-9]\d?|1\d\d|200)$/.test(no) && Number.isInteger(value) && value >= 0 && value <= 3;
    });
  }

  // {attempts:[{test, at, answers, lc, rc}], progress:{"1":{answers, section, unit, rcEndsAt}}}
  var mockTestCount = 300;

  function validMockState(value) {
    return isRecord(value) && Array.isArray(value.attempts) && isRecord(value.progress)
      && value.attempts.every(function (attempt) {
        return isRecord(attempt) && Number.isInteger(attempt.test) && attempt.test >= 1 && attempt.test <= mockTestCount && Number.isFinite(attempt.at) && attempt.at >= 0
          && validMockAnswers(attempt.answers) && [attempt.lc, attempt.rc].every(function (n) { return Number.isInteger(n) && n >= 0 && n <= 100; });
      })
      && Object.keys(value.progress).every(function (test) {
        var p = value.progress[test];
        return /^[1-9]\d*$/.test(test) && Number(test) <= mockTestCount && isRecord(p) && validMockAnswers(p.answers) && ['lc', 'rc-intro', 'rc'].includes(p.section)
          && Number.isInteger(p.unit) && p.unit >= 0 && (p.rcEndsAt === null || Number.isFinite(p.rcEndsAt));
      });
  }

  return {
    examBreakdown: examBreakdown,
    mockWeakness: mockWeakness,
    examVoiceCast: examVoiceCast,
    lcSentences: lcSentences,
    normalizeSearch: normalizeSearch,
    searchWords: searchWords,
    searchMatches: searchMatches,
    learningStats: learningStats,
    dictationAnswer: dictationAnswer,
    mockScore: mockScore,
    mockTestCount: mockTestCount,
    validMockState: validMockState,
    spokenText: spokenText,
    stemMatches: stemMatches,
    exampleStems: exampleStems,
    clozeExample: clozeExample,
    wordSenses: wordSenses,
    clozeCorrect: clozeCorrect,
    examSetStats: examSetStats,
    examAnswerTimes: examAnswerTimes,
    selectExamQuestions: selectExamQuestions,
    validExamState: validExamState,
    recordExamAnswer: recordExamAnswer,
    examStats: examStats,
    chunkDays: chunkDays,
    cardUnitKey: cardUnitKey,
    cardDeckSignature: cardDeckSignature,
    cardDraftFor: cardDraftFor,
    dayLevels: dayLevels,
    studyUnit: studyUnit,
    wordId: wordId,
    learningWordId: learningWordId,
    learningKnown: learningKnown,
    learningBooks: learningBooks,
    setLearningKnown: setLearningKnown,
    shuffle: shuffle,
    makeChoices: makeChoices,
    buildQuiz: buildQuiz,
    parseImport: parseImport,
    defaultState: defaultState,
    localDay: localDay,
    validLearningFields: validLearningFields,
    mergeState: mergeState,
    addDays: addDays,
    logActivity: logActivity,
    scheduleReview: scheduleReview,
    dueReviews: dueReviews,
    seedReviews: seedReviews,
    toggleStar: toggleStar,
    streak: streak,
    recordAnswer: recordAnswer, recordClozeAnswer: recordClozeAnswer,
    recordConfused: recordConfused,
    markKnown: markKnown,
    loadState: loadState,
    saveState: saveState
  };
}));
