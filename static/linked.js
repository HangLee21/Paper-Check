function linkedCounts(p){
  return {hits:p.cross.reduce((s,c)=>s+c.total,0),samples:p.matrices.reduce((s,m)=>s+m.samples.length,0),
    neighbors:p.matrices.flatMap(m=>m.neighbors).length,flags:p.matrices.flatMap(m=>m.flags).length}
}
async function addLinked(p,files=[],initial=false){
  const progress=s=>$('#loadLabel').textContent=s
  const post=async(body,name)=>{
    try{
      const data=await api('linked/geo',body)
      for(const m of data.matrices)if(!p.matrices.some(v=>v.sha===m.sha))p.matrices.push(m)
      p.linkErrors.push(...data.errors.map(x=>name+' · '+x))
    }catch(e){p.linkErrors.push(name+' · '+e.message)}
  }
  if(initial){
    for(const item of p.accessions.slice(0,3)){
      progress('读取 '+item.id+' 的表达矩阵，检查重复与分组…')
      const f=new FormData()
      f.set('id',item.id);f.set('online',$('#onlineGeo').checked?'1':'0')
      await post(f,item.id)
    }
    if(p.accessions.length>3)p.linkErrors.push('仅自动处理前三个 GEO 编号，其他矩阵可单独导入。')
  }
  for(const file of files){
    if(window.reviewSignal?.aborted)throw new DOMException('已取消','AbortError')
    const f=new FormData()
    if(/\.(xlsx|csv|tsv|json)$/i.test(file.name)){
      try{await attachTable(p,file,progress)}catch(e){p.linkErrors.push(file.name+' · '+e.message)}
    }else if(/\.pdf$/i.test(file.name)){
      progress('正在比对 '+file.name+' 的图像与条带…')
      f.set('paper',p.file);f.set('other',file)
      try{
        const r=await api('linked/compare',f)
        if(!p.cross.some(c=>c.sha===r.sha))p.cross.push({...r,file,name:file.name})
      }catch(e){p.linkErrors.push(file.name+' · '+e.message)}
    }else{
      progress('正在检查 '+file.name)
      f.set('matrix',file)
      await post(f,file.name)
    }
  }
}
for(const [key,input] of [['addDocs','docFiles'],['addGeo','geoFiles']]){
  $('#'+key).onclick=()=>$('#'+input).click()
  $('#'+input).onchange=e=>{
    const files=Array.from(e.target.files),p=selectedReport()
    e.target.value=''
    if(!files.length||!p)return
    work(async()=>{
      $('#loading').hidden=false
      $('#loadName').textContent=p.name
      try{
        await addLinked(p,files)
        if(key==='addGeo')$('#backNumbers').click()
        p.saved=false
        syncLinked(p)
        renderImageReader(p)
        showPage(key==='addGeo'?'numbers':'images')
      }finally{$('#loading').hidden=true}
    })
  }
}
function syncLinked(p){
  const {samples,hits}=linkedCounts(p)
  $('#linkedStatus').textContent=materialSummary(p)
  updateOpenPapers(p)
  const root=$('#crossArea')
  root.replaceChildren()
  renderCross(root,p)
  for(const s of p.linkErrors)make(root,'p',s,'error')
}
function openOther(file,page){
  const url=URL.createObjectURL(file)
  window.open(url+'#page='+page,'_blank','noopener')
  setTimeout(()=>URL.revokeObjectURL(url),180000)
}
function renderCross(root,p){
  for(const cross of p.cross){
    const box=make(root,'article',undefined,'linked')
    make(box,'small','CROSS-DOCUMENT    /    论文与附件中的相似图片')
    make(box,'h2',cross.name+' · '+cross.total+' 组候选')
    make(box,'p','主文与附件分别有 '+cross.pages.join('、')+' 页。每份最多检查前 200 页。比较 '+cross.full+' 对嵌入图，精查 '+cross.tried+' 个候选窗口。'+(!cross.total?'在可比范围内未发现达标相似图。':'仅显示前 16 组。相似图案可能来自共同实验条件、版式或重复使用的对照。'))
    make(detail(box,'这些图片是怎样找出来的？'),'small','嵌入图相关 ≥ 0.97。条带窗口的灰度、纹理和去行均值相关均 ≥ 0.86，至少有三个亮度谷。另比较连续四个深色区域，逐个相关至少 0.78，均值至少 0.89，整体至少 0.90。图旁文字只作提示，可能读错。以上规则均未独立校准。')
    if(cross.extended){
      const more=detail(box,'扩展检索 · '+cross.extendedTotal+' 组局部相似')
      make(more,'p','双向比较 '+cross.extendedTests+' 个窗口，尝试缩放、翻转和旋转。规则排列的条带容易相似，仅供查找局部图案。最多显示前 16 组。'+(cross.extendedCapped?'部分搜索已达到计算上限。':''))
      const list=expandedGallery(p).filter(e=>e.c===cross)
      if(list.length)readerGallery(more,p,list)
    }
    cross.hits.forEach((h,i)=>{
      const item=make(box,'div',undefined,'linkedPair')
      make(item,'h3',String(i+1).padStart(2,'0')+'　主文第 '+h.page+' 页　↔　附件第 '+h.other+' 页')
      if(h.labels?.every(Boolean))make(item,'p','图旁文字识别（请对照原图） · '+h.labels.join(' ↔ '))
      if(h.lanes)make(item,'p','连续四个深色区域外形相近。逐个相关系数为 '+h.lanes.scores.join('、')+'，方向为'+h.lanes.direction+'。')
      make(detail(item,'查看比对分数'),'p',h.kind+' · '+h.direction+' · 灰度 '+h.score+(h.texture!=null?' · 纹理 '+h.texture+' · 去行均值 '+h.detail:''))
      make(item,'p','红框是论文中的位置，蓝框是附件中的位置。请留意图案相似但名称不同的地方。')
      const row=make(item,'div',undefined,'crossViews')
      h.views.forEach((src,j)=>{
        const col=make(row,'div')
        const img=make(col,'img');img.src=src;img.alt=j?'附件蓝框':'主文红框'
        button(col,j?'打开附件原页 ↗':'打开主文原页 ↗',()=>j?openOther(cross.file,h.other):openPage(h.page))
      })
    })
    make(detail(box,'文件校验码'),'small','SHA-256 · '+cross.sha)
  }
}
function heatmap(root,m){
  const n=m.order.length
  const frame=make(root,'div',undefined,'heatWrap')
  const grid=make(frame,'div',undefined,'heatGrid')
  grid.style.setProperty('--cols',n)
  grid.style.gridTemplateColumns='30px repeat('+n+', minmax(18px,1fr))'
  const labels=make(frame,'div',undefined,'sampleList')
  const key=i=>String(i+1).padStart(2,'0')
  const caption=make(root,'p','编号按参与样本的矩阵列顺序，行列按聚类重排。点选色块可查看系数。')
  make(grid,'span')
  for(const i of m.order)make(grid,'span',key(i))
  for(const i of m.order){
    const a=m.samples[i]
    make(grid,'span',key(i))
    make(labels,'div',key(i)+'　'+a.id+' · '+a.title)
    for(const j of m.order){
      const b=m.samples[j],r=m.cor[i][j]
      const cell=make(grid,'i');cell.tabIndex=0
      cell.title=a.id+' ↔ '+b.id+'　r = '+r
      cell.setAttribute('aria-label',cell.title)
      const color=r<0?'12':'171'
      cell.style.background='hsl('+color+' 45% '+(97-73*Math.abs(r)**3)+'%)'
      cell.onmouseenter=cell.onclick=cell.onfocus=()=>caption.textContent=cell.title+'　'+a.title+' / '+b.title
    }
  }
  make(root,'small','Pearson 相关 · 红色为负，青色为正，颜色越深绝对值越高。对角线为样本自身。聚类使用 1 − r 的平均连接法。')
}
function projectRefs(p){
  const found=new Map()
  for(const [i,text] of (p.texts||[]).entries()){
    for(const match of text.matchAll(/\b(?:PRJ(?:NA|EB|DB)\d{4,}|PXD\d{6}|[SED]RP\d{5,})\b/gi)){
      const id=match[0].toUpperCase()
      if(!found.has(id)){
        const protein=id.startsWith('PXD'),project=id.startsWith('PRJ')
        const url=protein?'https://proteomecentral.proteomexchange.org/cgi/GetDataset?ID=':project?'https://www.ncbi.nlm.nih.gov/bioproject/':'https://www.ncbi.nlm.nih.gov/sra/?term='
        found.set(id,{id,url:url+id,type:protein?'蛋白质组':project?'生物研究项目':'测序研究',pages:[]})
      }
      const pages=found.get(id).pages
      if(!pages.includes(i+1))pages.push(i+1)
    }
  }
  return [...found.values()]
}
function renderSources(root,p){
  traceDetails(root,p)
  renderPublisher(root,p)
  const refs=projectRefs(p)
  if(!refs.length)return
  const box=make(root,'article',undefined,'linked')
  make(box,'small','数据来源　 /　 原文提到的公开项目')
  make(box,'h2',(p.publisher?.books.length?'另有 ':'找到 ')+refs.length+' 个项目编号，未下载这些项目的原始记录')
  make(box,'p',p.publisher?.books.length?'上面的复算使用期刊 Excel。这里列出的是论文另外提到的数据库项目。':'点击编号查看项目和可下载的数据。')
  for(const r of refs){
    const row=make(box,'p')
    const a=make(row,'a',r.id+' ↗')
    a.href=r.url;a.target='_blank';a.rel='noopener'
    make(row,'span','　'+r.type+'　·　第 '+r.pages.join('、')+' 页')
  }
  make(box,'small','编号可能指向本文或引用的研究。若有整理好的测量表，可导入 CSV 或 Excel 单独检查。')
}
function renderGeo(root,p){
  if(!p.matrices.length&&!p.accessions.length&&!p.linkErrors.length)return
  const box=make(root,'article',undefined,'linked')
  make(box,'small','数据来源　 /　 GEO 格式的实验表')
  const {samples,flags,neighbors}=linkedCounts(p)
  make(box,'h2',samples?'读到 '+p.matrices.length+' 张实验表，共 '+samples+' 个样本':'尚未读到可比较的实验表')
  for(const id of p.accessions){
    const a=make(box,'a',id.id+' · 主文第 '+id.page+' 页 ↗　')
    a.href='https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc='+id.id;a.target='_blank';a.rel='noopener'
  }
  for(const s of p.linkErrors)make(box,'p',s,'error')
  if(!p.matrices.length)return
  make(box,'p',(p.matrices.every(m=>m.local||m.url)?'数据来自 GEO 公开的实验表。':'这里读取的是单独提供的实验表。')+'每列是一个样本，每行是一项检测。数值表示处理后的信号强度。')
  make(box,'p',flags?'共发现 '+flags+' 条样本质量线索。':'没有发现两列数据完全相同，也没有样本被标记为明显偏离其他样本。')
  renderPairSimulation(box,p)
  const comparable=p.matrices.reduce((s,m)=>s+m.groups.reduce((t,g)=>t+(g.ids.length<m.samples.length?g.ids.length:0),0),0)
  if(neighbors)make(box,'p','能进行组内外比较的 '+comparable+' 个样本中，'+neighbors+' 个样本跟其他组的某个样本更像。程序按名字猜测分组，实验条件和测量时间也可能影响结果。')
  const example=p.matrices.find(m=>m.neighbors.length)
  if(example){
    const v=example.neighbors[0],name=id=>example.samples.find(s=>s.id===id)?.title||id
    make(box,'h3','举例看懂一条提示')
    make(box,'p','把 '+name(v.sample)+' 的 '+example.used.toLocaleString()+' 项检测结果放在一起，看看它和哪个样本的变化最接近。')
    table(box,['比较对象','样本名称','相似程度'],[['同组中最像的',name(v.within),v.same],['其他组中最像的',name(v.other),v.different]])
    make(box,'p','这个分数越接近 1，变化越相似。其他组的分数更高就会提示，哪怕只高一点。')
  }
  make(detail(box,'样本是怎样比较的？'),'small','仅分析处理后的表达矩阵。按平台分开，排除含缺失、非数值或超范围值的行及恒定列。至少 6 个样本且 MAD 非零时，检查最近邻距离是否超过中位数加 3.5 倍修正 MAD。分组与批次可造成差异。')
  for(const m of p.matrices){
    const item=detail(box,m.platform+' · '+m.samples.length+' 个样本　查看热力图和检测明细')
    item.className='geoSet'
    make(item,'h3',m.platform+'　/　'+m.samples.length+' 个样本')
    make(item,'p',m.used.toLocaleString()+' / '+m.rows.toLocaleString()+' 行特征参与 · '+m.groups.length+' 个推测重复组 · '+(m.local?'GEO 公开矩阵 · 本地副本':m.url?'NCBI 在线获取':'本地上传'))
    if(m.url){const a=make(item,'a','下载 GEO 矩阵 ↗');a.href=m.url}
    if(m.omitted.length)make(item,'p','恒定列已排除 '+m.omitted.join('、'))
    for(const flag of m.flags)make(item,'p',flag,'signalRow')
    if(m.neighbors.length){
      const compare=detail(item,'分组线索 · '+m.neighbors.length+' 个样本更接近组外样本')
      compare.open=false
      table(compare,['样本','最近组内样本','组内 r','最近组外样本','组外 r','差值'],m.neighbors.map(v=>[v.sample,v.within,v.same,v.other,v.different,fmt(v.different-v.same)]))
    }
    make(item,'p','每个方格代表两个样本。颜色越深，它们的变化关系越强。沿对角线的格子是样本自己与自己比较，可忽略。')
    heatmap(item,m)
    if(m.contrasts.length){
      const d=detail(item,'表达差异的方向一致性 · '+m.contrasts.length+' 组对照')
      make(d,'p','依据标题末尾的重复编号推测分组，未验证样本独立性。若 B 组所有样本值均高于或低于 A 组所有样本，该行计入同向。这里统计变化方向，未做显著性检验。最多展示 120 对。')
      table(d,['A 组','B 组','B 全高','B 全低','重叠或并列'],m.contrasts.map(c=>[c.a,c.b,c.up,c.down,c.n-c.up-c.down]))
    }else make(item,'p','未识别到两个各含至少两个样本的组，跳过组间方向检查。')
    make(detail(item,'数据来源与校验码'),'small',m.name+' · SHA-256 '+m.sha)
  }
}

function sourceStats(p){
  const books=p.publisher?.books||[]
  const sheets=books.flatMap(b=>b.sheets.map(s=>({...s,book:b})))
  const tests=sheets.flatMap(s=>s.tests.map(t=>({...t,sheet:s.sheet,book:s.book})))
  const raw=tests.filter(t=>t.raw)
  const bad=tests.filter(t=>!t.ok||t.raw&&!t.raw.ok)
  const runs=sheets.flatMap(s=>(s.groups||[]).map(g=>({...g,sheet:s.sheet,book:s.book})))
  const patterns=runs.flatMap(g=>g.flags.map(f=>({...f,g})))
  return {books,sheets,tests,raw,bad,runs,patterns}
}
function renderPublisher(root,p){
  if(!p.publisher)return
  const {books,sheets,tests,raw,bad,runs,patterns}=sourceStats(p)
  const box=make(root,'article',undefined,'linked sourceBooks')
  if(root.id==='technicalReport')box.id='sourceResults'
  make(box,'small','数据来源　 /　 期刊随论文发布的 Excel')
  make(box,'h2',books.length?'读到 '+books.length+' 份作图数据，共 '+sheets.length+' 张工作表':'未读到可用的作图表')
  const link=(parent,text,url)=>{
    const a=make(parent,'a',text+' ↗')
    a.href=url;a.target='_blank';a.rel='noopener'
  }
  link(box,'核对论文和附件','https://www.nature.com/articles/'+p.publisher.article)
  for(const msg of p.publisher.errors)make(box,'p',msg)
  const m=p.publisher.measures
  const checks=p.publisher.evidence
  if(checks)make(box,'p','图注检验匹配到 '+checks.panels+' 个双组面板，识别到 '+checks.thresholds+' 条体积终点约束。仅比较能定位到具体工作表的记录。')
  if(checks?.limited)make(box,'p','部分线索达到展示上限，每类最多保留 100 条。')
  if(m&&books.length){
    make(box,'p',m.blocks?'识别 '+m.blocks+' 个按时间记录的实验组，检查 '+m.windows+' 段高精度数列，发现 '+m.matches.length+' 处成组同值、'+m.growth.length+' 组增长同步。':'未识别到带时间轴和重复组名的实验区块，本次未做分组轨迹比对。')
    if(m.limited)make(box,'p','已达到比对或展示上限，只列出部分结果。')
  }
  renderAdvanced(box,advancedTotals(p))
  if(runs.length){
    const time=runs.filter(g=>g.role==='time').length
    make(box,'h3','单组数据筛查 · '+patterns.length+' 条提示')
    make(box,'p','检查了 '+(runs.length-time)+' 段数值和 '+time+' 段时间记录。每段至少 12 个连续数值、5 个不同取值。时间列单独检查顺序。')
    for(const f of patterns){
      make(box,'b',f.kind+'　'+f.g.sheet+' · '+f.g.cells)
      make(box,'p',f.detail+' '+f.why)
      link(box,'查看这份 Excel',f.g.book.url)
    }
    const list=detail(box,'查看各段位置和前六个值')
    make(list,'p','按列读取，遇到空格、文字或首列的新分组标签时分段。检查小数集中、固定增减、循环波动及整体平移。')
    table(list,['工作表','范围','类型','数量','开头数值'],runs.map(g=>[g.sheet,g.cells,g.role==='time'?'时间':'数值',g.n,g.sample.map(fmt).join('、')]))
  }
  if(tests.length){
    make(box,'h3',bad.length?bad.length+' 项计算需要核对':tests.length+' 项统计结果与表中的计算条件相符')
    make(box,'p','我们用表中报告的统计量重新计算了 '+tests.length+' 个 P 值。'+(raw.length?'其中 '+raw.length+' 项还能找到两组测量值，可以从头再算一次。':'其余测量记录未能自动配对。'))
    const first=raw.find(t=>!t.raw.ok)||raw[0]
    if(first){
      const r=first.raw
      make(box,'h3','看一个例子　·　'+first.sheet+'　'+r.label)
      make(box,'p','每行是一组。中间一列是表中列出的测量值，后两列比较作者和程序算出的平均数。单位沿用原表 '+r.unit+'。')
      table(box,['原表组名','测量值（约）','作者平均数','程序平均数'],r.names.map((n,i)=>[n,r.values[i].map(x=>+x.toPrecision(5)).join('、'),r.reported[i],+r.means[i].toPrecision(5)]))
      make(box,'p','两组差异的检验结果（P 值）原表为 '+first.p+'，从测量值重算约为 '+first.raw.calc.toPrecision(4)+'。'+(r.ok?'均值和 P 值在原表精度内相符。':'均值或 P 值有差异，请核对分组和计算方法。'))
      link(box,'打开原表 · '+first.sheet+' · '+r.cells,first.book.url)
    }
    const d=detail(box,'查看全部 '+tests.length+' 项复算及单元格位置')
    d.open=!!bad.length
    make(d,'p','只复算明确标为双尾的 t 检验，考虑统计量和 P 值的舍入。直接用测量值复算时，按同名项目、分组和自由度匹配，采用等方差独立样本 t 检验。')
    table(d,['工作表','统计量 → P 值','原表 P','按统计量算','按测量值算','结果'],tests.map(t=>[t.sheet,t.stat+' → '+t.cell,t.p,+t.calc.toPrecision(5),t.raw?t.raw.cells+' · '+t.raw.calc.toPrecision(5):'未配对',bad.includes(t)?'待核对':'相符']))
  }else if(books.length)make(box,'p','没有读到可复算的双尾 t 检验。无法据此评价其他统计结果。')
  const list=detail(box,'查看附件清单和检查范围')
  for(const b of books){
    const line=make(list,'p')
    link(line,b.label,b.url)
    make(line,'span','　'+b.sheets.length+' 张表 · 复算 '+b.sheets.reduce((n,s)=>n+s.tests.length,0)+' 项')
    make(line,'small','　SHA-256 '+b.sha)
  }
  for(const b of p.publisher.other){
    const line=make(list,'p')
    link(line,b.label,b.url)
    make(line,'span','　仅列出附件，未纳入本次作图表复算')
  }
}
