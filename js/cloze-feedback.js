/* Offline usage notes plus exact matches in already-loaded wordbooks. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.ClozeFeedback=factory();
})(globalThis,()=>{
  'use strict';
  const english={
    polite:['예의 바른, 공손한','상대에게 예의를 갖춘 말이나 행동을 묘사할 때 써요.','a polite request · 정중한 요청'],
    honest:['정직한, 솔직한','거짓말을 하지 않거나 사실대로 말하는 태도에 초점을 둬요.','an honest answer · 숨김없는 대답'],
    sincere:['진심 어린, 성의 있는','말이나 행동이 꾸며 낸 것이 아니라 진심에서 나왔음을 말해요.','a sincere apology · 진심 어린 사과'],
    true:['사실인, 참인','주장이나 정보가 사실과 일치하는지 말할 때 써요.','a true story · 실화'],
    formal:['격식을 차린, 공식적인','말투나 행사가 격식이나 관례를 따르는지 말할 때 써요.','a formal email · 격식을 차린 이메일'],
    kind:['친절한, 다정한','타인을 배려하는 마음이나 행동·성격을 설명할 때 써요.','a kind gesture · 다정한 행동'],
    respectful:['존중하는, 공손한','상대에 대한 존중을 드러내는 태도나 말투를 설명할 때 써요.','a respectful tone · 존중하는 말투'],
    courteous:['정중한, 예의 바른','예의를 갖춘 응대나 태도를 묘사해요. polite와 뜻이 가까운 표현이에요.','courteous service · 정중한 응대'],
    effective:['효과적인','원하는 결과를 실제로 얻는지에 초점을 둬요.','an effective treatment · 효과적인 치료'],
    efficient:['효율적인','시간이나 자원을 낭비하지 않고 일을 하는지에 초점을 둬요.','an efficient process · 효율적인 절차'],
    affect:['영향을 미치다','무엇이 다른 것에 영향을 준다고 말할 때 흔히 동사로 써요.','Weather affects travel plans. · 날씨는 여행 계획에 영향을 미쳐요.'],
    effect:['효과, 영향, 결과','어떤 원인으로 일어난 결과를 가리킬 때 흔히 명사로 써요.','the effect of rain · 비의 영향'],
    interested:['관심 있는, 흥미를 느끼는','사람이 어떤 대상에 관심을 느낀다는 뜻이에요.','I am interested in history. · 나는 역사에 관심이 있어요.'],
    interesting:['흥미로운','대상이나 이야기가 흥미를 불러일으킨다는 뜻이에요.','an interesting story · 흥미로운 이야기'],
    bored:['지루함을 느끼는','사람이 흥미를 잃거나 지루함을 느낄 때 써요.','I was bored. · 나는 지루했어요.'],
    boring:['지루한','흥미를 끌지 못하는 대상이나 상황을 묘사할 때 써요.','a boring meeting · 지루한 회의'],
    economic:['경제의, 경제와 관련된','경제나 산업에 관한 일을 묘사할 때 써요.','economic growth · 경제 성장'],
    economical:['경제적인, 절약되는','돈이나 자원을 적게 써도 되는 선택을 말할 때 써요.','an economical car · 유지비가 적게 드는 차'],
    sensitive:['민감한','영향을 쉽게 받거나 세심하게 다뤄야 하는 것을 설명해요.','sensitive skin · 민감한 피부'],
    sensible:['분별 있는, 합리적인','판단이나 선택이 현실적이고 합리적일 때 써요.','a sensible decision · 합리적인 결정']
  };
  const normalize=value=>String(value||'').normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ').replace(/[’‘]/g,"'");
  const sharp=value=>normalize(value).replace(/ /g,'');
  function explain({input,answer,head,lang,books}){
    const actual=normalize(input), target=normalize(answer);
    if(!actual||actual===target)return null;
    if(sharp(actual)===sharp(target))return {spacing:true};
    const en=/^en(?:-|$)/i.test(lang), note=en && Object.hasOwn(english,actual)?english[actual]:null;
    const wanted=normalize(head||target);
    const targetNote=en && Object.hasOwn(english,wanted)?english[wanted][1]:null;
    if(note)return {meaning:note[0],usage:note[1],example:note[2],targetNote};
    const matches=[];
    const found=new Set();
    for(const book of books||[]){
      for(const word of book.words||[]){
        const head=normalize(word?.[0]);
        const normalizedArticle=!en&&String(word?.[2]).split(/[·/]/).some(p=>p.trim()==='명')
          ? head.replace(/^(?:der|die|das) /,''):head;
        if(actual!==head&&actual!==normalizedArticle)continue;
        const rows=[[word[1],word[3],word[4]],...(Array.isArray(word[5])?word[5].filter(Array.isArray):[])];
        for(const [meaning,example,translation] of rows){
          if(typeof meaning!=='string'||!meaning.trim()||found.has(meaning))continue;
          found.add(meaning);
          matches.push({meaning,pos:typeof word[2]==='string'?word[2]:'',example:typeof example==='string'?example:'',translation:typeof translation==='string'?translation:'',book:book.name||''});
          if(matches.length>=3)break;
        }
        if(matches.length>=3)break;
      }
      if(matches.length>=3)break;
    }
    if(matches.length)return {...matches[0],targetNote,other:matches.slice(1)};
    return {unknown:true,targetNote};
  }
  return Object.freeze({explain});
});
