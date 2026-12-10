/* Original Korean study notes. This is a sense-indexed teaching aid, not an etymology
 * dictionary. Only explicit, reviewed links are used; never guess from spelling.
 * Format and coverage: docs/word-relations.md. No network or storage access. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VocabRelations = api;
})(globalThis, function () {
  'use strict';

  // First item is the family's reference form, not a claim about historical origin.
  // Each item = headword:part of speech:display gloss|additional accepted card gloss.
  const familiesEn = `
succeed:동:성공하다 / success:명:성공|성과 / successful:형:성공적인|성공한 / successfully:부:성공적으로
succession:명:연속|계승 / successive:형:연속적인|연이은 / successively:부:잇따라|연속적으로
advise:동:조언하다|충고하다 / advice:명:조언|충고 / adviser:명:조언자|고문 / advisory:형:자문의|권고하는
affect:동:영향을 미치다|영향을 주다 / affected:형:영향을 받은
effect:명:효과|영향 / effective:형:효과적인|효과가 있는 / effectively:부:효과적으로 / effectiveness:명:효과|유효성
efficient:형:효율적인|능률적인 / efficiency:명:효율|효율성|능률 / efficiently:부:효율적으로
produce:동:생산하다 / production:명:생산|제작 / product:명:제품|생산물|산물 / productive:형:생산적인 / productivity:명:생산성 / producer:명:생산자
employ:동:고용하다 / employer:명:고용주|사용자 / employee:명:직원|종업원|피고용인 / employment:명:고용|취업 / unemployed:형:실직한|실업 상태의 / unemployment:명:실업
apply:동:신청하다|지원하다 / application:명:신청|신청서|지원서 / applicant:명:지원자|신청자
accept:동:받아들이다|수락하다 / acceptance:명:수락|수용 / acceptable:형:받아들일 수 있는|용인할 수 있는
access:명:접근|접근권 / accessible:형:접근할 수 있는|이용 가능한 / accessibility:명:접근성
achieve:동:성취하다|달성하다 / achievement:명:성취|업적|성취도 / achievable:형:달성 가능한
act:동:행동하다 / action:명:행동|조치 / active:형:활동적인|능동적인 / activity:명:활동 / actively:부:적극적으로|활발하게
adapt:동:적응하다|적응시키다 / adaptation:명:적응 / adaptable:형:적응력이 있는|적응할 수 있는
adopt:동:채택하다|입양하다 / adoption:명:채택|입양 / adoptive:형:입양한|입양의
add:동:더하다|추가하다 / addition:명:추가|덧셈 / additional:형:추가의|추가적인 / additionally:부:추가로|게다가
advertise:동:광고하다 / advertisement:명:광고|광고물 / advertising:명:광고|광고 활동 / advertiser:명:광고주
agree:동:동의하다 / agreement:명:동의|합의|협정 / disagreement:명:의견 차이|불일치
allow:동:허락하다|허용하다 / allowance:명:허용량|수당|용돈 / allowable:형:허용되는
analyze:동:분석하다 / analysis:명:분석 / analyst:명:분석가 / analytical:형:분석적인
appear:동:나타나다 / appearance:명:출현|등장|외모 / disappear:동:사라지다 / disappearance:명:실종|소멸
appoint:동:임명하다|지명하다 / appointment:명:임명|약속 / appointee:명:피임명자|임명된 사람
approve:동:승인하다|찬성하다 / approval:명:승인|찬성 / disapprove:동:찬성하지 않다|반대하다
arrive:동:도착하다 / arrival:명:도착|도착자
assist:동:돕다|도와주다 / assistance:명:도움|지원 / assistant:명:조수|보조원
attend:동:참석하다|출석하다 / attendance:명:출석|참석 / attendee:명:참석자
attract:동:끌다|끌어당기다 / attraction:명:매력|명소|인력 / attractive:형:매력적인
avoid:동:피하다|회피하다 / avoidance:명:회피 / avoidable:형:피할 수 있는 / unavoidable:형:피할 수 없는|불가피한
available:형:이용 가능한|구할 수 있는|시간이 있는|사용 가능한 / availability:명:이용 가능 여부|이용 가능성|이용 가능함 / unavailable:형:이용할 수 없는|구할 수 없는
benefit:명:혜택|이익|편익 / beneficial:형:유익한|이로운 / beneficiary:명:수혜자
build:동:짓다|건설하다 / building:명:건물|건축물 / builder:명:건축업자
calculate:동:계산하다 / calculation:명:계산 / calculator:명:계산기
care:명:돌봄|주의 / careful:형:주의 깊은|조심하는 / carefully:부:조심스럽게|주의 깊게 / careless:형:부주의한 / carelessly:부:부주의하게
celebrate:동:축하하다|기념하다 / celebration:명:축하|기념행사
choose:동:고르다|선택하다 / choice:명:선택|선택권
collect:동:모으다|수집하다 / collection:명:수집|수집품 / collector:명:수집가
communicate:동:의사소통하다|전달하다 / communication:명:의사소통|통신
compare:동:비교하다 / comparison:명:비교 / comparable:형:비교할 만한|필적하는 / comparative:형:비교의|상대적인
compete:동:경쟁하다 / competition:명:경쟁|대회 / competitive:형:경쟁적인|경쟁력 있는 / competitor:명:경쟁자|경쟁업체
complain:동:불평하다|항의하다 / complaint:명:불평|불만|항의
complete:동:완료하다|완성하다 / completion:명:완료|완성 / completely:부:완전히
concentrate:동:집중하다 / concentration:명:집중|농도
conclude:동:결론을 내리다|끝내다 / conclusion:명:결론|종결 / conclusive:형:결정적인
confirm:동:확인하다|확정하다 / confirmation:명:확인|확정|확인서
connect:동:연결하다|~을 연결하다 / connection:명:연결|관련|연관 / disconnect:동:연결을 끊다|분리하다
consider:동:고려하다|숙고하다 / consideration:명:고려|배려 / considerate:형:사려 깊은|배려하는 / considerable:형:상당한|많은
construct:동:건설하다|구성하다 / construction:명:건설|공사|구성 / constructive:형:건설적인
consume:동:소비하다|소모하다 / consumer:명:소비자 / consumption:명:소비|소비량
contain:동:포함하다|담고 있다 / container:명:용기|컨테이너 / containment:명:봉쇄|억제
contribute:동:기여하다|기부하다 / contribution:명:기여|기부|기부금 / contributor:명:기고자|기여자
convenient:형:편리한|간편한 / convenience:명:편리|편리함|편의 / inconvenient:형:불편한 / inconvenience:명:불편
create:동:창조하다|만들다 / creation:명:창조|창작물 / creative:형:창의적인|창조적인 / creativity:명:창의성|창의력 / creator:명:창작자|창조자
decide:동:결정하다 / decision:명:결정|판단 / decisive:형:결정적인|결단력 있는 / indecisive:형:우유부단한
deliver:동:배달하다|전달하다 / delivery:명:배달|배송|전달
depend:동:의존하다|의지하다 / dependent:형:의존하는|의존적인 / dependence:명:의존 / independent:형:독립적인|독립한 / independence:명:독립|자립
describe:동:묘사하다|설명하다|말로 설명하다 / description:명:묘사|설명 / descriptive:형:묘사하는|서술적인
design:동:설계하다|디자인하다 / designer:명:설계자|디자이너
develop:동:개발하다|발전하다 / development:명:개발|발전|성장 / developer:명:개발자 / developing:형:개발도상의|발전하는
differ:동:다르다 / difference:명:차이|차이점 / different:형:다른|서로 다른 / differently:부:다르게
direct:동:지시하다|감독하다 / direction:명:방향|지시 / director:명:감독|이사
discover:동:발견하다 / discovery:명:발견|발견물
discuss:동:논의하다|토론하다 / discussion:명:논의|토론
distribute:동:분배하다|배포하다|유통하다 / distribution:명:분배|배포|유통 / distributor:명:유통업자|배급업자
educate:동:교육하다|가르치다 / education:명:교육 / educational:형:교육의|교육적인 / educator:명:교육자
encourage:동:격려하다|장려하다 / encouragement:명:격려|장려 / encouraging:형:고무적인|격려하는
enjoy:동:즐기다 / enjoyable:형:즐거운|재미있는 / enjoyment:명:즐거움
enter:동:들어가다|입장하다 / entrance:명:입구|입장 / entry:명:입장|진입
equip:동:갖추다|장비를 갖추다 / equipment:명:장비|설비
evaluate:동:평가하다 / evaluation:명:평가 / evaluator:명:평가자
examine:동:검사하다|조사하다 / examination:명:검사|시험 / examiner:명:검사관|시험관
excite:동:흥분시키다 / excitement:명:흥분|신남 / excited:형:신이 난|흥분한 / exciting:형:흥미진진한|신나는
exist:동:존재하다 / existence:명:존재 / existing:형:기존의|현존하는
expand:동:확장하다|팽창하다 / expansion:명:확장|팽창
expect:동:기대하다|예상하다 / expectation:명:기대|예상 / unexpected:형:뜻밖의|예상치 못한
expense:명:비용|경비 / expensive:형:비싼 / inexpensive:형:비싸지 않은|저렴한
explain:동:설명하다 / explanation:명:설명|해명 / explanatory:형:설명의|설명하는
explore:동:탐구하다|탐험하다 / exploration:명:탐구|탐험 / explorer:명:탐험가
express:동:표현하다 / expression:명:표현|표정 / expressive:형:표현력이 풍부한
fail:동:실패하다 / failure:명:실패|고장
familiar:형:익숙한|친숙한 / familiarity:명:친숙함|익숙함 / unfamiliar:형:익숙하지 않은|낯선
favor:명:호의|부탁 / favorable:형:호의적인|유리한 / unfavorable:형:불리한|비호의적인
finance:명:재정|금융 / financial:형:재정의|재정적인|금융의 / financially:부:재정적으로
flexible:형:유연한|융통성 있는 / flexibility:명:유연성|융통성 / inflexible:형:융통성 없는|유연하지 않은
grow:동:자라다|성장하다 / growth:명:성장|증가|발전 / growing:형:증가하는|성장하는
happy:형:행복한|기쁜 / happiness:명:행복 / happily:부:행복하게 / unhappy:형:불행한
harm:명:해|피해|손해 / harmful:형:해로운|유해한 / harmless:형:해롭지 않은|무해한
help:동:돕다|도와주다 / helpful:형:도움이 되는|유용한 / helpless:형:무력한|속수무책인 / helper:명:조력자|도우미
hope:명:희망|기대 / hopeful:형:희망에 찬|희망적인 / hopeless:형:가망이 없는|절망적인
identify:동:식별하다|확인하다 / identification:명:식별|신분 증명 / identifiable:형:식별할 수 있는
imagine:동:상상하다 / imagination:명:상상|상상력 / imaginary:형:상상의|가상의 / imaginative:형:상상력이 풍부한|창의적인
import:동:수입하다 / importer:명:수입업자 / imported:형:수입한|수입된
important:형:중요한 / importance:명:중요성 / importantly:부:중요하게|중요한 점은
impress:동:감명을 주다|깊은 인상을 주다 / impression:명:인상|감명 / impressive:형:인상적인|감명 깊은
improve:동:개선하다|향상시키다|나아지다 / improvement:명:개선|향상
inform:동:알리다|통지하다 / information:명:정보|자료 / informative:형:유익한|정보를 제공하는
injure:동:다치게 하다|부상을 입히다 / injury:명:부상|상해 / injured:형:다친|부상당한
inspect:동:검사하다|점검하다 / inspection:명:검사|점검 / inspector:명:검사관|감독관
instruct:동:가르치다|지시하다 / instruction:명:지시|지도|교육 / instructor:명:강사|지도자
interest:명:관심|흥미 / interested:형:관심 있는|흥미를 느끼는 / interesting:형:흥미로운|재미있는
introduce:동:소개하다|도입하다 / introduction:명:소개|도입 / introductory:형:입문의|도입의
invent:동:발명하다 / invention:명:발명|발명품 / inventor:명:발명가
invest:동:투자하다 / investment:명:투자|투자금 / investor:명:투자자
invite:동:초대하다|초청하다 / invitation:명:초대|초대장 / invited:형:초대받은
know:동:알다 / knowledge:명:지식|앎|학식 / knowledgeable:형:아는 것이 많은|박식한 / known:형:알려진
learn:동:배우다|학습하다 / learner:명:학습자 / learning:명:학습
locate:동:위치를 찾다|위치시키다 / location:명:위치|장소 / located:형:위치한
manage:동:관리하다|경영하다 / management:명:관리|경영|경영진 / manager:명:관리자|경영자 / manageable:형:관리할 수 있는|다룰 수 있는
measure:동:측정하다|재다 / measurement:명:측정|측정값 / measurable:형:측정 가능한
motivate:동:동기를 부여하다 / motivation:명:동기|동기 부여 / motivated:형:의욕이 있는|동기 부여된
move:동:움직이다|이동하다 / movement:명:움직임|이동 / movable:형:이동 가능한|움직일 수 있는
nature:명:자연|본성 / natural:형:자연의|자연스러운|천연의 / naturally:부:자연스럽게
necessary:형:필요한|필수적인 / necessity:명:필요성|필수품 / unnecessary:형:불필요한
negotiate:동:협상하다|교섭하다 / negotiation:명:협상|교섭 / negotiator:명:협상가
observe:동:관찰하다 / observation:명:관찰|관측 / observer:명:관찰자|참관인
occupy:동:차지하다|점유하다 / occupation:명:점유|점령 / occupant:명:점유자|거주자
operate:동:작동하다|운영하다|조작하다 / operation:명:작동|운영|수술 / operator:명:조작자|운영자
organize:동:조직하다|정리하다 / organization:명:조직|단체 / organizer:명:주최자|조직자
participate:동:참가하다|참여하다 / participation:명:참가|참여 / participant:명:참가자|참여자
pay:동:지불하다|내다 / payment:명:지불|지급|납부 / payable:형:지불해야 하는|지불할 수 있는
perceive:동:인지하다|인식하다 / perception:명:인지|인식|지각
perform:동:수행하다|공연하다 / performance:명:수행|공연|성과 / performer:명:공연자|연주자
permit:동:허락하다|허용하다 / permission:명:허락|허가 / permissible:형:허용되는
persuade:동:설득하다 / persuasion:명:설득 / persuasive:형:설득력 있는
plan:동:계획하다 / planner:명:기획자|계획자 / planning:명:계획|기획
popular:형:인기 있는 / popularity:명:인기 / unpopular:형:인기 없는
possible:형:가능한 / possibility:명:가능성 / impossible:형:불가능한 / possibly:부:아마|혹시
predict:동:예측하다|예상하다 / prediction:명:예측|예상 / predictable:형:예측 가능한|예측할 수 있는
prefer:동:더 좋아하다|선호하다 / preference:명:선호|선호도 / preferable:형:더 바람직한|더 나은
prepare:동:준비하다|대비하다 / preparation:명:준비|대비 / prepared:형:준비된
present:동:발표하다|제시하다 / presentation:명:발표|설명회 / presenter:명:발표자|진행자
prevent:동:막다|예방하다|방지하다 / prevention:명:예방|방지 / preventive:형:예방의|예방하는
protect:동:보호하다 / protection:명:보호 / protective:형:보호하는|보호용의
provide:동:제공하다|공급하다 / provider:명:제공자|공급자 / provision:명:제공|공급
qualify:동:자격을 얻다|자격을 주다 / qualification:명:자격|자격 요건 / qualified:형:자격을 갖춘|자격이 있는
read:동:읽다 / reading:명:독서|읽기 / reader:명:독자|판독기 / readable:형:읽기 쉬운|읽을 수 있는
real:형:실제의|진짜의 / reality:명:현실|실재 / realistic:형:현실적인
receive:동:받다|수령하다 / receiver:명:수신자|수신기 / receipt:명:수령|영수증
recommend:동:추천하다|권하다 / recommendation:명:추천|권고
recruit:동:모집하다|채용하다 / recruitment:명:모집|채용 / recruiter:명:채용 담당자
reduce:동:줄이다|감소시키다 / reduction:명:감소|축소|인하
refer:동:언급하다|참조하다 / reference:명:언급|참고|참조
register:동:등록하다 / registration:명:등록|접수
relate:동:관련시키다|관련이 있다 / relation:명:관계|관련 / related:형:관련된|관계있는 / relationship:명:관계
rely:동:의지하다|의존하다 / reliable:형:믿을 만한|신뢰할 수 있는 / reliability:명:신뢰성
require:동:요구하다|필요로 하다 / requirement:명:요구 사항|요건|필요조건 / required:형:필수의|필요한
reserve:동:예약하다|따로 두다 / reservation:명:예약 / reserved:형:예약된
resist:동:저항하다|견디다 / resistance:명:저항|저항력 / resistant:형:저항하는|내성이 있는
respond:동:응답하다|대응하다|반응하다 / response:명:응답|대응|반응 / responsive:형:반응이 빠른|즉각 반응하는
responsible:형:책임이 있는|책임감 있는|책임 있는 / responsibility:명:책임|의무 / irresponsible:형:무책임한
retire:동:은퇴하다|퇴직하다 / retirement:명:은퇴|퇴직 / retired:형:은퇴한
safe:형:안전한 / safety:명:안전 / safely:부:안전하게 / unsafe:형:위험한|안전하지 않은
satisfy:동:만족시키다 / satisfaction:명:만족|만족감 / satisfied:형:만족한 / satisfactory:형:만족스러운
select:동:선택하다|고르다 / selection:명:선택|선발 / selective:형:선택적인|선별적인
sell:동:팔다|판매하다 / sale:명:판매|매각 / seller:명:판매자
serve:동:봉사하다|서비스를 제공하다 / service:명:서비스|봉사 / server:명:서버|서빙하는 사람
sign:동:서명하다 / signature:명:서명|자필 서명
significant:형:중요한|상당한|의미 있는 / significance:명:중요성|의의 / significantly:부:상당히|크게
solve:동:풀다|해결하다 / solution:명:해결책|해답|해결 / solvable:형:해결할 수 있는
speak:동:말하다|이야기하다 / speaker:명:화자|연사|발표자
strong:형:강한|튼튼한 / strength:명:힘|강점 / strengthen:동:강화하다|강하게 하다
study:동:공부하다|연구하다 / studies:명:학업
suggest:동:제안하다|암시하다 / suggestion:명:제안|암시
support:동:지지하다|지원하다|떠받치다 / supporter:명:지지자|후원자 / supportive:형:지지하는|지원하는
teach:동:가르치다 / teacher:명:교사|선생님 / teaching:명:교육|가르침
think:동:생각하다 / thought:명:생각|사고 / thinker:명:사상가|생각하는 사람 / thoughtful:형:사려 깊은
train:동:훈련하다|훈련시키다 / training:명:훈련|연수 / trainer:명:훈련자|트레이너
translate:동:번역하다 / translation:명:번역|번역문 / translator:명:번역가|번역자
understand:동:이해하다 / understanding:명:이해 / understandable:형:이해할 수 있는 / misunderstand:동:오해하다 / misunderstanding:명:오해
use:동:사용하다|쓰다 / useful:형:유용한|쓸모 있는 / useless:형:쓸모없는|무용한 / usage:명:사용|용법 / user:명:사용자
vary:동:달라지다|다양하다 / variation:명:변화|변형|변동 / variety:명:다양성|종류 / various:형:다양한|여러 가지의 / variable:형:변하기 쉬운|가변적인
visit:동:방문하다|찾아가다 / visitor:명:방문객|방문자
volunteer:동:자원하다|자원봉사하다 / voluntary:형:자발적인|자원하는 / voluntarily:부:자발적으로
weak:형:약한 / weakness:명:약점|허약함 / weaken:동:약화시키다|약해지다
write:동:쓰다|작성하다 / writer:명:작가|필자 / writing:명:글쓰기|글
`;
  const familiesDe = `
abfahren:동:출발하다 / die Abfahrt:명:출발|출발 시각
ankommen:동:도착하다 / die Ankunft:명:도착
anfangen:동:시작하다 / der Anfang:명:시작
anmelden:동:등록하다|신청하다 / die Anmeldung:명:등록|신청
abmelden:동:등록을 취소하다|해지하다 / die Abmeldung:명:등록 취소|해지
anbieten:동:제공하다|제안하다 / das Angebot:명:제안|할인 상품
anrufen:동:전화하다|전화를 걸다 / der Anruf:명:전화|전화 통화
antworten:동:답하다|대답하다 / die Antwort:명:대답|답변
arbeiten:동:일하다 / die Arbeit:명:일|직업 / arbeitslos:형:실업 상태인|실직한
ausbilden:동:교육하다|직업 교육을 하다 / die Ausbildung:명:직업 교육|교육
bezahlen:동:지불하다|계산하다 / die Bezahlung:명:지불|보수
bestellen:동:주문하다 / die Bestellung:명:주문|주문품
besuchen:동:방문하다|다니다 / der Besuch:명:방문 / der Besucher:명:방문객|남자 방문객
bewerben:동:지원하다 / die Bewerbung:명:지원|입사 지원|지원서
danken:동:감사하다 / der Dank:명:감사 / dankbar:형:감사하는|고마워하는
drucken:동:인쇄하다 / der Drucker:명:프린터|인쇄기
einladen:동:초대하다 / die Einladung:명:초대|초대장
einkaufen:동:장보다|쇼핑하다|구입하다 / der Einkauf:명:구매|장보기|쇼핑
entscheiden:동:결정하다 / die Entscheidung:명:결정
erklären:동:설명하다 / die Erklärung:명:설명|해명
erlauben:동:허락하다|허용하다 / die Erlaubnis:명:허락|허가
essen:동:먹다 / das Essen:명:음식|식사
fahren:동:타고 가다|운전하다|차로 가다 / die Fahrt:명:이동|차로 가는 길|운행 / der Fahrer:명:운전자|남자 운전사
fragen:동:묻다|질문하다 / die Frage:명:질문|문제
freuen:동:기쁘게 하다 / die Freude:명:기쁨|즐거움
freundlich:형:친절한|상냥한 / die Freundlichkeit:명:친절|친절함 / unfreundlich:형:불친절한
gesund:형:건강한 / die Gesundheit:명:건강 / ungesund:형:건강에 해로운|건강하지 않은
helfen:동:돕다|도와주다 / die Hilfe:명:도움|도움말 / hilfreich:형:도움이 되는|유익한
hoffen:동:바라다|희망하다 / die Hoffnung:명:희망|기대
kaufen:동:사다|구매하다 / der Kauf:명:구매|구입 / der Käufer:명:구매자|구매자 남성
krank:형:아픈|병든 / die Krankheit:명:질병|병
leben:동:살다|생활하다 / das Leben:명:생명|삶|생활
lehren:동:가르치다 / der Lehrer:명:교사|남자 교사 / die Lehrerin:명:여자 교사|여교사
lesen:동:읽다 / der Leser:명:독자|남자 독자
lösen:동:풀다|해결하다 / die Lösung:명:해결책|해답|해결
öffnen:동:열다 / die Öffnung:명:개방|열기|구멍
prüfen:동:검사하다|확인하다|시험하다 / die Prüfung:명:시험|검사
reisen:동:여행하다 / die Reise:명:여행
reservieren:동:예약하다 / die Reservierung:명:예약
sauber:형:깨끗한 / die Sauberkeit:명:청결|깨끗함
spielen:동:놀다|게임을 하다|연주하다 / das Spiel:명:놀이|경기|게임
sprechen:동:말하다|이야기하다 / die Sprache:명:언어
studieren:동:대학에서 공부하다|전공하다 / das Studium:명:대학 공부|대학 학업|전공
teilnehmen:동:참가하다|참여하다 / die Teilnahme:명:참가|참여
verkaufen:동:팔다|판매하다 / der Verkauf:명:판매 / der Verkäufer:명:판매원|남자 판매원
verstehen:동:이해하다 / das Verständnis:명:이해|이해심
wählen:동:선택하다|선출하다 / die Wahl:명:선택|선거
wohnen:동:거주하다|살다 / die Wohnung:명:집|주택|아파트
wünschen:동:바라다|원하다 / der Wunsch:명:소망|바람
zahlen:동:지불하다 / die Zahlung:명:지불|결제
`;

  // Additional reference entries for sense-specific synonym, antonym and contrast pairs.
  const extraEn = `
consecutive:형:연속적인|연달아 이어지는|연속된 / unsuccessful:형:성공하지 못한|실패한
buy:동:사다|구매하다 / purchase:동:구매하다|구매(하다)|사다
begin:동:시작하다 / start:동:시작하다 / finish:동:끝내다|완료하다 / end:동:끝나다|끝내다
decline:동:거절하다|사양하다 / refuse:동:거절하다|거부하다 / reject:동:거부하다|거절하다
increase:동:증가하다|늘어나다|증가시키다 / decrease:동:감소하다|줄다|감소시키다 / rise:동:오르다|상승하다 / raise:동:올리다|들어 올리다 / fall:동:떨어지다|내려가다
rapid:형:빠른|신속한 / fast:형:빠른
accurate:형:정확한 / inaccurate:형:부정확한
early:형:이른|일찍의 / late:형:늦은 / private:형:사적인|비공개의|민간의 / public:형:공적인|공공의|공개의
essential:형:필수적인|꼭 필요한 / optional:형:선택적인|선택 사항인
easy:형:쉬운 / difficult:형:어려운 / hard:형:어려운
full:형:가득 찬|가득한 / empty:형:빈|텅 빈
large:형:큰|커다란 / big:형:큰|커다란 / small:형:작은
cheap:형:값싼|싼|저렴한 / costly:형:비싼|비용이 많이 드는
frequent:형:빈번한|잦은 / rare:형:드문|희귀한
forbid:동:금지하다 / prohibit:동:금지하다
combine:동:결합하다|합치다 / separate:동:분리하다|나누다
remember:동:기억하다 / forget:동:잊다|잊어버리다 / depart:동:출발하다|떠나다 / departure:명:출발
borrow:동:빌리다 / lend:동:빌려주다|빌려 주다
inside:부:안에|안쪽에 / outside:부:밖에|바깥에 / upstairs:부:위층에|위층으로 / downstairs:부:아래층에|아래층으로
lose:동:잃다|잃어버리다 / loose:형:헐거운|느슨한
desert:명:사막 / dessert:명:후식|디저트
personal:형:개인의|개인적인 / personnel:명:인사과|직원|인원
economic:형:경제의|경제와 관련된|경제적인 / economical:형:절약하는|경제적인|알뜰한
historic:형:역사적으로 중요한|역사적인 / historical:형:역사의|역사적인|역사에 관한
sensible:형:분별 있는|현명한|합리적인 / sensitive:형:민감한|예민한
complement:동:보완하다|보충하다 / compliment:동:칭찬하다
stationary:형:움직이지 않는|정지한|정지된 / stationery:명:문구류|문방구|사무용품
principal:명:교장|원금 / principle:명:원칙|원리
later:부:나중에|후에 / lately:부:최근에|요즘
beside:전:~ 옆에|옆에|~의 옆에 / besides:전:~ 외에도|~ 이외에|~ 외에
price:명:가격|값 / prize:명:상|상품|상금
except:전:~을 제외하고|~을 제외한|~ 외에는
assure:동:장담하다|확신시키다|안심시키다 / ensure:동:보장하다|확실하게 하다 / insure:동:보험에 들다|보험에 가입하다
emigrate:동:이민을 가다|이주해 나가다 / immigrate:동:이민을 오다|이주해 오다
conscious:형:의식하고 있는|의식이 있는|의식하는 / conscientious:형:양심적인|성실한
precede:동:앞서다|선행하다 / proceed:동:계속하다|진행하다
cite:동:인용하다 / site:명:장소|현장|부지 / sight:명:시야|광경|시력
quiet:형:조용한 / quite:부:꽤|상당히|아주 / through:전:~을 통과하여|~을 통해|~을 통하여 / thorough:형:철저한|빈틈없는
acquire:동:얻다|습득하다 / obtain:동:얻다|획득하다
aid:동:돕다|원조하다
limit:동:제한하다 / restrict:동:제한하다|한정하다 / fix:동:고치다|수리하다 / repair:동:수리하다|고치다
chance:명:기회 / opportunity:명:기회 / fee:명:요금|수수료 / fare:명:운임|교통 요금
error:명:오류|실수 / mistake:명:실수|잘못 / task:명:과제|업무|일 / assignment:명:과제|임무
drawback:명:단점|결점 / advantage:명:장점|이점|유리한 점 / disadvantage:명:단점|불리한 점
scarce:형:부족한|희소한 / abundant:형:풍부한 / temporary:형:임시의|일시적인 / permanent:형:영구적인|영구의
mandatory:형:의무적인|필수의 / compulsory:형:의무적인|강제적인 / prior:형:이전의|사전의 / previous:형:이전의|앞의
career:명:경력|직업 / carrier:명:운송 회사|운반인|운반체|운송업체
complimentary:형:무료의|칭찬하는 / complementary:형:상호 보완적인|보완적인
imply:동:암시하다|넌지시 비치다 / infer:동:추론하다|추측하다
eligible:형:자격이 있는|적격인 / illegible:형:읽기 어려운|판독할 수 없는
client:명:고객|의뢰인 / customer:명:고객|손님 / custom:명:관습|풍습 / customs:명:세관|관세
`;
  const extraDe = `
beginnen:동:시작하다 / aufhören:동:그만두다|끝내다|멈추다
spät:형:늦은 / früh:형:이른 / schnell:형:빠른 / langsam:형:느린
teuer:형:비싼 / billig:형:싼|값싼|저렴한
heiß:형:뜨거운|더운 / kalt:형:차가운|추운
lang:형:긴 / kurz:형:짧은 / richtig:형:올바른|맞는|옳은 / falsch:형:틀린|잘못된
oft:부:자주 / häufig:부:자주|빈번히 / selten:부:드물게|좀처럼 ~하지 않는
laut:형:시끄러운|소리가 큰 / leise:형:조용한|소리가 작은
leicht:형:쉬운|가벼운 / schwer:형:어려운|무거운
lernen:동:배우다|공부하다 / kennen:동:알고 지내다|알다 / wissen:동:알다|알고 있다
bekommen:동:받다|얻다 / werden:동:되다|~이 되다
liegen:동:누워 있다|놓여 있다 / legen:동:눕히다|놓다 / stehen:동:서 있다 / stellen:동:세우다|놓다
drücken:동:누르다 / das Gift:명:독|독약 / das Geschenk:명:선물
der See:명:호수 / die See:명:바다 / das Meer:명:바다
`;
  // Each line is an explicit comparison, with an optional usage boundary.
  const pairsEn = {
    synonyms: `
success / achievement ; 목표를 이뤘다는 뜻에서 비슷해요. achievement는 이뤄 낸 성과 하나도 가리켜요.
successive / consecutive ; 중간에 끊김 없이 이어질 때 써요: three successive days = three consecutive days.
buy / purchase ; 물건을 산다는 뜻이에요. purchase가 더 격식 있어요.
begin / start ; 어떤 일을 시작한다는 뜻에서 비슷해요.
finish / end ; 일을 끝내는 문맥에서 비슷해요.
choose / select ; 둘 다 여럿 중 하나를 골라요. select는 기준을 두고 고르는 느낌이에요.
refuse / decline ; 제안을 거절할 때 decline이 더 정중하게 들려요.
refuse / reject ; 제안이나 요청을 받아들이지 않는다는 뜻이에요.
assist / help / aid ; 누군가를 도울 때 써요. help가 일상에서 가장 자연스러워요.
permit / allow ; 어떤 행동을 허용한다는 뜻이에요.
forbid / prohibit ; 규칙이 어떤 행동을 금지할 때 써요.
large / big ; 물리적 크기를 나타낼 때 비슷해요.
fast / rapid ; 속도가 빠르다는 뜻에서 비슷해요.
cheap / inexpensive ; 값이 싸다는 뜻이에요. inexpensive는 품질이 낮다는 인상을 덜 줘요.
costly / expensive ; 값이 비싸다는 뜻에서 비슷해요.
difficult / hard ; 하기 어렵다는 뜻에서 비슷해요.
essential / necessary ; 꼭 필요하다는 뜻이에요.
mandatory / compulsory ; 규정상 반드시 해야 한다는 뜻이에요.
prior / previous ; 지금 또는 기준 시점보다 앞선 것을 가리켜요.
acquire / obtain ; 무언가를 얻는다는 뜻에서 비슷해요.
limit / restrict ; 허용되는 범위를 제한한다는 뜻이에요.
fix / repair ; 물건의 고장을 수리할 때 비슷해요.
chance / opportunity ; 무언가를 할 수 있는 기회를 뜻할 때 비슷해요.
error / mistake ; 판단이나 계산이 틀린 경우를 말해요.
task / assignment ; 맡아서 해야 할 일이라는 뜻에서 비슷해요.
drawback / disadvantage ; 어떤 선택의 불리한 점을 가리켜요.
client / customer ; 서비스를 구매하는 사람을 가리킬 수 있어요. client는 지속적인 전문 서비스 관계에 자주 쓰여요.
`,
    antonyms: `
success / failure
successful / unsuccessful
succeed / fail
available / unavailable
allow / forbid
accept / reject
appear / disappear
arrive / depart
arrival / departure
careful / careless
convenient / inconvenient
convenience / inconvenience
dependent / independent
dependence / independence
possible / impossible
familiar / unfamiliar
favorable / unfavorable
flexible / inflexible
happy / unhappy
harmful / harmless
hopeful / hopeless
necessary / unnecessary
responsible / irresponsible
safe / unsafe
strong / weak
useful / useless
accurate / inaccurate
early / late
public / private ; 공개 여부를 말할 때의 대비예요.
easy / difficult
full / empty
large / small
expensive / inexpensive
frequent / rare
combine / separate
remember / forget
inside / outside
upstairs / downstairs
increase / decrease
rise / fall
cheap / expensive
mandatory / optional
temporary / permanent
scarce / abundant
advantage / disadvantage
buy / sell ; 거래에서 대금을 내고 사는 쪽과 물건을 파는 쪽이에요.
`,
    confusables: `
success / successive ; success는 성공이라는 결과예요(a success). successive는 '잇따른'이라는 형용사예요(successive wins = 연이은 승리).
successful / successive ; a successful year는 성공적인 한 해, two successive years는 연속된 두 해예요.
succession / success ; in succession은 '잇달아'예요. with success는 '성공적으로'예요.
succeed / successive ; succeed in doing은 '~하는 데 성공하다', successive + 명사는 '연이은 ~'예요.
advice / advise ; advice는 셀 수 없는 명사, advise는 동사예요: give advice / advise a client.
affect / effect ; 보통 affect는 영향을 주는 동사, effect는 그 결과인 영향·효과를 뜻하는 명사예요.
effective / efficient ; effective는 목표한 효과를 내는지, efficient는 시간·자원을 덜 쓰는지에 초점을 둬요.
employer / employee ; 채용 공고를 내고 임금을 주는 쪽은 employer, 고용되어 일하는 사람은 employee예요.
adapt / adopt ; adapt to a change는 변화에 적응하다, adopt a policy는 정책을 채택하다예요.
considerate / considerable ; a considerate person은 사려 깊은 사람, a considerable sum은 상당한 액수예요.
interested / interesting ; 관심을 느끼는 사람은 interested, 관심을 일으키는 대상은 interesting이에요.
excited / exciting ; I was excited는 내가 신이 났다는 말이고, an exciting match는 신나는 경기예요.
imaginary / imaginative ; imaginary는 실제로 존재하지 않는 것, imaginative는 상상력이 풍부한 사람·작품에 써요.
rise / raise ; Prices rise처럼 rise는 목적어 없이, raise prices처럼 raise는 올리는 대상을 붙여요.
borrow / lend ; 빌려 오는 쪽은 borrow A from B, 빌려주는 쪽은 lend A to B예요.
lose / loose ; lose는 잃는 행동, loose는 꽉 조이지 않은 상태예요.
desert / dessert ; desert는 사막, s가 둘인 dessert는 식사 뒤의 후식이에요.
personal / personnel ; personal information은 개인정보, personnel records는 직원 인사 기록이에요.
economic / economical ; economic policy는 경제 정책, an economical car는 유지비를 아끼는 차예요.
historic / historical ; a historic decision은 역사에 남을 결정, historical records는 과거의 기록이에요.
sensible / sensitive ; a sensible choice는 분별 있는 선택, sensitive skin은 민감한 피부예요.
complement / compliment ; complement는 모자란 부분을 보완하고, compliment는 잘한 점을 칭찬해요.
complementary / complimentary ; complementary services는 서로 보완하는 서비스, complimentary tickets는 무료 초대권이에요.
stationary / stationery ; remain stationary는 움직이지 않고 있고, office stationery는 사무용 문구예요.
principal / principle ; the school principal은 교장, a basic principle은 기본 원칙이에요.
later / lately ; See you later는 나중에 보자, Have you been busy lately?는 최근에 바빴냐는 말이에요.
beside / besides ; beside the chair는 의자 옆에, besides coffee는 커피 외에도라는 뜻이에요.
price / prize ; pay a price는 값을 지불하고, win a prize는 상을 타요.
accept / except ; accept an offer는 제안을 받아들이고, except Sunday는 일요일을 제외해요.
assure / ensure / insure ; assure a client는 고객을 안심시키고, ensure safety는 안전을 보장하고, insure a car는 차를 보험에 들어요.
emigrate / immigrate ; emigrate from은 떠나는 나라, immigrate to는 정착하는 나라에 초점을 둬요.
conscious / conscientious ; conscious of risk는 위험을 의식하는 것, a conscientious worker는 성실한 직원이에요.
precede / proceed ; A precedes B는 A가 B보다 앞선다는 뜻이고, proceed with a plan은 계획을 계속 진행한다는 뜻이에요.
cite / site / sight ; 발음이 같아요. cite a source는 출처를 인용하고, a building site는 건설 현장, lose sight는 시야에서 놓친다는 뜻이에요.
quiet / quite ; a quiet room은 조용한 방, quite good은 꽤 좋다는 뜻이에요.
through / thorough ; through the tunnel은 터널을 통과해서, a thorough check는 철저한 점검이에요.
fee / fare ; a registration fee는 등록 수수료, a bus fare는 버스 운임이에요.
career / carrier ; career는 사람의 경력, carrier는 물건·사람을 운송하는 회사나 운반체예요.
imply / infer ; 말하는 사람이 넌지시 내비치면 imply, 듣는 사람이 단서로 추론하면 infer예요.
eligible / illegible ; eligible for a refund는 환불 자격이 있고, illegible handwriting은 알아보기 힘든 글씨예요.
customer / custom / customs ; customer는 손님, a local custom은 지역 풍습, go through customs는 세관을 통과한다는 뜻이에요.
`
  };
  const pairsDe = {
    synonyms: `
anfangen / beginnen ; 둘 다 시작하다예요. 현재형에서 anfangen은 분리돼요: Ich fange an. / Ich beginne.
die See / das Meer ; 바다를 뜻할 때의 유의어예요. 호수는 남성 명사 der See예요.
oft / häufig ; 둘 다 자주라는 뜻이에요.
`,
    antonyms: `
abfahren / ankommen
die Abfahrt / die Ankunft
anmelden / abmelden
anfangen / aufhören
freundlich / unfreundlich
früh / spät
schnell / langsam
teuer / billig
heiß / kalt
lang / kurz
richtig / falsch
laut / leise
leicht / schwer ; 무게(가벼운/무거운)와 난이도(쉬운/어려운)를 비교할 수 있어요.
gesund / krank ; 사람이 건강한지 아픈지를 말할 때 비교해요.
oft / selten
kaufen / verkaufen
`,
    confusables: `
lernen / studieren ; lernen은 전반적인 배움, studieren은 주로 대학에서 전공하며 공부하는 것이에요.
lernen / lehren ; 배우는 사람은 lernen, 가르치는 사람은 lehren을 써요.
kennen / wissen ; kennen은 사람이나 장소에 익숙함, wissen은 사실이나 답을 안다는 뜻으로 많이 써요.
liegen / legen ; Das Buch liegt da는 책이 놓여 있는 상태, Ich lege es dorthin은 책을 가져다 놓는 동작이에요.
stehen / stellen ; Die Flasche steht da는 서 있는 상태, Ich stelle sie dorthin은 가져다 세우는 동작이에요.
drucken / drücken ; 점 두 개를 확인하세요. eine Seite drucken은 인쇄하기, einen Knopf drücken은 버튼 누르기예요.
der See / die See ; der See는 호수, die See는 바다예요. 관사까지 함께 외워요.
bekommen / werden ; 영어 become과 달리 독일어 bekommen은 '받다'예요. '~이 되다'는 werden이에요.
das Gift / das Geschenk ; 영어 gift와 달리 독일어 das Gift는 '독'이고, '선물'은 das Geschenk예요.
`
  };

  const clean = text => text.normalize('NFC').trim().replace(/\s+/g, ' ');
  const glossKey = text => clean(text).replace(/[\s~]/g, '');
  const lines = text => text.trim().split(/\n/).map(line => line.trim()).filter(Boolean);
  const key = (de, term) => de ? clean(term) : clean(term).toLowerCase();
  const posName = {명:'명사', 동:'동사', 형:'형용사', 부:'부사', 전:'전치사'};
  function build(de, families, extra, pairs) {
    const entries = new Map();
    function addTerm(spec) {
      const [word, pos, meanings] = spec.split(':');
      const [gloss, ...aliases] = meanings.split('|');
      const id = key(de, word);
      if (entries.has(id)) throw new Error('Duplicate relation entry: ' + id);
      if (!posName[pos] || !gloss) throw new Error('Invalid relation entry: ' + spec);
      const term = {word, pos:posName[pos], gloss};
      const lexeme = {term, pos, glosses:new Set([gloss, ...aliases].map(glossKey)), groups:{forms:[], synonyms:[], antonyms:[], confusables:[]}};
      entries.set(id, lexeme);
      return lexeme;
    }
    for (const line of lines(families)) {
      const members = line.split(' / ').map(addTerm);
      for (const self of members) for (const other of members) {
        if (self !== other) self.groups.forms.push({term:other.term, role:other === members[0] ? '기준형' : '관련형'});
      }
    }
    for (const line of lines(extra)) line.split(' / ').forEach(addTerm);
    for (const [type, raw] of Object.entries(pairs)) {
      for (const line of lines(raw)) {
        const [terms, note = ''] = line.split(' ; ');
        const members = terms.split(' / ').map(term => {
          const entry = entries.get(key(de, term));
          if (!entry) throw new Error('Unknown relation target: '+term);
          return entry;
        });
        for (const self of members) {
          self.groups[type].push({terms:members.filter(other => other !== self).map(other => other.term), note});
        }
      }
    }
    return entries;
  }
  const lexicons = {en:build(false, familiesEn, extraEn, pairsEn), de:build(true, familiesDe, extraDe, pairsDe)};

  function lookup(word, language='en') {
    if (!Array.isArray(word) || typeof word[0] !== 'string' || typeof word[1] !== 'string' || typeof language !== 'string') return null;
    const lang = language.toLowerCase().split(/[-_]/)[0];
    const entry = (lang === 'en' || lang === 'de') && lexicons[lang].get(key(lang === 'de', word[0]));
    if (!entry) return null;
    // Imported cards may not declare POS. Require their Korean gloss too; e.g. 'train/기차'
    // must never receive the family of the verb 'train/훈련하다', even without POS.
    if (word[2] && !String(word[2]).split(/[/,·]/).map(x=>x.trim()).some(x=> x === entry.pos || x === entry.term.pos)) return null;
    if (!word[1].split(/[;,；，]/).some(s => entry.glosses.has(glossKey(s)))) return null;
    return {sense:entry.term, ...entry.groups};
  }
  return {lookup};
});
