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

// Keep the compact layout intact, including when resizing an open statistics page.
const statsDesktop = window.matchMedia?.('(min-width: 1024px)');
statsDesktop?.addEventListener?.('change', () => {
  if (location.hash === '#/stats') render();
});

function statsCalendar(today, activity) {
  const year = Number(today.slice(0, 4));
  const offset = new Date(year, 0, 1).getDay();
  const x = index => 17 + Math.floor((index + offset) / 7) * 15;
  const cells = [], months = [];
  let active = 0, elapsed = 0;
  for (let date = new Date(year, 0, 1), i = 0; date.getFullYear() === year; date.setDate(date.getDate() + 1), i++) {
    const month = date.getMonth() + 1;
    if (date.getDate() === 1 && [1, 3, 5, 7, 9, 12].includes(month)) {
      months.push(`<text class="activity-month" x="${x(i)}" y="123">${month}월</text>`);
    }
    const day = Core.localDay(date);
    if (day > today) continue;
    elapsed++;
    const entry = activity[day];
    // New and due words are also counted in studied. Older records lack that counter.
    const count = entry ? Math.max(entry.studied || 0, entry.learned + entry.reviewed) + entry.exam : 0;
    if (count) active++;
    const level = count >= 50 ? 4 : count >= 30 ? 3 : count >= 10 ? 2 : count ? 1 : 0;
    cells.push(`<rect class="activity-${level}" x="${x(i)}" y="${date.getDay() * 15}" width="12" height="12" rx="3"><title>${day} · ${count}회</title></rect>`);
  }
  const svg = `<svg class="activity-calendar" viewBox="0 0 824 128" role="img" aria-label="${year}년 오늘까지 ${elapsed}일 중 ${active}일 학습했어요. 색이 진할수록 학습 횟수가 많아요.">
    <text y="25">월</text><text y="55">수</text><text y="85">금</text>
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

function renderStats() {
  void discoverWordbooks();
  const stats = Core.learningStats(state, packages(), examState, mockState);
  const books = `<div class="section-heading"><h2>단어장별 진행률</h2></div><p class="session-note">${escape(discoveryNotice('단어장마다 학습한 Day와 아는 단어 수예요.'))}</p>
    ${discoveryFinished && packages().some(pkg => !packageReady(pkg)) ? '<button data-action="discover-retry">다시 불러오기</button>' : ''}<div class="stats-books">${stats.books.map(book => `<section class="stats-book"><h3>${escape(book.name)}</h3>${book.totalDays === null ? '<p>저장되지 않은 단어장이에요. 연결 후 진행률을 확인해 주세요.</p>' : `${meter(book.studiedDays, book.totalDays, `${book.name} 학습 진행률`)}<p>학습한 Day ${book.studiedDays} / ${book.totalDays} · 아는 단어 ${book.known}개</p>${!book.studiedDays && !book.known ? '<small>아직 학습 기록이 없어요.</small>' : ''}`}</section>`).join('') || '<p>단어장을 가져오면 진행률을 확인할 수 있어요.</p>'}</div>`;
  const trend = stats.scores.length ? `<p class="session-note">회차별 최근 응시 기록 · 점수는 예상 환산치예요.</p><ul class="chart-legend"><li class="chart-lc">LC</li><li class="chart-rc">RC (점선)</li><li class="chart-total">합계</li></ul>${mockTrendSVG(stats.scores)}<div class="stats-table-wrap"><table class="stats-table"><caption class="sr-only">회차별 최근 점수</caption><thead><tr><th scope="col">회차</th><th scope="col">LC</th><th scope="col">RC</th><th scope="col">합계</th></tr></thead><tbody>${stats.scores.map(s => `<tr><th scope="row">${s.test}회</th><td>${s.lc}</td><td>${s.rc}</td><td>${s.total}</td></tr>`).join('')}</tbody></table></div>` : '';
  if (statsDesktop?.matches) return desktopStats(stats, books, trend);
  return `${back('#/home')}${intro('', '학습 통계', '이 기기에 저장된 학습 기록이에요')}
    <section class="stats-summary"><h2>오답노트</h2><a href="#/wrong"><strong>${stats.wrong}개</strong> ${icon('chevron-right')}</a></section>
    <section class="stats-summary"><h2>헷갈리는 단어</h2><a href="#/confused"><strong>${stats.confused}개</strong> ${icon('chevron-right')}</a></section>
    ${books}
    <div class="section-heading"><h2>연습문제 정답률</h2></div><p class="session-note">문항별 가장 최근 답을 기준으로 계산해요.</p>
    <dl class="exam-type-results">${stats.parts.map(part => `<div><dt>Part ${part.part}</dt><dd>${part.solved ? `${part.accuracy}% · ${part.correct}/${part.solved}문항` : '아직 푼 문제가 없어요'}</dd></div>`).join('')}</dl>
    <div class="section-heading"><h2>모의고사 점수 추이</h2></div>${stats.scores.length ? trend : '<p class="session-note">아직 모의고사 기록이 없어요. 응시를 마치면 점수 추이가 나타나요.</p>'}`;
}

window.addEventListener('storage', event => {
  if (!ready || location.hash !== '#/stats' || event.storageArea !== storage) return;
  if (event.key === null || mockStorageKeys.includes(event.key)) mockState = loadMockState();
  if (event.key === EXAM_KEY || event.key === null) examState = loadExamState();
  if ([null, ...mockStorageKeys, EXAM_KEY].includes(event.key)) render();
});
