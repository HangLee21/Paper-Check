function pairsFor(p){
  const im=p.report.images
  const pairs=[...im.hits,...im.local.hits].sort((a,b)=>b.score-a.score).map(h=>{
    const views=[h.a,h.b].map((id,i)=>{
      const f=p.figures[id]
      return {page:f.page,name:'图像 '+(id+1),fraction:h.boxes?.[i]||f.box}
    })
    return {views,crops:h.crops,title:h.a===h.b?'第 '+views[0].page+' 页 · 同图的 A、B 两处局部':(h.boxes?'局部':'整图')+' · '+views.map(v=>'第 '+v.page+' 页 '+v.name).join(' ↔ '),note:h.op+' · 缩略图相关系数 '+h.score.toFixed(3)}
  })
  for(const hit of im.bands.hits){
    const views=hit.boxes.map((fraction,i)=>({page:hit.page,name:'条带 '+hit.ids[i],fraction}))
    pairs.push({views,title:bandTitle(hit),note:bandNote(hit),band:hit})
  }
  return pairs
}
function bandTitle(h){return '第 '+h.page+' 页 · 图像 '+(h.a+1)+' · 区域 '+h.ids.join(' ↔ ')}
function bandNote(h){return h.op+' · 灰度 '+h.score.toFixed(3)+' · 纹理 '+h.texture.toFixed(3)}
function bandView(box,h){
  box.replaceChildren()
  make(box,'h3',bandTitle(h))
  if(h.labels?.every(Boolean))make(box,'p','图旁文字识别（请对照原图） · '+h.labels.join(' ↔ '))
  make(box,'p',bandNote(h)+' · 横向缩放 '+h.scale+' 倍')
  const row=make(box,'div',undefined,'bandGrid')
  for(const [src,label] of [[h.context,'原图位置 · 红框 A，蓝框 B'],[h.preview,'对齐窗口 · 上图 A，下图为变换后的 B']]){
    const cell=make(row,'div')
    make(cell,'small',label)
    const image=make(cell,'img');image.src=src;image.alt=label
  }
  make(box,'small','原图像素框（左、上、宽、高）　'+h.native.map(r=>r.map(Math.round).join(', ')).join('  /  '))
}
async function applyPair(p,item){
  reset()
  for(const [i,v] of item.views.entries()){
    const side=sides[i]
    await loadFile(side,p.file,v.page)
    const dims=[side.img.width,side.img.height]
    const box=v.box||v.fraction.map((n,j)=>Math.round(n*dims[j%2]))
    if(item.band){
      for(let k=0;k<2;k++){
        if(box[k+2]<16){box[k]=Math.max(0,Math.min(dims[k]-16,box[k]-Math.floor((16-box[k+2])/2)));box[k+2]=16}
      }
    }
    const [x,y,w,h]=box
    const a=Math.max(0,x-45),b=Math.max(0,y-45)
    side.viewport=[a,b,Math.min(dims[0]-a,w+90),Math.min(dims[1]-b,h+90)]
    side.box=box
    side.find('.label').value=v.name
    side.draw()
  }
  if(item.band){
    const section=$('#bandInfo')
    section.hidden=false
    bandView(section,item.band)
    make(section,'p','上方来自原图自动扫描。下方可另选区域做手动比对，页面渲染、最小框尺寸和缩放方式不同，分数可能变化。')
    status('已定位候选区域。需要手动比较时可拖动选框。')
    return
  }
  await compare()
}
function inspectPair(p,item){
  $('#manual').open=true
  showPage('images')
  work(async()=>{await applyPair(p,item);$(item.band?'#bandInfo':'#pair').scrollIntoView({block:'center'})})
}
function recommendations(p){
  const box=$('#recommend')
  box.replaceChildren()
  renderImageReader(p)
  const list=pairsFor(p),auto=list
  make(box,'h2','自动推荐 · '+auto.length+' 组相似候选')
  make(box,'p',(!auto.length?'本次未发现达到阈值的图像组合。':'已定位第一组候选。条带分数反映灰度和纹理的相似程度。'))
  if(list.length){
    const grid=make(box,'div',undefined,'choices')
    for(const item of list){
      const b=button(grid,'',()=>inspectPair(p,item))
      make(b,'strong',item.title)
      make(b,'small',item.note)
    }
  }
  button(box,'手动选区 ↓',()=>{if($('#drawer').hidden)$('#fold').click();$('#library').scrollIntoView({block:'start'})})
}
function mathRows(p){
  const t=p.report.text
  return [...t.checks.filter(v=>v.prob!==undefined).map(v=>[v.at,v.raw,fmt(v.prob),v.state]),
    ...t.arithmetic.map(v=>[v.at,v.raw,fmt(v.calc),v.ok?'相容':'待核对']),
    ...p.report.tables.flatMap(t=>(t.ppv||[]).map(v=>['第 '+t.page+' 页','PPV = '+v.reported,v.calc,v.ok?'相容':'待核对']))]
}
function overview(out,p){
  const {text:t,images:im,tables}=p.report
  const pairs=pairsFor(p)
  const rows=mathRows(p)
  const alerts=rows.filter(v=>v[3]==='待核对')
  const flags=tables.flatMap(v=>v.findings.map(f=>[v,f]))
  const extra=linkedCounts(p)
  const src=sourceStats(p)
  const count=attachedCount(p)+traceCards(p).length+advancedTotals(p).flags.length+src.patterns.length+src.bad.length+extra.flags+extra.hits+pairs.length+alerts.length+flags.length+p.report.charts.findings.length
  const block=make(out,'article',undefined,'digest')
  const covered=src.tests.length||extra.samples||im.pairs||im.local.eligible||rows.length||tables.some(v=>v.numeric)
  make(block,'small','01    /    AUTOMATED SCREENING')
  make(block,'h2',count?'自动筛查发现 '+count+' 条线索':covered?'已检查的项目中未发现明显异常':'可比数据不足，暂时无法判断')
  make(block,'p','整图比对 '+im.pairs+' 对，局部扫描 '+im.local.eligible+' 幅，条带比对 '+im.bands.pairs+' 对，正文数值表 '+tables.filter(v=>v.numeric).length+' 张，正文复算 '+rows.length+' 项。'+(src.books.length?'另复算 '+src.tests.length+' 项期刊作图表结果。':'')+(!t.checks.some(v=>v.prob!==undefined)&&t.mentions['P 值'].length?'文中 '+t.mentions['P 值'].length+' 处 P 值未匹配到格式完整的检验参数。':''))
  if(p.extraTables?.length)make(block,'p','自行关联的工作表 '+p.extraTables.length+' 张，'+attachedCount(p)+' 条提示。')
  if(p.matrices.length||p.cross.length){
    const note=make(block,'div',undefined,'linkSummary')
    make(note,'strong','跨文件 '+extra.hits+' 组候选　·　GEO '+extra.samples+' 个有效样本，'+extra.flags+' 条重复或孤立线索，'+extra.neighbors+' 条分组提示')
    if(p.cross.length)button(note,'查看跨文件比对 →',()=>showPage('images'))
    if(p.matrices.length)button(note,'查看表达矩阵 →',()=>{$('#backNumbers').click();showPage('numbers')})
  }
  for(const error of p.linkErrors)make(block,'p',error,'error')
  if(im.bands.count)make(block,'p','条带相似仅供定位。相同的泳道布局、共同对照或相似实验条件也可能产生高分。')
  for(const pair of pairs){
    const line=make(block,'div',undefined,'issue')
    make(line,'b',pair.title);make(line,'span',pair.note)
    button(line,'查看选区 ↗',()=>inspectPair(p,pair))
  }
  if(alerts.length)table(block,['出处','原文','复算值','结果'],alerts)
  for(const [v,f] of flags)make(block,'p','第 '+v.page+' 页 · 表 '+(v.index+1)+' · '+f.kind+'　'+f.col+' '+f.detail+' '+f.why)
  for(const f of p.report.charts.findings)dataFinding(block,f)
  button(block,'查看数据分析 →',()=>showPage('numbers'))
}
function paintSearch(r,p,one=0){
  const box=$('#evidence')
  box.replaceChildren()
  answerQuestion(box,p,one)
  make(box,'p','检索 '+r.pages+' 页 · '+r.total+' 个片段 · '+(r.semantic?'关键词与本地语义排序':'关键词检索')+' · '+r.results.length+' 条结果')
  if(!r.results.length)make(box,'p','没有匹配的原文。可尝试英文术语或缩短关键词。')
  for(const v of r.results){
    const card=make(box,'article'),page=one||v.page
    make(card,'h3',v.label+'　·　'+p.labels[page-1])
    make(card,'p',v.passage)
    button(card,'打开第 '+page+' 页 ↗',()=>openPage(page))
  }
}

$('#caseNav').textContent='核查报告'
$('#open-home').after($('#caseNav'))
$('#brand').onclick=()=>showPage('home')

