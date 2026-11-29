# 작업: 게시된 모의고사의 검토 지적 반영

## 읽을 것
- 검토 보고서(커밋 안 된 파일): `C:/Users/정우진/Documents/vocab_master/.git/dochi-workspaces/vocab-master-codex-1--f3a85f728c07fd9a442a187d/tree/docs/reviews/toeic-new-mock-review.md`
- 게시본: `questions/mock/mock-*.json` (origin/main 기준)

보고서는 게시 전의 두 원고(A, B)를 검토한 것이다. 게시본은 회차·ID·순서가 다를 수 있으니 문장 내용으로 대응 문항을 찾는다.

## 할 일
1. 보고서의 "치명", "높음", "중간" 지적을 하나씩 게시본과 대조해 `이미 해결 / 남아 있음 / 게시본에 없음`으로 판정한다.
2. 남아 있는 것은 고친다. 정답이 하나만 성립해야 하고, 해설·번역·음성용 대본도 함께 맞춘다.
3. Part 1 사진 문제는 `images/` 파일을 직접 열어 보고 판정한다. 이미지는 새로 만들지 말고, 사진에 맞게 보기·해설을 고친다.
4. 실제 시험·출판사 문제를 베끼지 않는다. 공개 저장소다.
5. 판정표를 `docs/reviews/quality-mock-fix.md`에 남긴다(항목, 게시본 위치, 판정, 바꾼 내용).

## 작업 방식
- 새 worktree: `git -C C:/Users/정우진/Documents/vocab_master -c core.autocrlf=false worktree add C:/Users/정우진/Documents/vm-wt/qa-mock -b fix/mock-quality origin/main` (먼저 `git fetch`). git config는 바꾸지 말고 commit 때도 `git -c core.autocrlf=false`를 쓴다.
- 수정 범위: `questions/mock/`, 위 판정표. `sw.js`와 `questions/toeic-part*.json`은 건드리지 않는다(총괄과 다른 워커 담당).
- `test/*.test.js` 전부 통과 확인.
- **worktree_integrate 금지, 공유 폴더 반영 금지, push 금지, 브랜치 커밋만.**
- 끝나면 커밋 해시, 판정 건수, 고친 문항 ID, 테스트 결과를 짧게 보고한다.
