# 독일어 단어장 A1–C2 품사·다의어·문법 대조

## 점검한 것과 고친 것

A1 820, A2 1,579, B1 3,620, B2 3,868, C1 4,099, C2 4,371: 누적 **18,357개 카드 위치, 고유 표제어 4,371개**. 아래 단계의 카드·문법 정보가 상위 단계에 그대로 있는지도 확인했다. 영어처럼 소문자화하거나 모든 관사를 버려서 한 카드로 합치지 않았다. 기존에 2,210개에 관사, 1,906개에 명시적 복수, 28개에 복수 전용, 53개에 해당 뜻의 단수 용법, 99개에 재귀 정보가 있었다. 이번 작업으로 이 수치 전체가 새로 생긴 게 아니다.

- 새 자료: **707개 표제어**가 학습용 보충 자료와 일치한다. A1 219 / A2 353 / B1 598 / B2 645 / C1 672 / C2 707(누적). 중복 없는 88표제어에 **93개 보충 의미와 해당 독일어 예문·한국어 번역**을 붙였다. 42표제어에는 기존 라벨에 없던 품사가 포함됐다.
- 문맥별 관계가 있는 193표제어: 유의어 65, 반의어 86, 혼동 주의 51 = **202개 방향 있는 연결**. 예를 들어 mieten / vermieten은 막연한 반의어 대신 ‘임차인인지 임대인인지’를 표시한다. schwer / schwierig는 무게가 아닌 난이도일 때만 가깝다.
- 문법이 보강된 표제어 **505개**. 명시적으로 검토한 분리/비분리 표기 303개, 대표 완료형 88개, 문형·용법(complement) 121개, 보충 설명(usage) 110개, 뜻별 수·성 구별 9개. 중복 있음. 65개 표제어에는 관련 어족을 덧붙였다. 어족 관계는 역사적 어원 단정이 아니다.
- 예: *erfahren*은 ‘알게 되다’(동사)와 ‘숙련된’(형용사). *laut*는 ‘시끄러운’ 외에 출처를 나타내는 전치사. *sieben*은 숫자 7과 ‘체로 치다’. *die Mutter*는 어머니(Mütter)와 너트(Muttern). *der Rat*의 ‘조언’은 이 뜻에서 단수; Räte는 평의회들, Ratschläge는 다른 단어인 Ratschlag의 복수. *der Stock*: 막대기는 Stöcke, 건물 높이를 수치로 나타내면 drei Stock hoch; Stockwerke는 Stockwerk의 복수.
- 관사 변화가 반드시 뜻 차이는 아니다. 자료에는 관사만 다른 동일 철자의 그룹이 26개(der/das Blog 등 지역·변형, 명사화한 인칭 형태 포함) 있다. *der See / die See*처럼 뜻도 바뀌는 경우에만 의미를 대조한다. 복수 전용 *die Eltern*의 die를 여성 단수로 돌리지 않는다. *die Band*에 *der Band*의 뜻을 자기 뜻처럼 추가하지 않는다.
- *übersetzen*: 번역은 비분리, 승객을 건너편으로 실어 나를 때는 분리. 둘 다 가능한 표제어에 단일 참/거짓 분리 라벨을 씌우지 않는다. 문형은 *sich auf etwas freuen*과 *sich über etwas freuen*, *sich etwas vorstellen* 등의 대명사·격까지 구분한다.
- 기존 카드 5필드, 단어 순서 및 ID를 바꾸지 않는 조회형 자료. 보충 뜻은 기존 퀴즈 정답에 자동으로 끼워 넣지 않는다. 앱의 원래 단어가 표제어/한국어 뜻/품사 세 필드에 모두 일치할 때 연결한다. 동철이의어나 사용자가 만든 다른 뜻의 카드에 정보가 옮겨 붙는 것을 막는다.

## 전수 대조와 선별 보강은 다른 수치

[census.tsv](census.tsv)는 **4,371행 전체**를 남긴 검토 대장이다. 외부 표제어는 대소문자를 유지하고, 단어장에 명시된 명사 관사만 조회 직전에 뗐다. 예컨대 레퍼런스의 bare *See*는 호수·바다 등 다른 관사의 뜻도 함께 센다. 복합어·약어·지역어·명사화한 형용사의 누락이 있을 수 있다. 수치가 크다고 틀린 카드라는 뜻이 아니다.

- 독일어→영어 대조 사전의 독일어 표제어와 3,938개가 일치(433개 미일치). 외부 사전의 유효 번역 연결에서 뜻 식별자가 둘 이상인 후보 2,235개. 생소한 전문어, 낡은 의미, 원래 카드에 이미 있는 뜻, 관사가 다른 동음어를 포함한다. **2,235개 누락이라는 뜻이 아니다.**
- 90개는 외부 사전에 해당 카드 라벨 이외의 품사도 있었다(9개 범주 비교). 42개에 예문을 동반한 품사를 추가. 명사를 관사 없이 부르는 감탄 표현(Mensch!, Gesundheit!)이나 용법·사전 분류가 다른 경우는 별도의 설명을 쓰거나 보류했다. 형용사의 평범한 부사적 쓰임, 등장 빈도가 낮은 옛말, 철자가 같은 분사를 일괄 추가하지 않았다. 모든 뜻에 원어민 감수가 완료된 상태가 아니다.
- 관사 있는 2,210개 중 복수 전용 28개는 별도 처리. 나머지 2,182개를 별도 명사 굴절 자료와 대조했다. 같은 관사에서 복수형 집합이 완전히 달랐던 5개(그중 Grad, Gramm, Kilogramm, Pfund의 **수량 단위와 일반 복수**를 혼동하지 않음), 일부 변형만 다른 3개, 외부 자료에만 복수 후보 116개(물질명·고유명·다른 뜻의 복수를 자동 추가하지 않음), 명사형·성 추가 검토 후보 13개, 외부 표제어 미일치 74개, 외부 자료에 비교할 복수 미표기 4개. 1,967개는 이 비교에서 불일치 없음 또는 비교 대상 복수 없음. 기존의 ‘자료에 복수형 미표기’는 ‘복수가 불가능함’으로 변경하지 않았다.
- [summary.json](summary.json)은 수치 재생성용. **기계 전수 점검**과 **선별한 검증 예시·교정**을 구분하며, 전체 사전의 모든 다의어가 출판 수준으로 검증됐다는 주장은 하지 않는다.

## 출처·재현

1. [WikDict](https://www.wikdict.com/page/about), Karl Bartel / [DBnary](https://kaiko.getalp.org/about-dbnary/) / [Wiktionary contributors](https://de.wiktionary.org). [독일어→영어 SQLite, 2026-11판](https://download.wikdict.com/dictionaries/sqlite/2_2026-11/de-en.sqlite3), SHA-256 `f5851d2f49cf4be6b4526ab4f909cee030598f566f0b34a9cbf4990fd9d2d60b`. `is_good=1`인 번역 레코드의 사전 뜻 식별자(중복 제거) 및 품사를 대조했다. 사전 정의·번역문 자체는 배포하지 않는다.
2. [German Nouns](https://github.com/gambolputty/german-nouns/tree/da71a2bc519b952b28c9b0b80971cff6efb508f6), gambolputty와 기여자 / 독일어 Wiktionary 기여자. [고정 버전 CSV](https://raw.githubusercontent.com/gambolputty/german-nouns/da71a2bc519b952b28c9b0b80971cff6efb508f6/german_nouns/nouns.csv), SHA-256 `7b34ca76bb753fa5d3d2b683ecc987824ae874b375ac999a797074fafba2768e`. 명사 표제어·성·주격 복수 일치 여부만 대조했다.
3. 두 대조 자료와 이를 가공한 **census.tsv, summary.json**은 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). 변경 사항: 패키지 표제어 대상으로 필터, 앱의 한국어 품사 범주로 대응, 관사·복수 대조 상태·집계 추출. 원본 DB 또는 원문 예문은 포함하지 않는다. 이 안내가 전체 저장소 라이선스를 바꾸지는 않는다.
4. [IDS grammis: 명사의 성·수·격](https://grammis.ids-mannheim.de/systematische-grammatik/273), [격이 바뀌는 전치사](https://grammis.ids-mannheim.de/progr%40mm/6858), [분리 동사](https://grammis.ids-mannheim.de/progr%40mm/6922), [A1/A2 전치사 보어](https://grammis.ids-mannheim.de/VmP-Listen).
5. Duden 사전 개별 확인: [Rat](https://www.duden.de/rechtschreibung/Rat), [Fasching](https://www.duden.de/rechtschreibung/Fasching), [Stock: 층](https://www.duden.de/rechtschreibung/Stock_Etage)과 [막대기](https://www.duden.de/rechtschreibung/Stock_Stab), [Steuer: 세금](https://www.duden.de/rechtschreibung/Steuer_Abgabe)과 [조종 장치](https://www.duden.de/rechtschreibung/Steuer_Lenkung), [Band: 음악 그룹](https://www.duden.de/rechtschreibung/Band_Musikergruppe)·[책](https://www.duden.de/rechtschreibung/Band_Buch)·[띠](https://www.duden.de/rechtschreibung/Band_Gewebestreifen), [übersetzen: 번역](https://www.duden.de/rechtschreibung/uebersetzen_uebersetzt)과 [건너편으로 나르기](https://www.duden.de/rechtschreibung/uebersetzen_uebergesetzt). 학습 예문과 한국어 설명은 사전 정의나 예문을 그대로 옮기지 않고 별도 작성했다.

    python3 scripts/audit-german-lexicon.py /path/to/de-en.sqlite3 /path/to/nouns.csv /tmp/de-audit
    diff -u docs/reviews/german-lexicon/census.tsv /tmp/de-audit/census.tsv
    diff -u docs/reviews/german-lexicon/summary.json /tmp/de-audit/summary.json
    node --test test/german-lexicon.test.js

오프라인 테스트는 6개 패키지를 직접 순회하고 분리·비분리·뜻별 복수·재귀·언어 구분과 브라우저 전역 API를 확인한다. 이 자체는 실기기에서 발음, 화면, 접근성을 검증했다는 뜻이 아니다.
