# 작업: 파트별 연습문제 중 품질이 낮은 문항 보강

## 대상 (origin/main 기준)
1. **Part 6 보류 지문 5개 다시 설계해 추가.** 초안 `docs/questions/p6-4.json`의 001·004·007·008·010. 001·004·007·008은 현재완료 등 다른 시제도 자연스러워 정답이 둘이고, 010은 4번 빈칸 오답이 자연스럽게 이어진다. 고친 뒤 `questions/toeic-part6.json`에 p6-064~068로 추가하고 초안도 맞춘다.
2. **게시된 약한 문항 수정** (`questions/toeic-part5.json`, `toeic-part6.json`)
   - p6-059 1번, p6-061 3번, p6-062 1번: 현재완료 보기가 남아 있어 날짜 단서로만 과거형이 우세하다.
   - p6-060 4번: 오답 D가 약하다.
   - p5-443, p5-445: 오답 배제가 의미 차이에만 의존한다.
3. **작성자가 저신뢰로 표시한 문항 재검토** (`questions/toeic-part7.json`): p7-091 1번, p7-095 3번, p7-098 2번, p7-100 2번. 정답을 가리고 먼저 풀고, 애매할 때만 고친다.

## 기준
- 정답이 하나만 성립해야 한다. 오답은 문법이나 지문 근거로 분명히 틀려야 한다.
- 기존 ID, 필드 구성, 난이도, 정답 위치 분포를 유지한다. 해설과 한국어 번역도 함께 맞춘다.
- 실제 시험·출판사 문제를 베끼지 않는다. 공개 저장소다.

## 작업 방식
- 새 worktree: `git -C C:/Users/정우진/Documents/vocab_master -c core.autocrlf=false worktree add C:/Users/정우진/Documents/vm-wt/qa-practice -b fix/practice-quality origin/main` (먼저 `git fetch`). git config는 바꾸지 말고 commit 때도 `git -c core.autocrlf=false`를 쓴다.
- 수정 범위: `questions/toeic-part5~7.json`, `docs/questions/`. `sw.js`와 `questions/mock/`은 건드리지 않는다.
- `test/*.test.js` 전부 통과 확인.
- **worktree_integrate 금지, 공유 폴더 반영 금지, push 금지, 브랜치 커밋만.**
- 끝나면 커밋 해시, 바꾼 문항 ID와 이유, 테스트 결과를 짧게 보고한다.
