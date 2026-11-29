# 모의고사 품질 수정 교차 검토

`9043f7e`와 `fix/mock-quality`의 `e55d604`를 비교했다. 변경된 11개 시험 파일에서 직접 수정된 79문항과 대본·지문·도표를 공유하는 동반 50문항을 합쳐 **129문항**을 확인했다. 파트별로 1부터 7까지 **4 / 6 / 50 / 20 / 14 / 21 / 14문항**이다.

정답과 해설을 가리고 화면에 나타나는 순서대로 먼저 풀었다. 그 뒤 표시 정답, 보기 순서, 영한 선택지·지문·대본과 해설을 대조했다. `choiceOrder`가 있는 31문항은 화면 기호로 환산했고, Part 1 사진 네 장은 검토 대상 브랜치의 작업 트리에서 직접 열었다. 아래 **24문항**에서 보강이 필요하다. 번호는 세트 내 문항 순서이며, A~D는 화면 표시 순서다.

| ID | 문제 | 구체적 수정안 |
|---|---|---|
| `m-p3-21-11` 1번 | B ‘A delivery of gravel’도 대화의 주제를 포괄한다. 운반할 자갈의 양과 출발 시각까지 다뤄 주제 질문에서 C와 구별이 약하다. | 질문을 ‘What decision are the speakers trying to make?’로 좁히고 B를 ‘When to deliver the gravel’로 바꾼다. 대화의 핵심 결정을 묻는다는 점을 한국어에도 반영한다. |
| `m-p4-21-08` 1번 | 정답 C만 ‘To …’로 화자의 발화 목적을 답하고 A·B·D는 상태나 사건을 서술해 보기 형태만으로 정답을 추측할 수 있다. | 오답도 ‘To explain that the meter room is too small’, ‘To warn that the technician will be late’, ‘To confirm that the workshop will be closed on Thursday’처럼 목적형으로 맞추고 각각 번역한다. |
| `m-p3-23-13` 2번 | 영어 화면 B가 ‘열손실 35퍼센트 이상 감축’인데 한국어 B에는 ‘20달러 미만 비용’이 표시된다. 한국어 C에 정답의 번역이 들어가 영어·한국어가 서로 다른 보기로 연결된다. | `ko.choices`의 B와 C를 서로 바꾼다. 영어 보기 순서와 정답 키 B는 유지한다. |
| `m-p5-24-03` | B ‘Except for’ 외에 C ‘Until’도 앞선 시험을 모두 통과했다는 문장으로 성립한다. 혹한 시험이 마지막 시험인지, 그 뒤 다른 시험이 있었는지 지문에 없다. | C `Until`을 `During`으로 교체한다. 시험 중 모두 통과했다는 뜻은 해당 시험에서 실패했다는 첫 문장과 모순된다고 해설한다. |
| `m-p1-25-03` | 정답 D의 ‘남자가 그릇을 들고 있다’는 접촉을 사진에서 확인하기 어렵다. 그릇과 열린 문은 보이지만, 남자의 손과 그릇이 닿는 부분은 가려져 있다. | D를 ‘A bowl is visible beside the open microwave door.’로 바꾸고 번역·대체 텍스트·해설도 보이는 그릇과 열린 문을 기준으로 맞춘다. |
| `m-p7-25-07` 3번 | 화면 C의 상차 전 확인과 화면 A의 용기 제공이 모두 본문에 나온다. 지문은 비닐용 별도 용기를 기사가 다음 방문 때 제공할 수 있다고 명시한다. | 화면 A를 ‘Provide a larger cardboard bin’으로 바꾸고 ‘더 큰 판지 수거함을 제공한다’로 번역한다. 해설에 용기 제공이 본문에 나온다는 점도 반영한다. |
| `m-p7-25-11` 2번 | 근거 지문의 ‘bins must be at the gate’가 ‘통로에 bins을’, ‘Cardboard must be flattened’가 ‘골판지는 펼쳐서’로 번역됐다. 업체명도 이메일과 질문에서 각각 ‘퀼렌 가구’, ‘퀼런 실내장식 회사’로 표현된다. | ‘오전 6시까지 수거함을 출입문 앞에 내놓아야 합니다’, ‘골판지는 납작하게 접어 재활용 수거함에 넣어야 합니다’로 옮기고, `Quillen Upholstery`의 한글 표기를 통일한다. |
| `m-p3-51-03` 2번 | 정답 D만 ‘To …’로 발화 목적을 답하고 A·B·C는 ‘He …’로 시작한다. 세 오답 모두 같은 9시를 되풀이해 대본을 듣기 전에도 정답이 드러난다. | 네 보기를 목적형으로 맞추고, 오답은 비즈니스 센터 부스 예약, 다른 객실 요청, 통화 시간 변경 등 대본 소재로 분산한다. 한국어 보기 역시 발화 목적 형식으로 맞춘다. |
| `m-p3-51-03` 3번 | 대본은 객실이 도로 쪽을 향해 차 소리가 조금 들릴 수 있다고 한다. C의 ‘busy street’와 번역 ‘번화가’는 통행량이나 상업 지구까지 단정한다. | C를 ‘It faces the street, so some traffic may be audible.’로 바꾸고 ‘길 쪽이라 차 소리가 들릴 수 있다’로 번역한다. |
| `m-p6-52-02` 4번 | 화면 C는 둘째 문단의 이름 수정 요청을 반복하며, ‘before August 9’와 ‘by August 9’의 기한도 다르다. 화면 B의 10분 일찍 도착하라는 안내도 오리엔테이션 준비와 자연스럽게 이어진다. | 화면 C를 ‘I will send you a name-card proof for approval.’로 바꾸고 이어지는 문장을 ‘Once you approve that proof, we will print the cards and place them on the table before the session.’으로 고친다. |
| `m-p1-53-06` | 화면 정답 B의 시험관 네 개는 확인된다. 그러나 대체 텍스트에 나오는 다섯 번째 시험관, 피펫, 마개 여섯 개와 쟁반이 사진에 없고, 해설도 피펫과 마개가 보인다고 한다. | 대체 텍스트는 ‘작업대의 랙에 시험관 네 개가 똑바로 놓여 있고 오른쪽에 종이 한 장이 있다’로 고친다. 해설은 네 시험관이 모두 서 있고 마개가 씌워지지 않은 모습으로 근거를 제한한다. |
| `m-p4-53-09` 1번 | 한 사람이 참석자들에게 발표하는 대본인데 영어 질문은 ‘What are the speakers choosing?’이라고 여러 화자를 전제한다. 한국어 질문의 ‘참석자들’과도 다르다. | 영어 질문을 ‘What are the meeting participants choosing?’으로 바꾼다. |
| `m-p7-53-06` 1번 | D의 ‘Station one has no workbench.’를 ‘1번 작업대에 작업대가 없기 때문이다’로 옮겨 장소와 그 안의 설비가 같은 말이 됐다. | D의 한국어 보기를 ‘1번 작업 구역에 작업대가 없기 때문이다’로 고친다. |
| `m-p7-53-06` 3번 | 본문에 안내 담당자가 ‘답했다’고만 나오는데 영어 질문은 ‘by writing’으로 서면 응답을 전제한다. 또한 ‘They can see it after the current run’은 답인 일정 연기를 직접 말한다. | 영어 질문의 `by writing`을 `by saying`으로 바꾼다. 의도 유형을 유지하려면 본문의 응답과 질문 인용을 ‘The line can keep running.’으로 바꾸고, A는 ‘The group can see the fixture later without interrupting production.’으로 맞춘다. |
| `m-p7-53-11` 4번 | 입주자가 확인한 `junk mail folder`를 ‘쓰레기 메일함’으로 옮겼다. 스팸 필터에 걸렸는지 확인했다는 원문과 달리 삭제한 편지함을 확인한 것으로 읽힌다. | 이메일 번역의 해당 문구를 ‘스팸 메일함은 이미 확인했습니다’로 고친다. |
| `m-p6-54-02` 3번 | 화면 B의 `was being published in two volumes`도 독자들의 불만이 나오던 당시의 발행 상황을 설명할 수 있다. 번역은 빈칸 앞뒤에 ‘두 권으로 나왔습니다’를 써서 이미 정답의 시제와 의미를 제시한다. | 화면 B를 `had yet to be published`로 교체하고, ‘이미 나온 판에 대한 불만’과 상충한다고 설명한다. 한국어 지문은 ‘보고서는 두 권으로 {3}.’으로 고친다. |
| `m-p6-54-04` 1번 | 화면 B를 넣으면 `In addition, To register, you will need ...`가 된다. 문장 한가운데 대문자 `To`가 들어가며 두 연결 구문을 연달아 쓰는 어색한 구조다. | `{1} you can register your tool online. To register, you will need ...`로 문장을 나눈다. 지문 번역은 ‘{1} 온라인으로 공구를 등록할 수 있습니다. 등록에 필요한 서류는 …’로 맞춘다. |
| `m-p6-54-04` 4번 | B의 등록 기한과 C의 매장 내 서면 양식 안내가 모두 앞뒤와 이어진다. 특히 C는 앞 문장의 서면 양식과 뒤 문장의 매장 방문을 모두 받는다. | 빈칸 뒤에 ‘Keep that deadline in mind if you register by mail.’을 추가해 B의 기한을 받게 한다. 보증 약관 인쇄본 안내는 그 다음에 둔다. |
| `m-p6-55-04` 3번 | 한국어 정답 B ‘적혀 있다’를 지문에 넣으면 ‘상자 수가 여전히 적혀 있다 있으니’가 되며, 배송 명세서를 주어로 한 영어 설명과 한국어 구조도 서로 다르다. | 현재 한국어 지문 ‘배송 명세서에 상자 수가 여전히 {3} 있으니’를 유지한다면 정답 번역을 ‘적혀’로 고친다. |
| `m-p1-56-04` | 정답 B는 두 사람이 상자를 어깨보다 높이 든다고 한다. 사진에서는 상자가 선반에 놓여 있고 두 사람이 양옆에 서 있다. 함께 들어 올린다는 동작과 상자 전체가 어깨보다 높다는 근거가 없다. | B를 ‘A box is resting on a shelf between two people.’로 바꾸고 대체 텍스트·번역·해설도 선반 위 상자와 사람의 위치로 통일한다. |
| `m-p2-56-07` | 화면 A ‘I printed it out this morning.’도 목록을 구하는 상대에게 인쇄본의 존재를 알려 주는 자연스러운 간접 응답이다. C만 성립한다는 해설은 드라이브 상태에 직접 답하지 않는다는 이유로 A를 제외한다. | A를 ‘The printing costs went up this month.’처럼 목록을 구하는 데 도움이 되지 않는 응답으로 교체하고 번역·해설을 맞춘다. |
| `m-p3-56-04` 2번 | 정답 C만 ‘To …’로 발화 목적을 답한다. 한국어 D ‘재무팀 involvement를 거부한다’에는 번역되지 않은 단어가 남아 있다. | 영어 오답을 ‘To ask the man to repeat the deadline’, ‘To object to the new deadline’, ‘To refuse to consult the finance team’처럼 목적형으로 맞춘다. D는 ‘재무팀에 문의하기를 거부하려고’로 옮긴다. |
| `m-p3-56-13` 1번 | 대본에서 ‘we need an English version by tomorrow’라고 말한 쪽은 의뢰자다. 고객 법무팀은 인증의 용도로 등장할 뿐 고객이 내일 필요로 한다는 일정은 제시되지 않는다. | B를 ‘They need the English version by the next day.’로 바꾸고 ‘다음 날까지 영문본이 필요하기 때문이다’로 번역한다. |
| `m-p6-56-02` 4번 | 화면 D의 용기 회수 외에 화면 B의 잠기지 않은 캐비닛에 옮기는 조치도 성립할 여지가 있다. 본문은 캐비닛이 점심실 안에 있거나 공사로 사용할 수 없다고 밝히지 않는다. | ‘The contractors need the room completely empty, including the cooler and cabinets, before work starts.’를 빈칸 앞에 넣는다. 화면 B의 장소는 `the cabinet in the lunch room`으로 특정하고, 한국어 지문과 해설을 맞춘다. |
