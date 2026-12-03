# 파트별 연습문제 검토 P

| 파일 | 문항 수 | critical | high |
|---|---:|---:|---:|
| toeic-part5.json | 50 | 1 | 1 |
| toeic-part1.json | 0 | 0 | 0 |
| 합계 | 50 | 1 | 1 |

기준은 `final-all2`의 `4d9ac6f`이다. 표시 정답·번역·해설을 가리고 풀었고, Part 1은 원본 사진을 직접 확인했다. 발견 사항의 등급은 `audit3-measure.md`와 `pass5.md`의 기준을 적용했다.

| ID | 등급 | 문제 | 고친 내용 |
|---|---|---|---|
| p5-029 | high | 해설은 원급 complex를 최상급 형용사라고 불렀다. | complex는 형용사 원급이며 most complex가 최상급이라는 점을 설명했다. |
| p5-040 | critical | (C) intentionally도 ‘의도적으로 그 직원들용으로 마련됐다’는 뜻으로 성립한다. be 뒤의 for구 자체가 대상을 나타내는 보어다. | (C)를 intends로 교체하고 이 문맥에 필요한 수동 표현을 설명했다. |

## 판단이 덜 확실한 문항

- `p5-045`의 continuously는 remain을 ‘여전히 존재하다’로 읽을 때 성립할 여지가 있다. 문장이 서비스의 지속 상태를 기술하고 이 용법에는 continuously와 기간 표현을 함께 쓰는 것이 부자연스러워 (C)를 유지했다.

## 묶음별 검증

| 검토 범위 | questions.test.js | exam-p167.test.js |
|---|---|---|
| p5-001–p5-050 | 통과 | 통과 |
