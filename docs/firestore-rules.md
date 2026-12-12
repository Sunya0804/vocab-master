# Firestore 동기화 규칙 적용
1. 총괄 담당자는 사용자 승인을 받은 뒤 Firebase 콘솔에서 `vocab-master-pwa`의 Firestore Database → 규칙 탭을 엽니다.
2. 현재 규칙을 복사해 보관하고 저장소 최상위 [firestore.rules](../firestore.rules) 전체를 편집기에 붙여 넣습니다. 기존 `firebase/` 폴더의 규칙은 사용하지 않습니다.
3. 규칙 시뮬레이터에서 본인 문서와 `parts` 읽기는 허용되고 다른 사용자와 비로그인 요청은 거부되는지 확인합니다.
4. 변경 내용을 검토한 뒤 [Firebase 안내](https://firebase.google.com/docs/firestore/security/get-started)에 따라 게시하고, 승인된 테스트 계정으로 동기화를 확인합니다.
