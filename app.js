const $=id=>document.getElementById(id), docs=[];
let mode='ask',busy=false;
function add(parent,tag,text,click){
 const el=document.createElement(tag);el.textContent=text;if(click)el.onclick=click;parent.append(el);return el
}
function normalize(s){return s.toLowerCase().normalize('NFKC').replace(/多少|多久|几天|什么|如何|是否|怎么|请问|哪些|怎样|几个|为什么|在哪|何时|的|吗|呢|需要|可以|应该|[^\p{L}\p{N}]/gu,'')}
function tokens(s){
 const v=normalize(s), set=new Set(v.match(/[a-z0-9]+/g)||[]);
 for(let i=1;i<v.length;i++)set.add(v.slice(i-1,i+1));
 return [...set]
}
// Port the upstream chunk.py tail-merge rule, keeping page boundaries.
function groupsOf(sentences){
 const groups=[];
 for(let i=0;i<sentences.length;i+=10){
  const tail=sentences.slice(i,i+10);
  if(tail.length<5 && groups.length)groups.at(-1).push(...tail);
  else groups.push(tail);
 }
 return groups;
}
function register(name,pages,pdf=false){
 const doc={name,active:true,rows:[]};let count=0;
 for(const [i,raw] of pages.entries()){
  const text=raw.replace(/\r/g,'').trim();if(!text)continue;
  const pos=pdf?'第 '+(i+1)+' 页':'第 '+(++count)+' 段';
  for(const group of groupsOf(text.match(/[^。！？!?\n]+[。！？!?]?/g)||[]))for(const sentence of group){
   for(const t of sentence.match(/.{1,380}/gu)||[]){
    if(t.trim())doc.rows.push({doc,pos,group,t:t.trim(),norm:normalize(t),idx:doc.rows.length});
    if(doc.rows.length>20000)throw Error('内容过长，请拆分文件')
   }
  }
 }
 if(!doc.rows.length)throw Error('没有可读取的文字，扫描件请先做 OCR');
 docs.push(doc)
}
function refresh(){
 $('library').replaceChildren();$('result').replaceChildren();$('examples').replaceChildren();
 for(const d of docs){
  const row=add($('library'),'div','');row.className='row';
  const label=add(row,'label',''),box=add(label,'input','');box.type='checkbox';box.checked=d.active;
  box.onchange=()=>{d.active=box.checked;refresh()};label.append(d.name);
  add(row,'button','移除',()=>{docs.splice(docs.indexOf(d),1);refresh()})
 }
 $('scope').textContent='已选 '+docs.filter(d=>d.active).length+' 份资料';
 if(docs.some(d=>d.sample&&d.active))for(const q of ['报销时限是多少天？','住宿费上限是多少？','火车票需要什么凭证？'])add($('examples'),'button',q,()=>{$('query').value=q;run()})
}
function sample(){
 if(!docs.some(d=>d.sample)){
 register('示例 · 差旅管理办法.txt',['报销时限为出差结束后 7 个工作日内。逾期请提交书面说明。','住宿费上限为每晚 450 元。超出部分需另行审批。','火车票报销需提供电子发票和行程信息。']);docs.at(-1).sample=true
 }else docs.find(d=>d.sample).active=true;
 refresh()
}
async function parse(f){
 if(f.size>15*1024*1024)throw Error('超过 15 MB');
 const ext=f.name.split('.').pop().toLowerCase();
 if(ext==='pdf'){
 const lib=await import('./vendor/pdf.mjs');lib.GlobalWorkerOptions.workerSrc=new URL('vendor/pdf.worker.mjs',location.href).href;
 const pdf=await lib.getDocument({data:await f.arrayBuffer(),isEvalSupported:false}).promise;
 const pages=[];
 try{for(let i=1;i<=pdf.numPages;i++){
 const page=await pdf.getPage(i),content=await page.getTextContent();
 pages.push(content.items.map(x=>x.str||'').join(' ').replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g,''));page.cleanup()
 }}finally{await pdf.destroy()}
 register(f.name,pages,true)
 }else if(ext==='docx'){
 const file=fflate.unzipSync(new Uint8Array(await f.arrayBuffer()),{filter:x=>x.name==='word/document.xml'&&x.originalSize<24000000})['word/document.xml'];
 if(!file)throw Error('无法读取 Word 正文或文件过大');
 const xml=new DOMParser().parseFromString(new TextDecoder().decode(file),'application/xml');
 register(f.name,[...xml.getElementsByTagNameNS('*','p')].map(p=>[...p.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join('')))
 }else if(['txt','md','markdown'].includes(ext))register(f.name,(await f.text()).split(/\r?\n/));
 else throw Error('不支持此格式')
}
async function upload(files){
 if(busy)return;busy=true;$('upload').disabled=true;let messages=[];
 for(const f of files){
 $('msg').textContent='正在读取 '+f.name;
 try{await parse(f);for(const d of docs)if(d.sample)d.active=false;messages.push(f.name+' 已导入')}
 catch(e){messages.push(f.name+' · '+e.message)}
 }
 $('files').value='';$('msg').textContent=messages.join('\n');busy=false;$('upload').disabled=false;refresh()
}
function cite(r){
 $('where').textContent=r.doc.name+' · '+r.pos;$('context').replaceChildren();
 for(const x of r.doc.rows.slice(Math.max(0,r.idx-2),r.idx+3)){
 add($('context'),'small','\n'+x.pos+'\n');add($('context'),x===r?'mark':'span',x.t+'\n')
 }
 document.querySelector('dialog').showModal()
}
function run(){
 const out=$('result'),q=$('query').value.trim(),key=normalize(q),words=tokens(q);
 out.replaceChildren();
 if(!docs.some(d=>d.active))return out.textContent='请先导入或勾选资料。';
 if(!key)return out.textContent='请输入具体的问题或关键词。';
 const rows=docs.filter(d=>d.active).flatMap(d=>d.rows);
 const hits=rows.map(r=>{
 const exact=r.norm.includes(key),matched=words.filter(w=>r.norm.includes(w)).length;
 return {r,exact,matched,ratio:matched/Math.max(words.length,1)}
 }).filter(x=>x.exact||x.matched>0).sort((a,b)=>Number(b.exact)-Number(a.exact)||b.ratio-a.ratio||a.r.t.length-b.r.t.length);
 // Adapt gc-qa-rag search.py: fuse sentence and context ranks before deduplication.
 const candidates=hits.slice(0,40);
 const contextual=candidates.map(x=>{
  const context=normalize(x.r.doc.name+' '+x.r.group.join(' '));
  return {x,score:words.filter(w=>context.includes(w)).length};
 }).sort((a,b)=>b.score-a.score);
 contextual.forEach(({x},rank)=>{x.rrf=1/(60+rank+1)});
 candidates.forEach((x,rank)=>{x.rrf+=1/(60+rank+1)});
 candidates.sort((a,b)=>b.rrf-a.rrf);
 const seen=new Set(),best=candidates.filter(x=>{
 if(mode==='ask'&&!x.exact&&(x.ratio<.35||x.matched<Math.min(2,words.length)))return false;
 const id=x.r.doc.name+x.r.pos+x.r.t;if(seen.has(id))return false;seen.add(id);return true
 });
 if(!best.length)return out.textContent='没有找到足够的原文依据。请换用资料中的关键词或检查已选文件。';
 add(out,'h2',mode==='ask'?'回答 · 原文摘录':'相关原文 · '+best.length+' 条');
 best.slice(0,mode==='ask'?3:20).forEach(({r},i)=>{
 const el=add(out,'article','');add(el,'p',r.t);add(el,'button','['+(i+1)+'] '+r.doc.name+' · '+r.pos,()=>cite(r))
 })
}
$('sample').onclick=sample;$('close').onclick=()=>document.querySelector('dialog').close();
$('upload').onclick=()=>$('files').click();$('files').onchange=e=>upload([...e.target.files]);
document.ondragover=e=>e.preventDefault();document.ondrop=e=>{e.preventDefault();upload([...e.dataTransfer.files])};
for(const id of ['ask','find'])$(id).onclick=()=>{mode=id;for(const x of ['ask','find'])$(x).classList.toggle('active',x===id);$('submit').textContent=id==='ask'?'提问':'检索';if($('query').value.trim())run()};
document.querySelector('form').onsubmit=e=>{e.preventDefault();run()};
$('query').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();run()}};
sample()