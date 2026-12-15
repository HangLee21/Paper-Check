// Local workspace, evidence navigation and classroom view.
const loading=$('#loading')
document.body.append(loading)
const elapsed=make(loading,'p')
const stopReview=button(loading,'取消分析',()=>{})
stopReview.hidden=true
function startProgress(){
  const controller=new AbortController(),id=crypto.randomUUID().replaceAll('-','')
  window.reviewSignal=controller.signal
  const start=Date.now()
  let finished=false,polling=false
  const job={id,linked:false,finish(){
    if(finished)return
    finished=true;clearInterval(timer);stopReview.hidden=true;elapsed.textContent=''
    window.reviewSignal=undefined
  }}
  stopReview.hidden=false
  stopReview.onclick=()=>{
    controller.abort()
    fetch('/progress/'+id,{method:'DELETE',headers:{'X-PaperCheck':'1'}}).catch(()=>{})
  }
  const timer=setInterval(async()=>{
    elapsed.textContent='已用 '+Math.floor((Date.now()-start)/1000)+' 秒'
    if(polling||job.linked)return
    polling=true
    try{
      const {stage}=await (await fetch('/progress/'+id,{cache:'no-store'})).json()
      if(!finished&&!job.linked&&stage&&stage!=='cancel')$('#loadLabel').textContent=stage
    }catch{}finally{polling=false}
  },1000)
  return job
}
async function installReport(p){
  if(p.file){papers.push(p);$('#paper').add(new Option(p.name,papers.length-1,true,true))}
  reports.push(p)
  $('#reports').add(new Option(p.title||p.name,reports.length-1,true,true))
  await activatePaper('case')
}
function materialSummary(p){
  const src=sourceStats(p),x=linkedCounts(p)
  return [src.books.length&&('期刊作图表 '+src.books.length+' 份（'+src.sheets.length+' 张工作表）'),
    x.samples&&('GEO '+p.matrices.length+' 张表 · '+x.samples+' 个样本'),
    p.extraTables?.length&&('关联工作表 '+p.extraTables.length+' 张'),
    p.cross.length&&('对照 PDF '+p.cross.length+' 份')].filter(Boolean).join('　/　')||'仅论文正文'
}
function updateOpenPapers(p){
  const btn=$('#compareOpen'),others=papers.filter(o=>o.report.sha!==p.report.sha&&o.file)
  btn.hidden=!p.file||!others.length
  btn.onclick=()=>{
    const d=popup('选择另一篇论文')
    for(const other of others)button(d,other.title||other.name,()=>{
      d.close()
      const dt=new DataTransfer()
      dt.items.add(other.file)
      $('#docFiles').files=dt.files
      $('#docFiles').dispatchEvent(new Event('change'))
    })
  }
}
function describeRuns(root,groups){
  if(!groups)return
  const n=groups.reduce((acc,g)=>acc+g.flags.length,0)
  make(root,'p',groups.length?'单组筛查 · '+groups.length+' 段记录，'+n+' 条规律提示。自动检查小数偏好、固定增减、循环波动和片段平移。时间列检查顺序。':'单组筛查需要至少 12 个连续数值、5 种取值。')
}
function tableSignals(r){
  const s=r.findings.map(f=>({...f}))
  for(const v of r.advanced?.items||[])if(v.flag)s.push({kind:v.kind,col:v.where,detail:advText(v),why:'详见进阶筛查。',rows:[]})
  for(const c of r.series.profiles)if(c.adjusted<.05){
    const dup=s.find(f=>f.kind==='相同数列'&&f.col.split(' → ').includes(c.label))
    if(dup){if(!dup.detail.includes('排序'))dup.detail+=' 这组数据还存在排列规律，可能与排序有关。';continue}
    s.push({kind:'排列规律异常',col:c.label,detail:'游程检验校正 P = '+fmt(c.adjusted),why:'排序或时间趋势也会导致偏离随机。'})
  }
  return s
}
function replicationTable(root,r){
  const rows=r.replicates||[]
  if(!rows.length)return
  const d=detail(root,'按重复测量值复算 '+rows.length+' 项，'+rows.filter(t=>!t.ok).length+' 项待核对')
  d.open=rows.some(t=>!t.ok)
  make(d,'p','按行计算均值、样本标准差或标准误，并考虑表中显示精度。最多核对 500 项。')
  table(d,['行','指标','测量次数','表中数值','重新计算','结果'],rows.map(t=>[t.row,t.label,t.n,t.reported,fmt(t.calc),t.ok?'相符':'待核对']))
}
async function attachTable(p,file,progress){
  let total=1
  for(let i=0;i<Math.min(12,total);i++){
    progress('检查 '+file.name+' · 第 '+(i+1)+' 张工作表')
    const form=new FormData()
    form.set('file',file);form.set('sheet',i);form.set('attached','1')
    const prior=p.extraTables.filter(t=>t.trace?.windows?.length).slice(-24).map(t=>({sheet:t.sheet,book:t.file,windows:t.trace.windows}))
    if(prior.length)form.set('prior',JSON.stringify(prior))
    const r=await api('stats',form)
    total=r.sheets.length
    if(i===0&&total>12)p.linkErrors.push(file.name+' 只分析前 12 张工作表。')
    if(r.empty){p.linkErrors.push(file.name+' · '+r.sheets[i]+' 没有足够的数据。');continue}
    if(p.extraTables.some(t=>t.sha===r.sha&&t.sheet===r.sheets[i]))continue
    p.extraTables.push({file:file.name,sheet:r.sheets[i],sha:r.sha,count:r.count,
      trace:r.trace,advanced:r.advanced,groups:r.groups,signals:tableSignals(r),replicates:r.replicates,labels:r.labels,head:r.head,points:r.points||[]})
  }
}
const attachedCount=p=>(p.extraTables||[]).reduce((n,t)=>n+t.signals.length+t.replicates.filter(v=>!v.ok).length,0)
function renderAttached(root,p){
  if(!p.extraTables?.length)return
  const a=make(root,'article',undefined,'linked')
  make(a,'small','自行关联的数据　/　文件内容与论文的关系由上传者提供')
  make(a,'h2',p.extraTables.length+' 张工作表 · '+attachedCount(p)+' 条提示')
  make(a,'p','按首行表头读取。若有多级表头，请用独立分析调整。重复测量列可命名为 rep1、rep2、rep3，汇总列使用 mean、SD 或 SEM。')
  for(const t of p.extraTables){
    make(a,'h3',t.file+' · '+t.sheet+' · '+t.count+' 行')
    renderAdvanced(a,t.advanced)
    describeRuns(a,t.groups)
    replicationTable(a,t)
    comparePlot(a,t,p)
    for(const f of t.signals.slice(0,6))dataFinding(a,f)
    const d=detail(a,'查看前五行、其余线索和文件指纹')
    table(d,t.head[0]||[],t.head.slice(1))
    for(const f of t.signals.slice(6))dataFinding(d,f)
    make(d,'small','SHA-256 '+t.sha)
  }
}
function popup(title){
  const d=make(document.body,'dialog',undefined,'pcDialog')
  button(d,'关闭 ×',()=>d.close()).className='closeDialog'
  make(d,'h2',title)
  d.onclose=()=>d.remove()
  d.showModal()
  return d
}
function zoomable(img){
  img.tabIndex=0;img.title='放大查看';img.setAttribute('role','button')
  img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();img.click()}}
  img.onclick=()=>{const d=popup(img.alt);make(d,'img').src=img.src}
}
function renderImageReader(p){
  const area=$('#imageReader'),entries=galleryEntries(p)
  area.replaceChildren();area.hidden=false
  const more=expandedGallery(p)
  $('#manual').open=!entries.length&&!more.length
  if(!entries.length&&!more.length){make(area,'h2','未找到达到筛查条件的相似图片');return}
  const bar=make(area,'div',undefined,'row filterBar')
  const viewer=make(area,'article',undefined,'brief')
  const filters=[['常规候选',entries],['论文内',entries.filter(e=>!e.c)],['跨文件',entries.filter(e=>e.c)],['扩展检索',more]]
  for(const [name,list] of filters)if(list.length){
    if(['论文内','跨文件'].includes(name)&&list.length===entries.length)continue
    const b=button(bar,name+' · '+list.length,()=>{
      for(const x of bar.children)x.classList.toggle('primary',x===b)
      viewer.replaceChildren();readerGallery(viewer,p,list)
    })
  }
  bar.firstChild.click()
}
function addBriefEvidence(root,p){
  const s=sourceStats(p),test=s.raw[0],m=p.matrices.find(m=>m.neighbors.length)
  if(test){
    const r=test.raw
    make(root,'p',test.sheet+' · '+r.cells+'　'+r.label+' 两组均值为 '+r.means.map(x=>+x.toPrecision(4)).join(' 和 ')+' '+r.unit+'。P 值原表 '+test.p+'，重算 '+r.calc.toPrecision(4)+'。','factLine')
  }else if(m){
    const x=m.neighbors[0]
    make(root,'p',x.sample+' 与组内样本最高相似度 '+x.same+'，与其他组最高 '+x.different+'，相差 '+fmt(x.different-x.same)+'。按名称推测分组，微小差异也会提示。','factLine')
  }
  if(p.chart)make(root,'small','图 2A 采用该版本专用坐标估读柱高。实验表与图片筛查另行计算。')
}


function passages(p,rx,one=0){
  const hits=[]
  for(let i=0;i<p.texts.length;i++){
    if(one&&one!==i+1)continue
    const text=p.texts[i].replace(/\s+/g,' ')
    const m=rx.exec(text)
    if(m)hits.push({page:i+1,quote:text.slice(Math.max(0,m.index-60),m.index+m[0].length+110),match:m[0]})
  }
  return hits
}
function answerQuestion(box,p,one){
  const q=$('#query').value.trim()
  if(!q)return
  const card=make(box,'article',undefined,'directAnswer')
  const say=s=>make(card,'h3',s)
  make(card,'small','根据已读取材料整理　 /　'+(one?'仅第 '+one+' 页':'全文'))
  let rx
  if(/样本|几次|人数|sample size|replicates/i.test(q)){
    rx=/\bn\s*=\s*\d+(?:\s*[-–]\s*\d+)?|\b(?:\d+|three|four|five|six)\s+(?:independent |biological |technical )?(?:replicates|experiments|patients|mice|participants)\b|(?:样本量|重复)\s*\d+\s*次?/i
    const hits=passages(p,rx,one)
    say(hits.length?'第 '+hits[0].page+' 页出现“'+hits[0].match+'”。具体分组见下方原文。':'所选范围没有找到明确样本量。下面是相关原句。')
  }else if(/数据|下载|accession|data availability|GSE\d/i.test(q)){
    rx=/GSE\d+|PRJ(?:NA|EB|DB)\d+|PXD\d+|data availability|data (?:are|were) (?:available|deposited)|数据可用性/i
    const first=passages(p,rx,one)[0]
    say((one?'':materialSummary(p)+'。')+(first?'第 '+first.page+' 页提到 '+first.match+'。':'没有找到明确的数据地址。'))
    if(!one)button(card,'查看表格与来源',()=>{$('#backNumbers').click();showPage('numbers')})
  }else if(/专利|资助|利益|funding|patent|conflict/i.test(q)){
    rx=/conflict[s]? of interest|competing interests?|financial interests?|patent[s]?|funded by|supported by|funding:|利益冲突|资助/i
    say('资助、专利与利益披露')
  }else if(/对照|controls?/i.test(q)){
    rx=/negative control|positive control|loading control|control group|placebo|对照组/i
    const hit=passages(p,rx,one)[0]
    say(hit?'第 '+hit.page+' 页提到 '+hit.match+'，需按具体实验区分对照。':'未定位到明确对照类型。')
  }else if(/归一|normalized/i.test(q)){
    rx=/normali[sz](?:ed to|ed by|ation)|归一化/i
    say('可根据以下原句查找计算基准。')
  }else{say('以下是最相关的原文片段，按相关程度排序。');return}
  const hits=passages(p,rx,one)
  if(!hits.length)make(card,'p','以下为相关检索结果。')
  for(const h of hits.slice(0,3)){
    make(card,'p','…'+h.quote+'…')
    button(card,'查看第 '+h.page+' 页 ↗',()=>openPage(h.page))
  }
}
function courseSnapshot(p){
  const entries=[...galleryEntries(p),...expandedGallery(p)]
  const snapshot=structuredClone({
    sha:p.report.sha,bands:p.report.images.bands.hits,
    cross:p.cross.map(({sha,hits,extended})=>({sha,hits,extended}))
  })
  const refs=[...snapshot.bands,...snapshot.cross.flatMap(c=>[...c.hits,...(c.extended||[])])]
  const originals=[...p.report.images.bands.hits,...p.cross.flatMap(c=>[...c.hits,...(c.extended||[])])]
  return items=>checkCourse(snapshot,items).map(r=>({...r,list:r.matches.map(h=>entries.find(e=>e.h===originals[refs.indexOf(h)])).filter(Boolean)}))
}
function referencePanel(root,p){
  const d=detail(root,'研究背景与资料对照')
  d.className='contextPanel'
  const hits=passages(p,/conflicts? of interest|competing interests?|financial interests?|patent[s]?|funded by|supported by|funding:|利益冲突|资助/i)
  make(d,'h3','资助、专利与利益披露')
  if(!hits.length)make(d,'p','正文中未找到相关披露。')
  for(const h of hits.slice(0,4)){
    make(d,'p','第 '+h.page+' 页　…'+h.quote+'…')
    button(d,'查看原文 ↗',()=>openPage(h.page))
  }
  if(p.report.sha!=='021a3d38a40473311a0fd468ae8675c8b29631a00551e0c321e6347ff9b503bd'||(p.courseAvailable===false&&!p.references))return
  const compare=courseSnapshot(p)
  const wrap=make(d,'section',undefined,'courseCompare')
  d.insertBefore(wrap,d.children[1])
  d.firstChild.textContent='课程资料对照 · 9 项质疑与原图'
  const show=items=>{
    wrap.replaceChildren()
    const rows=compare(items)
    make(wrap,'h3','对照结果')
    make(wrap,'p','先扫描，再按文件、页码、条带名称和方向逐项对照。点击查看原图，红框为主文，蓝框为附件。')
    for(const r of rows){
      const row=make(wrap,'div',undefined,'courseRow')
      const name=make(row,'div')
      make(name,'b',String(r.id).padStart(2,'0')+'　图 '+r.fig)
      make(name,'p',r.claim)
      const result=make(row,'div')
      make(result,'b',r.status)
      make(result,'p',r.reason)
      const list=r.list
      if(list.length)button(result,'查看原图 · '+list.length+' 组',()=>{
        const dialog=popup('第 '+r.id+' 项　图 '+r.fig)
        make(dialog,'p',r.reason)
        readerGallery(dialog,p,list)
      })
    }
    const notes=detail(wrap,'查看作者稿补图说明 · S3A 和 S1 的 I 面板')
    make(notes,'p','S3A 图注提到 Dicer 印迹，核对第 4 项还需查看图中的对照行。')
    make(notes,'p','S1（I）图注写明用 TSG101 作为上样对照。原文节选如下。')
    make(notes,'blockquote','(I) Immunoblot analysis of cytochrome C in exosomes using MDA-MB231 cells as a positive control and TSG101 as a loading control for exosomes.')
    const a=make(wrap,'a','查找作者稿补充 PDF（S1–S7） ↗　')
    a.href='https://pmc.ncbi.nlm.nih.gov/articles/instance/4254633/bin/NIHMS631122-supplement-1.pdf'
    a.target='_blank';a.rel='noopener'
    button(wrap,'添加补充 PDF',()=>$('#docFiles').click())
    make(wrap,'small','添加后自动比对图像。补图编号与实验记录需要单独核对。')
  }
  if(p.references)show(p.references)
  else{
    const b=button(wrap,'载入课程资料并对照',async()=>{
      b.disabled=true
      try{p.references=(await api('reference/melo')).items;show(p.references)}
      catch{b.disabled=false;b.textContent='读取失败，重试'}
    })
  }
}

const cacheVersion='1.3.0'
function dbAction(mode,fn){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('papercheck-reports',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('reports')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('reports',mode)
      let value
      tx.oncomplete=()=>{db.close();resolve(value.result)}
      tx.onabort=()=>{db.close();reject(tx.error)}
      try{value=fn(tx.objectStore('reports'))}catch(e){reject(e)}
    }
  })
}
async function historyList(){
  const root=$('#savedReports')
  const keys=await dbAction('readonly',s=>s.getAllKeys())
  root.hidden=!keys.length
  root.replaceChildren()
  make(root,'h2','本机保存的报告')
  make(root,'p','仅在此浏览器保留。打开快照不会重新计算，重新导入可按新规则分析。')
  for(const key of keys.reverse()){
    const [time,version,title]=JSON.parse(key)
    const row=make(root,'div',undefined,'savedRow')
    button(row,title,()=>work(async()=>{
      const p=await dbAction('readonly',s=>s.get(key))
      if(!p)throw Error('记录已清除')
      await installReport(p)
      notify('已打开 '+version+' 版报告快照。数据和附件以保存时为准。')
    }))
    make(row,'small',new Date(time).toLocaleString('zh-CN'))
    button(row,'删除',async()=>{if(confirm('删除本机保存的这份报告及其文件副本？')){await dbAction('readwrite',s=>s.delete(key));await historyList()}})
  }
}
$('#saveLocal').onclick=()=>{
  const p=selectedReport(),d=popup('保存本次分析')
  make(d,'p','本浏览器将保存论文 PDF、对照文件及已读取的分析结果。共享设备请谨慎使用。保存后可从首页快速打开或删除。')
  const b=button(d,'确认保存',async()=>{
    b.disabled=true
    try{
      const key=JSON.stringify([Date.now(),cacheVersion,p.title||p.name,p.report.sha])
      await dbAction('readwrite',s=>s.put(p,key))
      await historyList()
      d.close();notify('已保存至首页的本机报告。')
    }catch{make(d,'p','保存失败，请检查可用空间或导出网页。');b.disabled=false}
  })
  b.className='primary'
}
historyList().catch(()=>$('#saveLocal').hidden=true)

$('#present').onclick=()=>{
  const p=selectedReport(),entries=galleryEntries(p),src=sourceStats(p),x=linkedCounts(p)
  const d=popup(''),title=d.querySelector('h2')
  d.classList.add('showcase')
  const frame=make(d,'section'),nav=make(d,'div',undefined,'row slideNav')
  let i=0
  const slides=[
    ()=>{title.textContent='本次检查了什么？'
      make(frame,'h2',p.title||p.name)
      make(frame,'p',p.total+' 页　·　'+materialSummary(p))
      make(frame,'p','相似图像候选 '+(x.hits+pairsFor(p).length)+' 组　 /　可复算 '+(mathRows(p).length+src.tests.length)+' 项')
    },
    ()=>{title.textContent='图片里有哪些相似处？'
      if(entries.length)readerGallery(frame,p,entries)
      else make(frame,'p','可检查范围内没有达到筛查条件的相似候选。')
    },
    ()=>{title.textContent='数字能否对上？'
      if(src.tests.length)make(frame,'h2',src.tests.length+' 项复算，'+src.bad.length+' 项待核对')
      if(x.samples)make(frame,'h2',x.samples+' 个样本，'+x.neighbors+' 条分组提示')
      if(!src.tests.length&&!x.samples&&!traces.length)make(frame,'p',mathRows(p).length?'正文可复算 '+mathRows(p).length+' 项，其中 '+mathRows(p).filter(t=>t[3]==='待核对').length+' 项待核对。':'没有足够的检验参数。')
      if(src.patterns.length){
        const f=src.patterns[0]
        make(frame,'p','单组筛查 · '+f.g.sheet+' · '+f.kind+'　'+f.detail,'factLine')
      }
      const v=advancedTotals(p).flags[0]
      const sim=p.matrices.find(m=>m.simulation?.draws)?.simulation
      if(v)make(frame,'p','进阶筛查 · '+advText(v)+(v.robust!=null?'　稳健检验 P = '+advNum(v.robust):''))
      if(sim)make(frame,'p','随机重配 '+sim.draws+' 次 · '+sim.pairs+' 对样本的平均相关为 '+advNum(sim.observed)+'，随机配对中位数为 '+advNum(sim.interval[1])+'。')
      if(!src.raw.length&&!p.matrices.some(m=>m.neighbors.length)&&traces.length){
        title.textContent='哪些数据值得重点查看？'
        const chart=make(frame,'div',undefined,'slideChart')
        make(chart,'small','各类证据的位置数 · 同一实验可能在不同图版出现')
        const max=Math.max(...traces.map(c=>c.items.length))
        for(const c of traces){
          const row=make(chart,'div',undefined,'slideLine')
          make(row,'span',c.name)
          make(make(row,'div'),'i').style.width=(100*c.items.length/max)+'%'
          make(row,'b',String(c.items.length))
        }
      }else comparisonGraphic(frame,p)
      addBriefEvidence(frame,p)
      if(p.extraTables?.length)make(frame,'p','关联工作表 '+p.extraTables.length+' 张，'+attachedCount(p)+' 条提示。')

    }]
  const traces=traceCards(p)
  for(const c of traces)slides.push(()=>{
    title.textContent=c.title
    const card=make(frame,'article',undefined,'slideFocus')
    make(card,'small',c.name+'　 /　'+c.source+(c.items.length>1?'　 ·　示例 1 / '+c.items.length:'' ))
    evidencePlot(card,c.plot,c.items[0])
    make(card,'p',c.description)
  })
  if(p.references)slides.push(()=>{
    title.textContent='哪些候选与课程资料有关？'
    const rows=courseSnapshot(p)(p.references)
    const grid=make(frame,'div',undefined,'slideAudit')
    for(const r of rows.filter(r=>r.list.length)){
      const card=make(grid,'article')
      make(card,'b','第 '+r.id+' 项 · '+r.status)
      make(card,'p',r.reason)
      const pics=make(card,'div')
      for(const src of r.list[0].views){
        const img=make(make(pics,'figure'),'img')
        img.src=src;img.alt='第 '+r.id+' 项原图'
        zoomable(img)
      }
    }
    make(frame,'small',rows.filter(r=>!r.list.length).map(r=>'第 '+r.id+' 项'+r.status).join('　·　'))
  })
  const prev=button(nav,'← 上一页',()=>paint(i-1)),count=make(nav,'b'),next=button(nav,'下一页 →',()=>paint(i+1))
  const save=button(nav,'下载离线展示',()=>offlineDeck(d,slides,paint,i,p))
  nav.insertBefore(save,next)
  function paint(k){i=Math.min(slides.length-1,Math.max(0,k));frame.replaceChildren();slides[i]();prev.disabled=!i;next.disabled=i===slides.length-1;count.textContent=(i+1)+' / '+slides.length;frame.scrollTop=0}
  d.onkeydown=e=>{if(e.target.tagName!=='SELECT'&&['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();paint(i+(e.key==='ArrowRight'?1:-1))}}
  paint(0)
}
$('#themeToggle').onclick=()=>{
  const dark=document.documentElement.classList.toggle('night')
  $('#themeToggle').textContent=dark?'日间':'夜读'
}


function drawLocator(grid,e,p){
  if(!e.pair?.crops||e.pair.views[0].page!==e.pair.views[1].page)return
  const views=e.pair.views,fig=p.figures.find(f=>f.page===views[0].page&&views.every(v=>{
    const [x,y,w,h]=v.fraction,[a,b,c,d]=f.box
    return x>=a-1e-6&&y>=b-1e-6&&x+w<=a+c+1e-6&&y+h<=b+d+1e-6
  }))
  if(!fig)return
  const item=make(grid,'figure',undefined,'locationFrame'),holder=make(item,'div',undefined,'locate')
  const im=make(holder,'img')
  im.src=fig.src;im.alt='所在图版'
  const [a,b,c,d]=fig.box
  for(const [j,v] of views.entries()){
    const [x,y,w,h]=v.fraction
    const rect=make(holder,'i')
    Object.assign(rect.style,{left:(x-a)*100/c+'%',top:(y-b)*100/d+'%',width:w*100/c+'%',height:h*100/d+'%',borderColor:j?'#0078b2':'#c43d29'})
  }
  make(item,'figcaption','位置 · 红框 A，蓝框 B')
  grid.classList.add('hasLocation')
  grid.prepend(item)
}
function comparisonGraphic(root,p){
  const t=sourceStats(p).raw[0],m=p.matrices.find(a=>a.neighbors.length)
  if(!t&&!m)return
  const chart=make(root,'div',undefined,'slideChart')
  const a=m?.neighbors[0]
  const vals=t?t.raw.means:[a.same,a.different]
  const names=t?t.raw.names:['同组最相似','组外最相似']
  make(chart,'small',t?t.sheet+'　/　'+t.raw.label+' · 两组平均值（'+t.raw.unit+'）':'样本 '+a.sample+'　/　整体变化的相关系数')
  for(let i=0;i<2;i++){
    const line=make(chart,'div',undefined,'slideLine')
    make(line,'span',names[i])
    const track=make(line,'div')
    const bar=make(track,'i')
    const signed=vals.some(v=>v<0),max=t?Math.max(...vals.map(Math.abs),1e-12):1
    const length=Math.abs(vals[i])/max*(signed?50:100)
    bar.style.width=length+'%'
    bar.style.marginLeft=(signed?50-(vals[i]<0?length:0):0)+'%'
    make(line,'b',String(+vals[i].toPrecision(5)))
  }
}
function offlineDeck(d,slides,paint,current,p){
  const target=make(document.createElement('div'),'main')
  for(let k=0;k<slides.length;k++){
    paint(k)
    const page=make(target,'section')
    make(page,'small','PAPERCHECK    /    '+String(k+1).padStart(2,'0')+'     ·     '+(['检查范围','图像证据','数据证据'][k]||(p.references&&k===slides.length-1?'事后对照':'统计与溯源')))
    make(page,'h1',d.querySelector('h2').textContent)
    const frame=d.querySelector('section')
    if(k===1&&frame.querySelector('.readerGallery')){
      const select=frame.querySelector('.readerGallery select')
      for(let j=0;j<select.options.length;j++){
        select.value=j;select.onchange()
        const node=frame.querySelector('.readerGallery').lastElementChild.cloneNode(true)
        node.querySelectorAll('button').forEach(el=>el.remove())
        node.className='pair'
        node.hidden=j!==0
        page.append(node)
      }
    }else for(const el of frame.children)page.append(el.cloneNode(true))
    page.hidden=k!==0
  }
  paint(current)
  const nav=make(target,'nav')
  for(const name of ['← 上一页','上一组','下一组','下一页 →'])make(nav,'button',name)
  make(target,'footer','PaperCheck · '+p.when+'　/　'+p.name+'　·　课堂展示')
  const css=document.querySelector('link[href="/static/workspace.css"]').sheet
  const styles=Array.from(css.cssRules).filter(x=>x.selectorText?.includes('slide')||x.selectorText?.includes('locate')).map(x=>x.cssText).join('\n')
  function offlineControls(){
    let i=0,j=0
    const a=[...document.querySelectorAll('main>section')],b=[...document.querySelectorAll('.pair')],buttons=document.querySelectorAll('nav button')
    function update(){
      a.forEach((e,k)=>e.hidden=k!==i)
      b.forEach((e,k)=>e.hidden=k!==j)
      buttons[0].disabled=i===0;buttons[3].disabled=i===a.length-1
      buttons[1].hidden=buttons[2].hidden=i!==1||b.length<2
      buttons[1].disabled=!j;buttons[2].disabled=j===b.length-1
      window.scrollTo(0,0)
    }
    buttons.forEach((e,k)=>e.onclick=()=>{if(k===0)i--;if(k===3)i++;if(k===1)j--;if(k===2)j++;update()})
    document.onkeydown=e=>{
      const k={ArrowLeft:0,ArrowUp:1,ArrowDown:2,ArrowRight:3}[e.key]
      if(k!=null&&!buttons[k].hidden){e.preventDefault();buttons[k].click()}
    }
    document.querySelectorAll('figure:not(.locationFrame) img').forEach(x=>x.onclick=()=>x.classList.toggle('zoom'))
    update()
  }
  const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PaperCheck · 课堂展示</title><style>'+styles+
  'body{margin:0;background:#edece5;color:#162e30;font:clamp(16px,1.45vw,26px)/1.6 system-ui}main{margin:1.5vh auto;background:#fffef9;max-width:1240px;width:92%;box-sizing:border-box;padding:1.6vh 4vw;border-top:6px solid #943926}section{min-height:64vh}h1,h2{font-family:Georgia,serif;line-height:1.18}h1{border-bottom:1px solid #183c3b;padding-bottom:15px;font-size:1.6em}h2{font-size:2em}small{color:#913624;font-weight:bold}footer{color:#48605e;font-size:12px;overflow-wrap:anywhere}nav{display:flex;justify-content:space-between;border-top:1px solid #ced4ca;padding:10px 0}button{color:white;background:#164846;border:0;padding:10px 16px;font-size:16px;cursor:pointer}button:disabled{opacity:.4}.readerPictures{display:flex;gap:10px}figure{flex:1;margin:0;text-align:center;background:white;align-content:center;border:1px solid #ccc;padding:6px;min-width:0}img{max-width:100%;max-height:31vh;cursor:zoom-in}img.zoom{position:fixed;inset:0;max-height:100%;width:100%;height:100%;object-fit:contain;background:#111e;cursor:zoom-out}figcaption{font-size:14px}.factLine{padding:16px;background:#e7efea}.pair p{font-size:.86em} @media(max-width:680px){.readerPictures{flex-wrap:wrap}.locationFrame{flex-basis:100%}button{font-size:13px;padding:8px}.slideLine{font-size:13px}} @media print{main{width:100%;margin:0}main>section[hidden]{display:block}section{break-after:page}section:last-of-type{break-after:auto}nav{display:none}}</style>'+target.outerHTML+'<script>('+offlineControls.toString()+')()</script></html>'
  download('html',html)
}


function comparePlot(parent,t,p){
  const plots=[...p.report.charts.groups,...(p.readings||[]).map(({item:c})=>{
    const step=(c.high-c.low)/(c.box[3]-c.box[1])
    return {title:c.title,page:c.page,unit:c.unit,step,labels:c.points.map(v=>v.label),values:c.points.map(v=>c.low+(c.box[3]-v.y)*step)}
  })]
  const checked=[]
  for(const g of plots){
    if(!g.unit||!Number.isFinite(g.step)||!g.step)continue
    g.labels.forEach((label,i)=>{
      const matches=(t.points||[]).filter(([name,key,unit])=>name===g.title&&unit===g.unit&&key===String(label))
      if(matches.length!==1||g.labels.filter(x=>x===label).length>1)return
      const [,key,unit,mean,tol]=matches[0],v=g.values[i]
      checked.push([g.page,g.title,key,unit,mean,fmt(v),Math.abs(mean-v)<=Math.abs(g.step)+tol?'读图精度内相符':'需核对'])
    })
  }
  if(checked.length){
    const bad=checked.filter(x=>x[6]==='需核对').length
    const d=detail(parent,'图与表核对 · '+checked.length+' 项，'+bad+' 项需核对')
    d.open=!!bad
    make(d,'p','按图名、组别和单位配对，容差为图中一个像素加表内舍入误差。请确认纵轴表示均值。')
    table(d,['页','图名','组别','单位','表中均值','图中估读','结果'],checked)
  }else if(plots.length)make(parent,'p','未匹配到明确的图表对应关系。用“图名、组别、单位、均值”四列表头，前三项与图中标签一致时可自动核对。')
  return checked
}

