const reports=[]
const originalAuthors='https://pmc.ncbi.nlm.nih.gov/articles/PMC4254633/'
const originalOpen='https://journals.plos.org/plosmedicine/article?id=10.1371/journal.pmed.0020124'
const selectedReport=()=>reports[$('#reports').selectedIndex]

async function reviewFile(file,xml=false,attachments=[]){
  const name=xml?'Melo et al. 2014 · PMC 作者稿':file.name
  notify('')
  $('#loading').hidden=false
  $('#loadName').textContent=name
  $('#loadLabel').textContent=xml?'正在分析作者稿正文、图注与统计表达…':'正在读论文，检查图片、表格和计算结果…'
  const job=startProgress()
  try{
    const body=new FormData()
    body.set('job',job.id)
    if(xml)body.set('source','melo')
    else body.set('file',file)
    body.set('online',$('#onlineGeo').checked?'1':'0')
    const p=await api('review',body)
    job.linked=true
    Object.assign(p,{file,name,extraTables:[],accessions:p.accessions||[],cross:[],matrices:[],linkErrors:[],when:new Date().toLocaleString('zh-CN')})
    await addLinked(p,attachments,true)
    window.reviewSignal.throwIfAborted()
    job.finish()
    await installReport(p)
  }catch(e){
    if(e.name==='AbortError')notify('已取消，未加入报告。后台正在结束当前步骤。')
    else throw e
  }finally{job.finish();$('#loading').hidden=true}
}
async function listExamples(){
  const res=await fetch('/case/library')
  if(!res.ok)throw Error('无法读取案例目录')
  const {papers,melo}=await res.json()
  const nature='s41586-026-11259-z.pdf'
  if(!melo) useSnapshot($('#exampleXml'),'melo',originalAuthors)
  if(!papers.some(p=>p.name===nature)){
    papers.unshift({name:nature,pages:29,snapshot:true,
      title:'A plant RNA-binding protein senses 2′,3′-cNMP produced by insect effectors'})
  }
  if(!melo || papers.some(p=>p.snapshot)){
    $('.examples').previousElementSibling.querySelector('span').textContent='查看演示，或上传原文重新分析'
  }
  for(const paper of papers){
    const btn=make($('.examples'),'button',undefined,'publication')
    const cover=make(btn,'div',undefined,'journal libraryCover')
    const journal=/^s41586-/i.test(paper.name)?'Nature':/^(?:10\.1126[._-])?science\.[a-z]{3}\d{4}\.pdf$/i.test(paper.name)?'Science':'PDF'
    make(cover,'b',journal)
    const info=make(btn,'div')
    make(info,'small',(paper.name==='s41586-026-11259-z.pdf'?'植物免疫　 /　Guo 等 · 2026':'本地原文')+' · '+paper.pages+' 页')
    make(info,'h3',paper.title)
    make(info,'span',paper.name==='s41586-026-11259-z.pdf'?'从期刊 Excel 重新计算论文图表中的结果　→':'检查图片、数字和公开数据来源　→')
    if(paper.name==='s41586-026-11259-z.pdf')attachPreview(btn,'nature')
    if(paper.snapshot){
      useSnapshot(btn,'nature','https://doi.org/10.1038/s41586-026-11259-z')
      continue
    }
    btn.onclick=()=>work(async()=>{
      const r=await fetch('/case/library/'+encodeURIComponent(paper.name))
      if(!r.ok)throw Error('案例文件已变更，请刷新。')
      await reviewFile(new File([await r.blob()],paper.name,{type:'application/pdf'}))
    })
  }
}
function useSnapshot(btn,name,url){
  btn.querySelector('span').textContent='打开课堂演示 · 上传原文可重新分析　→'
  btn.onclick=()=>window.open('/static/demos/'+name+'-slides.html','_blank','noopener')
  const bar=btn.parentElement.querySelector('.quickLinks')
  const a=make(bar,'a','获取原文 ↗')
  a.href=url;a.target='_blank';a.rel='noopener'
}
function attachPreview(btn,name){
  const item=document.createElement('div')
  item.className='caseItem'
  btn.before(item)
  item.append(btn)
  const bar=make(item,'div',undefined,'quickLinks')
  for(const [text,suffix] of [['▷ 直接演示','-slides.html'],['单页简报 ↗','-onepage.pdf']]){
    const a=make(bar,'a',text)
    a.href='/static/demos/'+name+suffix;a.target='_blank';a.rel='noopener'
  }
  make(bar,'small','已生成 · 无需等待')
}
attachPreview($('#exampleXml'),'melo')
listExamples().catch(e=>notify(e.message,true))
$('#reports').onchange=()=>work(()=>activatePaper(currentPage))
$('#exampleXml').onclick=()=>work(loadMelo)
$('#sourceBtn').onclick=()=>{
  const p=selectedReport()
  if(p.report.xml)return window.open(originalAuthors,'_blank','noopener')
  const url=URL.createObjectURL(p.file)
  window.open(url,'_blank','noopener')
  setTimeout(()=>URL.revokeObjectURL(url),180000)
}
function part(parent,n,title,caption){
  const box=make(parent,'article',undefined,'reportPart')
  const head=make(box,'h2')
  make(head,'span',n)
  head.append(title)
  if(caption)make(box,'p',caption)
  return box
}
function detail(parent,title){
  const el=make(parent,'details')
  make(el,'summary',title)
  return el
}
function renderReview(){
  const p=selectedReport()
  let out=$('#whole')
  out.replaceChildren()
  $('#emptyReport').hidden=!!p
  $('#reportBar').hidden=!p
  if(!p)return
  const {text:t,images:im,tables:ts,known,xml,sha,missing}=p.report
  if(!xml){
    $('#paper').selectedIndex=papers.indexOf(p)
    $('#paper').onchange()
    collapse(true)
  }
  const dataFlags=ts.reduce((sum,item)=>sum+item.findings.length,0)
  const ppv=ts.flatMap(t=>t.ppv||[])
  const verified=t.checks.filter(v=>v.prob!==undefined)
  const mismatch=verified.filter(v=>v.state==='待核对').length
  const diff=[...ppv,...t.arithmetic].filter(v=>!v.ok).length
  const scope=xml?'PMC 作者稿 XML　·　正文与图注':p.pages.length+' / '+p.total+' 页　·　PDF'
  const hero=make(out,'section',undefined,'reportHero')
  make(hero,'div','PAPERCHECK    /    RESEARCH AUDIT','kicker')
  make(hero,'h2',p.title||p.name)
  make(hero,'small',scope+'　 ·　'+materialSummary(p)+'　 ·　'+p.when)
  plainReport(out,p)
  referencePanel(out,p)
  const full=detail(out,'查看完整分析、原始数值和检测方法')
  full.id='technicalReport'
  out=full
  overview(out,p)
  const nav=make(out,'div',undefined,'reportIndex')
  const src=sourceStats(p)
  const metrics=[[xml?'可用图像':'图像',p.figures.length],['候选表格',ts.length],['复算项目',src.tests.length+verified.length+t.arithmetic.length+ppv.length],['正文 P 值提及',t.mentions['P 值'].length]]
  metrics.forEach(([title,count],i)=>{
    const link=make(nav,'a');link.href='#part'+i
    make(link,'span',title);make(link,'b',count);make(link,'i','↘')
  })
  const summary=make(out,'article',undefined,'summaryBox')
  make(summary,'h2','核查摘要')
  const points=make(summary,'ul')
  const say=s=>make(points,'li',s)
  if(t.characters<25)say('正文文本不足。可能是扫描件，请先做 OCR 再核查公式与文字。')
  if(xml)say('已读取作者稿和 '+p.captions+' 幅主图的图注。源文件没有图像像素和原始实验表，无法据此判断图像是否重复。')
  else say((im.pairs?'比较 '+im.pairs+' 对宽高比接近的图像，出现 '+im.count+' 对相似候选。':'没有足够的可比较图像，未进行成对比对。')+'提取 '+ts.length+' 张候选表，'+ts.filter(x=>x.numeric>0).length+' 张含独立数值单元格，记录 '+dataFlags+' 条表格核查线索。')
  if(p.chart)say('第 18 页图 2A：两组图分别标定，从柱高估读 '+p.chart.plots.reduce((n,c)=>n+c.points.length,0)+' 项。图表读数不纳入原始样本统计。')
  if(ppv.length)say('按原文含偏倚的 PPV 公式核查表 4，'+ppv.filter(v=>v.ok).length+' / '+ppv.length+' 组与所报精度相容。该验证仅覆盖表中给出的参数组合。')
  if(verified.length||t.arithmetic.length)say('复算 '+verified.length+' 个统计检验和 '+t.arithmetic.length+' 个直接算式，'+(mismatch+t.arithmetic.filter(v=>!v.ok).length)+' 项需回到原文核对。')
  if(src.books.length)say('期刊作图表共 '+src.sheets.length+' 张工作表。复算 '+src.tests.length+' 项，其中 '+src.raw.length+' 项可从测量值重算，'+src.bad.length+' 项待核对。')
  if(!verified.length)say('仅在正文中定位到 '+t.mentions['P 值'].length+' 处 P 值表达，未找到格式和参数完整的可复算检验。需核对原始统计量、自由度、尾部方向和校正方法。')
  if(p.total>p.pages.length||p.warnings.length||missing.length)say('覆盖限制：'+(p.total>p.pages.length?'只扫描前 60 页。':'')+(p.warnings.length?'部分表格跳过，页码 '+p.warnings.join('、')+'。':'')+(missing.length?'文字稀少位置 '+missing.join('、')+'。':''))
  const focus=attachedCount(p)+traceCards(p).length+advancedTotals(p).flags.length+src.patterns.length+src.bad.length+im.bands.count+p.report.charts.findings.length+im.local.hits.length+im.count+dataFlags+diff+mismatch
  const covered=src.tests.length+im.pairs+verified.length+t.arithmetic.length+ppv.length+ts.filter(x=>x.numeric).length
  make(summary,'div',focus?'优先检查下方标记的相似图、表格和数值差异，排除排版错位、共用对照与舍入。':covered?'当前规则范围内没有标记出明确差异。':'现有材料仅支持定位文本证据，缺少可比图像或复算依据。','callout')
  const figs=part(out,'01','图像核查','整图缩略比对 · '+im.eligible+' 张可用，'+im.pairs+' 对参与。检查原向、水平与垂直翻转、旋转 180°。')
  figs.id='part0'
  make(figs,'p','局部搜索在前 10 张尺寸足够的缩略图内及图间进行，每图最多抽取 8 个纹理块（36 × 36 像素），遮去亮边后至少两个象限仍有纹理、相关系数 ≥ 0.97 且去除亮背景和行列趋势后纹理相关系数 ≥ 0.85 时保留每对最高分，最多显示 20 组。小范围或变形复用可能漏检。')
  const bands=im.bands
  make(figs,'h3','原图条带搜索 · '+bands.count+' 组候选')
  make(figs,'p','扫描 '+bands.figures+' 幅嵌入原图，自动定位 '+bands.panels+' 个横向矩形，比较同图内 '+bands.pairs+' 对。去边框、统一尺寸，搜索左右和中间窗口、四种方向及三种横向缩放。灰度和高频纹理相关系数均 ≥ 0.80 时列出，最多展示 20 组。')
  make(figs,'p','相同的泳道布局或共用对照也会产生相似图案。')
  for(const hit of bands.hits)bandView(make(figs,'div',undefined,'bandCard'),hit)
  if(!p.figures.length)make(figs,'p',xml?'可上传包含实际图版的论文 PDF 重新分析。':'未提取到嵌入位图。矢量图请通过下方的整页浏览手动框选。')
  if(im.hits.length)table(figs,['图片序号','变换','相关分数','依据'],im.hits.map(x=>[(x.a+1)+' ↔ '+(x.b+1),x.op,x.score,x.exact?'像素摘要相同':'相似候选']))
  if(p.figures.length){
    const cards=make(figs,'div',undefined,'proofGrid')
    const ids=[...new Set([...im.hits.flatMap(x=>[x.a,x.b]),...p.figures.map((_,i)=>i)])].slice(0,12)
    ids.forEach(i=>{
      const f=p.figures[i],card=make(cards,'div')
      make(card,'img').src=f.src
      make(card,'small','图像 '+(i+1)+'　·　第 '+f.page+' 页')
    })
    make(figs,'p','优先显示相似候选，最多 12 幅。相同摘要或灰度相关系数 ≥ 0.94 会提示复查。阈值尚未用独立论文集校准。')
  }
  if(!xml)button(figs,'前往图像工作台　↗',()=>{showPage('images');collapse(false);gallery(p.figures.length?0:2)})
  const tables=part(out,'02','表格与数值','按提取顺序检查重复记录、恒定值、重复片段、离群点和线性关系。图中散点、文本数字不作为实验原始数据。')
  tables.id='part1'
  chartSummary(tables,p.report.charts,true)
  chartSection(p,tables)
  if(!ts.length)make(tables,'p','没有可读表格。原始 CSV 或 Excel 可另行导入“数据分析”。')
  for(const item of ts){
    const title='第 '+item.page+' 页  /  候选表 '+(item.index+1)
    const box=detail(tables,title+'　·　'+item.shape.join(' × ')+'　·　'+item.status+'　·　'+item.findings.length+' 条线索')
    box.open=!!item.findings.length
    if(item.preview.length)table(box,item.preview[0].map((_,j)=>'列 '+(j+1)),item.preview)
    for(const f of item.findings)make(box,'p',f.kind+' · '+f.col+'　'+f.detail+' '+f.why+(f.rows.length?' 行 '+f.rows.join(', '):''))
    button(box,'检查表头与列对齐',()=>work(()=>startTable(csvFile(p.tables[item.index].rows,p.name+' '+title+'.csv'))))
  }
  if(ts.length)make(tables,'small','默认首行作为表头；若首行有多个数值则按无表头读取。每表最多展示 12 条提示。合并单元格、单位与脚注可能导致误读。')
  const eq=part(out,'03','公式与统计复算','正文识别到 '+t.formulas.length+' 个公式候选，'+verified.length+' 个具备复算参数的统计检验。')
  eq.id='part2'
  if(src.books.length){
    const jump=make(eq,'a','期刊作图表另复算 '+src.tests.length+' 项，查看附件结果 ↓')
    jump.href='#sourceResults'
  }
  if(ppv.length){
    make(eq,'h3','表 4　·　依据原文公式逐行复算')
    make(eq,'div','v = R × [(1 − β) + uβ]　　　 PPV = v / [v + α + u(1 − α)]','equation')
    make(eq,'p','原文设 α = 0.05。按每个报告值最后一位的一半作为舍入容差。此复算规则只适用于这份原版论文。')
    table(eq,['功效 1 − β','比值 R','偏倚 u','原文 PPV','复算 PPV','核对'],ppv.map(x=>[x.power,x.ratio,x.bias,x.reported,x.calc,x.ok?'相容':'待核对']))
  }
  if(t.arithmetic.length)table(eq,['出处','原算式','计算值','结果'],t.arithmetic.map(x=>[x.at,x.raw,fmt(x.calc),x.ok?'相容':'待核对']))
  if(t.checks.length)table(eq,['出处','原文','复算 P','结果'],t.checks.map(x=>[x.at,x.raw,fmt(x.prob),x.state]))
  if(t.formulas.length){
    const el=detail(eq,'公式片段 · 符号与上下标可能有提取误差')
    table(el,['出处','提取文本'],t.formulas.map(x=>[x.at,x.quote]))
  }
  make(eq,'p','自动复算支持常见 t、F、χ²、z、r 报告格式及单步数字等式。默认双尾或右尾，不推测缺失自由度，不自动证明符号推导。GRIM 需要确认原始评分为等权整数。')
  const word=part(out,'04','文本与实验证据','按表达式提取原文数值，重复出现的结果可能被多次记录。')
  word.id='part3'
  for(const [label,rows] of Object.entries(t.mentions)){
    const box=detail(word,label+'　·　'+rows.length+' 处')
    if(rows.length)table(box,['出处','匹配','上下文'],rows.slice(0,20).map(x=>[x.at,x.value,x.quote]))
    else make(box,'p','未检出符合规则的片段。')
    if(xml&&rows.length)box.open=true
  }
  const leads=Object.entries(t.leads).flatMap(([name,results])=>results.map(v=>[name,v.at,v.quote]))
  if(leads.length){
    const el=detail(word,'统计方法、对照、数据可用性与限制　·　'+leads.length+' 个片段')
    table(el,['类别','出处','原句片段'],leads)
  }
  make(word,'h3','本地语义检索')
  if(t.ai?.length)table(word,['主题','出处','候选证据'],t.ai.map(c=>[c.label,c.at,c.passage]))
  else make(word,'p',t.ai===null?'模型暂不可用，已保留关键词筛查。':'没有检索到适合展示的语句。')
  make(word,'p','按页面提取主题候选并排序，每个主题最多展示 3 页。每类数值最多统计 300 处、展示前 20 处。语义关联须结合原文理解。')
  renderCross(out,p)
  renderAttached(out,p)
  renderSources(out,p)
  renderGeo(out,p)
  const sources=part(out,'05','来源与核查范围',scope+'　·　'+t.characters.toLocaleString()+' 字符')
  make(sources,'p','检查主文可读内容及本次载入的附件和矩阵。'+(xml?'作者稿由 PMC 作者手稿数据集提供，未读取期刊图版。':'PDF 最多扫描 60 页、每页 18,000 字符、100 幅嵌入图和 40 张候选表。仅尝试识别条带旁的文字，标签可能读错。'))
  if(known||xml||p.chart){
    const a=make(sources,'a',(xml||p.chart)?'PMC4254633 · Melo et al. (2014) ↗':'© 2005 John P. A. Ioannidis · PLOS Medicine · CC BY ↗')
    a.href=(xml||p.chart)?originalAuthors:originalOpen;a.target='_blank'
  }
  make(sources,'small','PaperCheck 1.2　·　SHA-256　'+sha)
}
$('#print').onclick=()=>{document.body.classList.remove('briefPrint');window.print()}
$('#briefPrint').onclick=()=>{document.body.classList.add('briefPrint');window.print()}
$('#htmlExport').onclick=()=>{
  const copy=$('#whole').cloneNode(true)
  copy.querySelector('#technicalReport').open=true
  copy.querySelectorAll('.reportStage select').forEach((s,i)=>s.replaceWith(document.createTextNode(document.querySelectorAll('#whole .reportStage select')[i]?.selectedOptions[0]?.textContent||'')))
  copy.querySelectorAll('button, .readerGallery select').forEach(b=>b.remove())
  const css=Array.from(document.styleSheets).flatMap(s=>Array.from(s.cssRules)).map(r=>r.cssText).join('\n')
  download('html','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PaperCheck · 论文核查报告</title><style>'+css+'</style><main style="padding:3%;margin:auto">'+copy.outerHTML+'</main>')
}
let closed=[]
window.onbeforeprint=()=>{closed=Array.from(document.querySelectorAll('#whole details:not([open])'));closed.forEach(d=>d.open=true)}
window.onafterprint=()=>{closed.forEach(d=>d.open=false);document.body.classList.remove('briefPrint')}

