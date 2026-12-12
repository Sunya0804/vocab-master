/* Small, one-way lookup hints for the bundled books. A hit only routes to an
 * exact local lookup; probabilistic hits are never displayed as definitions. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.ClozeRouting=factory();
})(globalThis,()=>{
  'use strict';
  const norm=x=>String(x||'').normalize('NFC').toLowerCase().trim().replace(/\s+/g,' ').replace(/[’‘]/g,"'");
  function keys(head,lang,pos){
    const key=norm(head);
    if(!key)return [];
    const forms=new Set([key]);
    if(lang==='de'&&String(pos).split(/[·/]/).some(p=>p.trim()==='명')){
      const plain=key.replace(/^(?:der|die|das) /,'');
      if(plain!==key)forms.add(plain);
    }
    return [...forms];
  }
  function bitsOf(word,size){
    let a=2166136261,b=1779033703;
    for(let i=0;i<word.length;i++){
      const code=word.charCodeAt(i);
      a=Math.imul(a^code,16777619);
      b=Math.imul(b^code,3432918353);
    }
    b=(b^(b>>>13))|1;
    return Array.from({length:8},(_,i)=>((a+Math.imul(i,b))>>>0)%size);
  }
  function build(values){
    const bytes=new Uint8Array(Math.max(1,Math.ceil(values.size*12/8)));
    for(const word of values)for(const bit of bitsOf(word,bytes.length*8))bytes[bit>>3]|=1<<(bit&7);
    return bytes;
  }
  function candidates(raw,value,lang){
    const word=norm(value);
    if(!raw||raw.version!==1||!word||!Array.isArray(raw.books))return [];
    return raw.books.filter(book=>{
      if(book?.lang!==lang||typeof book.id!=='string'||typeof book.bits!=='string')return false;
      const bytes=atob(book.bits);
      return bytes.length>0&&bitsOf(word,bytes.length*8).every(bit=>bytes.charCodeAt(bit>>3)&1<<(bit&7));
    }).map(book=>book.id);
  }
  return Object.freeze({norm,keys,build,candidates});
});
