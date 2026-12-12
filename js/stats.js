/* Statistics read existing word, practice and mock records without loading question banks. */
'use strict';
function mockTrendSVG(scores) {
  const x = i => scores.length === 1 ? 320 : 48 + i * 556 / (scores.length - 1);
  const y = score => 224 - score / 990 * 192;
  const lines = [['lc', 'LC'], ['rc', 'RC'], ['total', '합계']];
  return `<svg class="stats-chart" viewBox="0 0 640 268" role="img" aria-labelledby="trend-title trend-desc"><title id="trend-title">회차별 모의고사 점수</title><desc id="trend-desc">회차별 가장 최근 응시의 LC, RC, 합계 점수예요. 정확한 수치는 아래 표에서 확인할 수 있어요.</desc>
    ${[0, 495, 990].map(score => `<line x1="48" x2="604" y1="${y(score)}" y2="${y(score)}" class="chart-grid"/><text x="40" y="${y(score) + 4}" text-anchor="end">${score}</text>`).join('')}
    ${lines.map(([key]) => `<g class="chart-${key}"><polyline points="${scores.map((s, i) => `${x(i)},${y(s[key])}`).join(' ')}" fill="none" stroke-width="3"${key === 'rc' ? ' stroke-dasharray="7 4"' : ''}/>${scores.map((s, i) => `<circle cx="${x(i)}" cy="${y(s[key])}" r="4"><title>${s.test}회 ${key.toUpperCase()} ${s[key]}점</title></circle>`).join('')}</g>`).join('')}
    ${scores.map((s, i) => `<text x="${x(i)}" y="248" text-anchor="middle">${s.test}</text>`).join('')}</svg>`;
}

const statsDesktop = window.matchMedia?.('(min-width:1280px), (min-width:1024px) and (min-height:1100px)');
const statsPhone = window.matchMedia?.('(max-width:599px)');
for (const layout of [statsDesktop, statsPhone]) {
  layout?.addEventListener?.('change', () => {
    if (location.hash === '#/stats') render();
  });
}

const statsPeriods = {week:'이번 주', month:'이번 달', year:'올해'};
let statsPeriod = 'year';
window.addEventListener('change', event => {
  const input = event.target;
  if (location.hash !== '#/stats' || input.name !== 'stats-period' || !Object.hasOwn(statsPeriods, input.value)) return;
  statsPeriod = input.value;
  render();
  main.querySelector('input[name="stats-period"]:checked')?.focus({preventScroll:true});
});

function activityCount(entry) {
  // New and due words are also counted in studied. Older records lack that counter.
  return entry ? Math.max(entry.studied || 0, entry.learned + entry.reviewed) + entry.exam : 0;
}

// Desktop shows a calendar year. Compact charts end today and group seven days per column.
function statsCalendar(today, activity, weeks = 0, since = '') {
  const year = Number(today.slice(0, 4));
  const phone = weeks === 16;
  const size = phone ? 14 : weeks ? 10 : 12;
  const pitch = phone ? 18 : weeks ? 12 : 15;
  const width = weeks ? (weeks - 1) * pitch + size : 824;
  const height = weeks ? 6 * pitch + size : 128;
  const first = weeks ? Core.addDays(today, 1 - weeks * 7) : year + '-01-01';
  const offset = weeks ? 0 : new Date(year, 0, 1).getDay();
  const cells = [], months = [];
  let active = 0, elapsed = 0;
  for (let i = 0; i < (weeks ? weeks * 7 : 366); i++) {
    const day = Core.addDays(first, i);
    const x = (weeks ? 0 : 17) + Math.floor((i + offset) / 7) * pitch;
    const y = ((i + offset) % 7) * pitch;
    const month = Number(day.slice(5, 7));
    if (!weeks && day.endsWith('-01') && [1, 3, 5, 7, 9, 12].includes(month) && day.startsWith(String(year))) {
      months.push(`<text class="activity-month" x="${x}" y="123">${month}월</text>`);
    }
    if (day > today) continue;
    const count = activityCount(activity[day]);
    elapsed++;
    if (count) active++;
    const level = count >= 50 ? 4 : count >= 30 ? 3 : count >= 10 ? 2 : count ? 1 : 0;
    cells.push(`<rect class="activity-${level}"${day < since ? ' opacity="0.25"' : ''} x="${x}" y="${y}" width="${size}" height="${size}" rx="${size === 10 ? 2 : 3}"><title>${day} · ${count}회</title></rect>`);
  }
  const period = weeks ? `최근 ${weeks}주` : `${year}년 오늘까지`;
  const svg = `<svg class="activity-calendar" viewBox="0 0 ${width} ${height}" role="img" aria-label="${period} ${elapsed}일 중 ${active}일 학습했어요. 색이 진할수록 학습 횟수가 많아요.">
    ${weeks ? '' : '<text y="25">월</text><text y="55">수</text><text y="85">금</text>'}
    ${months.join('')}${cells.join('')}</svg>`;
  return {active, elapsed, svg};
}

function statsParts(parts) {
  const labels = ['', '사진', '응답', '대화', '담화', '문법', '빈칸', '독해'];
  const weakest = parts.filter(p => p.solved && p.correct < p.solved)
    .sort((a, b) => a.correct / a.solved - b.correct / b.solved)[0];
  return `<section class="stats-panel stats-parts">
    <h2>파트별 정답률</h2>
    <dl>${parts.map(p => `<div${p.solved && p.accuracy < 70 ? ' class="stats-weak"' : ''}>
      <dt>Part ${p.part} ${labels[p.part]}</dt>
      <dd title="${p.solved ? `${p.correct}/${p.solved}문항` : '미응시'}">${meter(p.correct, p.solved, '', true)}
        <span class="sr-only">${p.solved ? `${p.correct}/${p.solved}문항` : '미응시'}</span>
        <strong>${p.solved ? p.accuracy + '%' : '—'}</strong></dd>
    </div>`).join('')}</dl>
    <p>${weakest ? `가장 약한 파트는 Part ${weakest.part} ${labels[weakest.part]}예요. <a href="#/exam/${weakest.part}/set">Part ${weakest.part} 연습하기</a>` : '문항별 최근 답을 기준으로 계산해요.'}</p>
  </section>`;
}

function statsScores(recent) {
  const latest = recent[0];
  const position = score => (score - 10) / 980 * 100;
  const ticks = [10, 600, 700, 800, 900, 990];
  return `<section class="stats-panel stats-scores">
    <h2>점수 구간</h2>
    ${!latest ? '<p>아직 모의고사 기록이 없어요. 응시를 마치면 점수 추이가 나타나요.</p>' : `
      <div class="score-scale" aria-hidden="true">
        ${ticks.slice(1).map((score, i) => `<i style="flex:${score - ticks[i]}"></i>`).join('')}
        <b style="left:${position(latest.total)}%">${latest.total}</b>
        ${ticks.map(score => `<span style="left:${position(score)}%">${score}</span>`).join('')}
      </div>
      <ul aria-label="회차별 예상 환산 점수">${recent.slice(0, 3).map(s => `<li>모의고사 ${s.test}회 <span>${s.total}${s === latest ? ` <span>LC ${s.lc} · RC ${s.rc}</span>` : ''}</span></li>`).join('')}</ul>`}
  </section>`;
}

function desktopStats(stats, books, trend) {
  const now = new Date(), today = Core.localDay(now);
  const calendar = statsCalendar(today, state.activity);
  const streak = Core.streak(state.activity, today).count;
  const known = Object.values(state.known).filter(Boolean).length;
  const solved = stats.parts.reduce((sum, p) => sum + p.solved, 0);
  const correct = stats.parts.reduce((sum, p) => sum + p.correct, 0);
  const recent = [...stats.scores].sort((a, b) => b.at - a.at);
  const latest = recent[0];
  const delta = recent.length > 1 ? latest.total - recent[1].total : null;
  const scoreNote = delta === null ? '예상 환산 점수' : `지난 회보다 ${delta > 0 ? '+' : ''}${delta}`;
  const date = now.toLocaleDateString('ko-KR', {year:'numeric', month:'long', day:'numeric'});
  return `<div class="stats-desktop">
    <header>${intro('', '학습 통계', date + ' 기준')}
      <div class="stats-links">
        <a href="#/home" aria-label="단어장으로" title="단어장으로">${icon('arrow-left')}</a>
        <a href="#/wrong" aria-label="오답노트 ${stats.wrong}개">오답 <strong>${stats.wrong}</strong></a>
        <a href="#/confused" aria-label="헷갈리는 단어 ${stats.confused}개">헷갈림 <strong>${stats.confused}</strong></a>
      </div>
    </header>
    <dl class="stats-metrics">
      <div><dt>외운 단어</dt><dd>${known.toLocaleString('ko-KR')}<small>전체 단어장 기준</small></dd></div>
      <div><dt>학습한 날</dt><dd>${calendar.active}<span> / ${calendar.elapsed}일</span><small>${streak ? `연속 ${streak}일째` : '오늘 학습을 시작해 보세요'}</small></dd></div>
      <div><dt>문제 정답률</dt><dd>${solved ? Math.round(correct / solved * 100) + '%' : '—'}<small>${solved ? `${solved}문항 중 ${correct}문항 정답` : '아직 푼 문제가 없어요'}</small></dd></div>
      <div><dt>모의고사 최근 점수</dt><dd>${latest ? latest.total : '—'}<small>${latest ? `${latest.test}회 · ${scoreNote}` : '아직 응시 기록이 없어요'}</small></dd></div>
    </dl>
    <section class="stats-panel stats-activity">
      <header><div><h2>하루 학습 기록</h2><p>올해 단어 학습과 문제 풀이 횟수예요.</p></div>
        <div class="activity-legend">적게 ${['0회', '1~9회', '10~29회', '30~49회', '50회 이상'].map((range, i) => `<i class="activity-${i}" title="${range}"></i>`).join('')} 많이</div>
      </header>
      ${calendar.svg}
    </section>
    <div class="stats-breakdown">${statsParts(stats.parts)}${statsScores(recent)}</div>
    ${latest ? `<details class="stats-panel"><summary>모의고사 점수 추이와 전체 기록</summary>${trend}</details>` : ''}
    <section class="stats-progress">${books}</section>
  </div>`;
}

function mobileStats(stats, books, trend) {
  const now = new Date(), today = Core.localDay(now);
  const phone = statsPhone?.matches;
  const start = statsPeriod === 'week' ? Core.addDays(today, -((now.getDay() + 6) % 7))
    : statsPeriod === 'month' ? today.slice(0, 8) + '01' : today.slice(0, 4) + '-01-01';
  const inPeriod = record => {
    const date = Core.localDay(record.at);
    return date >= start && date <= today;
  };
  // Only the latest answer per question survives. Keep undated known flags cumulative.
  const answers = Object.fromEntries(Object.entries(examState.answers).filter(([, answer]) => inPeriod(answer)));
  const attempts = mockState.attempts.filter(inPeriod);
  const {parts, scores} = Core.learningStats(state, [], {answers}, {attempts});
  const solved = parts.reduce((sum, p) => sum + p.solved, 0);
  const correct = parts.reduce((sum, p) => sum + p.correct, 0);
  const [latest, previous] = scores.sort((a, b) => b.at - a.at);
  const delta = previous && latest.total - previous.total;
  const note = previous ? `지난 회보다 ${delta > 0 ? '+' : ''}${delta}` : '예상 환산 점수';
  const known = Object.values(state.known).filter(Boolean).length;
  const elapsed = 1 + (Date.parse(today) - Date.parse(start)) / 86400000;
  const active = Object.entries(state.activity).filter(([day, entry]) => day >= start && day <= today && activityCount(entry)).length;
  const streak = Core.streak(state.activity, today).count;
  const date = now.toLocaleDateString('ko-KR', {year:phone ? undefined : 'numeric', month:'long', day:'numeric'});
  const calendar = statsCalendar(today, state.activity, phone ? 16 : 52, statsPeriod === 'year' ? '' : start);
  const months = Array.from({length:6}, (_, i) => {
    const day = Core.addDays(today, -Math.round((5 - i) * (52 * 7 - 1) / 5));
    return `<span>${Number(day.slice(5, 7))}월</span>`;
  }).join('');
  return `<div class="stats-mobile">
    <div class="stats-overview">
    <header class="stats-top">
      <div>${phone ? `<a href="#/home" aria-label="단어장으로">${icon('chevron-right')}</a>` : ''}
        <h1>학습 통계</h1><p>${date} 기준</p>
      </div>
      <div class="stats-period" role="radiogroup" aria-label="기간">
        ${Object.entries(statsPeriods).map(([key, label]) => `<label><input type="radio" name="stats-period" value="${key}" ${key === statsPeriod ? 'checked' : ''}><span>${label}</span></label>`).join('')}
      </div>
    </header>
    <dl class="stats-metrics" aria-live="polite">
      <div><dt>외운 단어</dt><dd>${known.toLocaleString('ko-KR')}<small>전체 단어장 누적</small></dd></div>
      <div><dt>학습한 날</dt><dd>${active}<span> / ${elapsed}${phone ? '' : '일'}</span><small>${streak ? `연속 ${streak}일째` : '오늘 시작해 보세요'}</small></dd></div>
      <div><dt>문제 정답률</dt><dd>${solved ? Math.round(correct / solved * 100) + '%' : '—'}<small>${solved ? `${solved}문항 중 ${correct}문항 정답` : '푼 문제가 없어요'}</small></dd></div>
      <div><dt>모의고사 최근${phone ? '' : ' 점수'}</dt><dd>${latest ? latest.total : '—'}<small>${latest ? (phone ? '' : latest.test + '회 · ') + note : '응시 기록이 없어요'}</small></dd></div>
    </dl>
    <section class="stats-panel stats-activity">
      <header><div><h2>${phone ? '최근 16주 학습 기록' : '하루 학습 기록'}</h2>
        ${phone ? '' : '<p>최근 52주 단어 학습과 문제 풀이 횟수예요.</p>'}</div>
        <div class="activity-legend">적게 ${phone ? '→' : [0,1,2,3,4].map(n => `<i class="activity-${n}"></i>`).join('')} 많이</div>
      </header>
      ${calendar.svg}
      ${phone ? '' : `<div class="activity-months">${months}</div>`}
    </section>
    ${statsParts(parts)}
    </div>
    <div class="stats-more">
      <div class="stats-shortcuts"><a href="#/wrong">오답노트 ${stats.wrong}개 ${icon('chevron-right')}</a>
        <a href="#/confused">헷갈리는 단어 ${stats.confused}개 ${icon('chevron-right')}</a></div>
      <section class="stats-progress">${books}</section>
      <section class="stats-panel"><h2>모의고사 점수 추이</h2>${trend || '<p class="session-note">아직 모의고사 기록이 없어요. 응시를 마치면 점수 추이가 나타나요.</p>'}</section>
    </div>
  </div>`;
}

function statsLevels(pkg) {
  const names = Core.dayLevels(pkg);
  if (!names.some(Boolean)) return '<small>레벨 구분이 없는 단어장이에요.</small>';
  // Match the Day grouping on the home screen, including mixed CEFR Days.
  const levels = new Map(), seen = new Set();
  Core.chunkDays(pkg.words).forEach((words, index) => {
    const name = names[index] || '기타';
    if (!levels.has(name)) levels.set(name, {total:0, studied:0, known:0});
    const level = levels.get(name);
    level.total++;
    if (state.progress[`${pkg.id}:${index}`]?.studied) level.studied++;
    for (const word of words) {
      const id = Core.learningWordId(pkg.id, word);
      if (state.known[id] && !seen.has(id)) {
        seen.add(id);
        level.known++;
      }
    }
  });
  return `<table class="stats-levels"><caption>레벨별 진행</caption>
    <thead><tr><th scope="col">레벨</th><th scope="col">학습한 Day</th><th scope="col">아는 단어</th></tr></thead>
    <tbody>${Array.from(levels, ([name, level]) => `<tr><th scope="row">${escape(name)}</th>
      <td>${level.studied} / ${level.total}</td><td>${level.known}개</td></tr>`).join('')}</tbody>
  </table>`;
}

function statsBook(book, pkg) {
  const title = `<h4>${escape(book.name)}</h4>`;
  if (book.totalDays === null) {
    return `<section class="stats-book">${title}<p>${discoveryFinished ? '저장되지 않은 단어장이에요. 연결 후 진행률을 확인해 주세요.' : '단어장을 불러오고 있어요.'}</p></section>`;
  }
  return `<section class="stats-book">${title}
    ${meter(book.studiedDays, book.totalDays, `${book.name} 학습 진행률`)}
    <p>학습한 Day ${book.studiedDays} / ${book.totalDays} · 아는 단어 ${book.known}개</p>
    ${!book.studiedDays && !book.known ? '<small>아직 학습 기록이 없어요.</small>' : ''}
    <details class="stats-level-fold"${book.studiedDays || book.known ? ' open' : ''}><summary>레벨별 진행</summary>${statsLevels(pkg)}</details>
  </section>`;
}

function statsBooks(books, list) {
  const groups = {영어:[], 독일어:[]};
  books.forEach((book, index) => {
    const pkg = list[index];
    const language = pkg.lang?.startsWith('de') ? '독일어' : '영어';
    groups[language].push(statsBook(book, pkg));
  });
  return Object.entries(groups).map(([language, cards]) => `<section class="stats-language">
    <h3>${language}</h3>
    ${cards.length ? `<div class="stats-books">${cards.join('')}</div>` : `<p class="session-note">아직 ${language} 단어장이 없어요.</p>`}
  </section>`).join('');
}

function renderStats() {
  void discoverWordbooks();
  const list = packages();
  const stats = Core.learningStats(state, list, examState, mockState);
  const books = `<div class="section-heading"><h2>단어장별 진행률</h2></div><p class="session-note">${escape(discoveryNotice('단어장마다 학습한 Day와 아는 단어 수예요.'))}</p>
    ${discoveryFinished && list.some(pkg => !packageReady(pkg)) ? '<button data-action="discover-retry">다시 불러오기</button>' : ''}
    ${statsBooks(stats.books, list)}`;
  const trend = stats.scores.length ? `<p class="session-note">회차별 최근 응시 기록 · 점수는 예상 환산치예요.</p><ul class="chart-legend"><li class="chart-lc">LC</li><li class="chart-rc">RC (점선)</li><li class="chart-total">합계</li></ul>${mockTrendSVG(stats.scores)}<div class="stats-table-wrap"><table class="stats-table"><caption class="sr-only">회차별 최근 점수</caption><thead><tr><th scope="col">회차</th><th scope="col">LC</th><th scope="col">RC</th><th scope="col">합계</th></tr></thead><tbody>${stats.scores.map(s => `<tr><th scope="row">${s.test}회</th><td>${s.lc}</td><td>${s.rc}</td><td>${s.total}</td></tr>`).join('')}</tbody></table></div>` : '';
  if (statsDesktop?.matches) return desktopStats(stats, books, trend);
  return mobileStats(stats, books, trend);
}

window.addEventListener('storage', event => {
  if (!ready || location.hash !== '#/stats' || event.storageArea !== storage) return;
  if (event.key === null || mockStorageKeys.includes(event.key)) mockState = loadMockState();
  if (event.key === EXAM_KEY || event.key === null) examState = loadExamState();
  if ([null, ...mockStorageKeys, EXAM_KEY].includes(event.key)) render();
});
