const fs = require('node:fs');
const path = require('node:path');
const root=path.resolve(process.argv[2] || path.join(__dirname,'..'));
const wanted = [0,6,25,39,30,30,16,54], groups = [0,6,25,13,10,30,4,15], allIds=new Set();
const output={rounds:145,questions:0,partTotals:Array(8).fill(0),errors:[],repeatingDisplayedWindows:[],repeatingStoredWindows:[],semanticQuestions:0};
const missing=(v)=>typeof v!=='string'||!v.trim();
const norm=(s)=>s.normalize('NFKC').toLowerCase().replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim();
const report=(id,msg)=>output.errors.push({id,msg});
for(let n=1;n<=145;n++){
  const file=path.join(root,'questions/mock',`mock-${n}.json`), data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(data.test!==n)report(n,'wrong test number');
  for(let p=1;p<=7;p++){
    const sets=data.parts?.[p];
    if(!Array.isArray(sets)){report(`${n} P${p}`,'missing part');continue;}
    if(sets.length!==groups[p])report(`${n} P${p}`,'unexpected number of source rows');
    const answers=[], stored=[];
    for(const entry of sets){
      const flat=[1,2,5].includes(p), questions=flat?[entry]:entry.questions;
      if(missing(entry.id)||allIds.has(entry.id))report(entry.id,'missing/duplicated source id');
      allIds.add(entry.id);
      if(entry.test!==n)report(entry.id,'wrong item test number');
      if(p===1&&(missing(entry.alt)||missing(entry.image)||!fs.existsSync(path.resolve(root,entry.image))))report(entry.id,'missing photo or alt');
      if((p===3||p===4)&&(!entry.script?.length||entry.script.some(line=>missing(line.t))||entry.script.length!==entry.scriptKo?.length))report(entry.id,'missing stimulus or script translation');
      if(p===6){
        const blanks=(entry.paragraphs||[]).join('\n').match(/\{[1-4]\}/g)||[];
        if(blanks.length!==4||new Set(blanks).size!==4||questions?.some((q,i)=>q.blank!==i+1))report(entry.id,'invalid P6 blanks');
      }
      if(!Array.isArray(questions)){report(entry.id,'missing child questions');continue;}
      for(const [i,q] of questions.entries()){
        const id=flat?entry.id:`${entry.id}#${i+1}`, size=p===2?3:4;
        if(!Array.isArray(q.choices)||q.choices.length!==size||q.choices.some(missing))report(id,'invalid choices');
        else if(new Set(q.choices.map(norm)).size!==size)report(id,'duplicated options after normalization');
        if(!Number.isInteger(q.answer)||q.answer<0||q.answer>=size)report(id,'invalid key index');
        if(![1,6].includes(p)&&missing(q.q))report(id,'missing question text');
        if(p===5?missing(q.ko):!Array.isArray(q.ko?.choices)||q.ko.choices.length!==size||q.ko.choices.some(missing))report(id,'missing Korean choice/text');
        if(missing(q.explain))report(id,'missing explanation');
        const order=q.choiceOrder;
        if(order!==undefined&&(!Array.isArray(order)||order.length!==size||new Set(order).size!==size||order.some(i=>!Number.isInteger(i)||i<0||i>=size))) report(id,'invalid display choice order');
        stored.push(q.answer);
        answers.push(Array.isArray(order)?order.indexOf(q.answer):q.answer);
      }
    }
    output.partTotals[p]+=answers.length;output.questions+=answers.length;
    if(answers.length!==wanted[p])report(`${n} P${p}`,'wrong question count');
    for(const [key,values] of [['repeatingDisplayedWindows',answers],['repeatingStoredWindows',stored]]){
    let best;
    for(let period=1;period<=4;period++)for(let start=0;start<values.length-period;start++){
      let end=start+period;
      while(end<values.length&&values[end]===values[end-period])end++;
      const length=end-start;
      if(length>=10&&length>=period*3&&(!best||length>best.end-best.start+1))best={start:start+1,end,period,pattern:values.slice(start,start+period).map(x=>'ABCD'[x]).join('')};
    }
    if(best)output[key].push({exam:n,part:p,...best});
    }
  }
}
console.log(JSON.stringify(output,null,2));
