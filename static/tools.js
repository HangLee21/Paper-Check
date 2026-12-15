const papers=[]
let tableFile, analysis, targetSide=0
function make(parent,tag,text,cls){
  const el=document.createElement(tag)
  if(text!==undefined)el.textContent=text
  if(cls)el.className=cls
  parent.append(el)
  return el
}
function button(parent,text,fn){
  const el=make(parent,'button',text)
  el.onclick=fn
  return el
}
function tab(i){
  showPage(i?'numbers':'images')
  $('#images').hidden=!!i
  $('#numbers').hidden=!i
  Array.from($('#tabs').children).forEach((b,k)=>b.classList.toggle('active',i===k))
}
Array.from($('#tabs').children).forEach((b,i)=>b.onclick=()=>tab(i))
function notify(s,err=false){
  $('#notice').textContent=s
  $('#notice').className=err?'error':''
}
function work(fn){
  return task(async()=>{
    try{await fn()}catch(e){notify(e.message,true);status(e.message,true);$('#dataStatus').textContent=e.message}
  })
}
function csvFile(rows,name){
  return new File([rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n')],name,{type:'text/csv'})
}
async function choose(p,item,i){
  $('#bandInfo').hidden=true
  tab(0)
  await loadFile(sides[i],p.file,item.page)
  const s=sides[i]
  if(item.box){
    const dims=[s.img.width,s.img.height]
    s.box=item.box.map((v,k)=>Math.floor(v*dims[k%2]))
    s.viewport=s.box.slice()
    s.draw()
  }
  targetSide=1-i
  notify('已放入 '+'AB'[i]+'，再选择另一侧即可比对。')
}
function gallery(mode){
  const p=papers[$('#paper').selectedIndex]
  const g=$('#gallery')
  g.replaceChildren()
  const list=[p.figures,p.tables,p.pages][mode]
  const labels=['图片','表格','页']
  Array.from($('#modes').children).forEach((b,i)=>{
    b.classList.toggle('active',i===mode)
    b.textContent=['提取图片','候选表格','整页浏览'][i]+' '+[p.figures,p.tables,p.pages][i].length
  })
  $('#counts').textContent='共 '+p.total+' 页，自动扫描前 '+p.pages.length+' 页，最多 100 个嵌入图和 40 个有边框表格。矢量图或扫描页可整页框选，表格请先核对错列和表头。'+(p.warnings.length?' 部分表格未提取，页码 '+p.warnings.join('、'):'')
  if(!list.length)make(g,'p','未提取到此类内容，请切换整页浏览。')
  list.forEach((item,k)=>{
    const card=make(g,'div',undefined,'card')
    const title='第 '+item.page+' 页'+(mode===2?'':' · '+labels[mode]+' '+(k+1))
    make(card,'b',title)
    if(mode===1){
      make(card,'div',item.rows.slice(0,3).map(r=>r.slice(0,5).join('  ·  ')).join('\n'),'excerpt')
      button(card,'分析 '+item.rows.length+' 行',()=>work(async()=>{
        collapse(true)
        await startTable(csvFile(item.rows,p.file.name+' '+title+'.csv'))
      }))
    }else{
      make(card,'img').src=item.src
      const bar=make(card,'div',undefined,'row')
      for(const i of [0,1])button(bar,'放入 '+'AB'[i],()=>work(()=>choose(p,item,i)))
      if(item.digest){
        const other=list.findIndex(t=>t.digest===item.digest)
        if(other<k)make(card,'small','与图片 '+(other+1)+' 像素摘要相同')
      }
    }
  })
}
function collapse(v){
  $('#drawer').hidden=v
  $('#fold').textContent=v?'展开':'收起'
}
$('#fold').onclick=()=>collapse(!$('#drawer').hidden)
Array.from($('#modes').children).forEach((b,i)=>b.onclick=()=>gallery(i))
$('#paper').onchange=()=>gallery(papers[$('#paper').selectedIndex].figures.length?0:2)
async function ingest(file){
  const head=new Uint8Array(await file.slice(0,1024).arrayBuffer())
  if(new TextDecoder().decode(head).includes('%PDF-') || /\.pdf$/i.test(file.name)){
    await reviewFile(file)
  }else if(head[0]===137 || head[0]===255&&head[1]===216 || /\.(png|jpe?g)$/i.test(file.name)){
    tab(0)
    $('#manual').open=true
    await loadFile(sides[targetSide],file)
    notify('已导入图片到 '+'AB'[targetSide]+'。')
    targetSide=1-targetSide
  }else if(/\.gz$/i.test(file.name)||new TextDecoder().decode(head).includes('!Series_')){
    const r=new FormData()
    r.set('matrix',file)
    const data=await api('linked/geo',r)
    const root=$('#paperNumbers')
    root.hidden=false
    root.replaceChildren()
    $('#backNumbers').hidden=!selectedReport()
    $('#settings').hidden=$('#analysis').hidden=$('#checks').hidden=true
    $('#dataStatus').textContent=''
    renderGeo(root,{accessions:[],cross:[],matrices:data.matrices,linkErrors:data.errors})
    showPage('numbers')
    notify('独立 GEO 矩阵 · 未写入论文报告。使用“关联数据表”可关联当前论文。')
  }else await startTable(file)
}
async function processFiles(files){
  const items=Array.from(files)
  await work(async()=>{
    const main=items.find(f=>/\.pdf$/i.test(f.name))
    if(items.length>1&&main&&items.every(f=>/\.(pdf|txt|gz|xlsx|csv|tsv|json)$/i.test(f.name))){
      return reviewFile(main,false,items.filter(f=>f!==main))
    }
    if(items.length>1)targetSide=0
    for(const f of items){
      if(items.length>1 && /\.(xlsx|csv|tsv|json)$/i.test(f.name))throw Error('每次分析一份数据表，请单独导入。')
      await ingest(f)
    }
  })
}
$('#drop').onclick=()=>$('#files').click()
$('#drop').onkeydown=e=>{if(e.key==='Enter')$('#files').click()}
$('#files').onchange=e=>{processFiles(e.target.files);e.target.value=''}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length)processFiles(e.dataTransfer.files)}
$('#remote').onsubmit=e=>{
  e.preventDefault()
  work(async()=>{
    notify('正在读取公开链接…')
    if(/^(?:https?:\/\/(?:dx\.)?doi\.org\/)?10\.1016\/j\.ccell\.2014\.09\.005$|^https?:\/\/pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC4254633\/?$/i.test($('#url').value.trim()))return loadMelo()
    const f=new FormData()
    f.set('url',$('#url').value)
    const {src,name}=await api('fetch',f)
    await ingest(new File([await (await fetch(src)).blob()],name))
  })
}
function table(parent,header,rows){
  const grid=make(make(parent,'div',undefined,'scroll'),'table')
  const tr=make(grid,'tr')
  header.forEach(s=>make(tr,'th',s))
  rows.forEach(row=>{
    const line=make(grid,'tr')
    row.forEach(value=>make(line,'td',value??'—'))
  })
}
function fmt(v){return v==null?'—':Number(v.toPrecision(7))}
function drawStats(r){
  const root=$('#output')
  root.replaceChildren()
  const head=make(root,'article',undefined,'dataLead')
  make(head,'small','独立分析 · 不计入论文报告　/　'+r.file+'　/　'+r.sheet+'　·　'+r.count+' 行')
  const signals=tableSignals(r)
  const traceData={extraTables:[{sheet:r.sheet,file:r.file,trace:r.trace}]}
  traceDetails(head,traceData,true)
  renderAdvanced(head,r.advanced)
  describeRuns(head,r.groups)
  replicationTable(head,r)
  const mismatches=(r.replicates||[]).filter(c=>!c.ok).length
  make(head,'h2',mismatches?mismatches+' 项汇总值需要核对':traceCards(traceData).length?'上方列出统计方法与来源线索':signals.length?'发现 '+signals.length+' 条数值线索':r.stats.some(c=>c.valid>=5)?'可检查的数值中未发现明显异常':'有效数值不足，无法判断')
  if(r.file.includes('图表估读'))make(head,'p','数值由图表估读。')
  for(const f of signals.slice(0,8))dataFinding(head,f)
  if(signals.length>8){
    const rest=detail(head,'其余 '+(signals.length-8)+' 条线索')
    for(const f of signals.slice(8))dataFinding(rest,f)
  }
  const out=detail(root,'列统计、序列分析与数据预览')
  out.id='statDetail'
  make(out,'p',r.file+'　/　'+r.sheet+'　·　表头行 '+r.header+'　·　'+r.count+' 行，'+r.stats.length+' 列参与分析')
  make(out,'h2','列统计')
  table(out,['列','有效数值','缺失','其他文本','不同数值','均值','样本标准差','中位数','最小值','最大值'],r.stats.map(c=>[c.name,c.valid,c.missing,c.other,c.unique,...[c.mean,c.sd,c.median,c.minimum,c.maximum].map(fmt)]))
  make(out,'p','重复检查按去除首尾空格的原值。离群检查要求至少 8 个数值且四分位距大于零。线性检查取前 32 个有至少 5 个数值的非恒定列，每对至少 6 行、各有 5 个不同值，最大残差不超过 y 极差的 10⁻⁸。百分号、单位和文本不作数值解析。')
  if(r.checkDigits){
    make(out,'h2','末位数字分布')
    make(out,'p','仅检验至少 100 个固定小数位的数值，不含混杂文本。卡方均匀性检验按参与检验的列数校正。Excel 数值可能丢失末尾零，请优先使用保留原始精度的 CSV。')
    if(!r.digits.length)make(out,'p','没有符合条件的列。')
    for(const t of r.digits){
      make(out,'b',t.col+'　n = '+t.n+'　校正 p = '+fmt(t.adjusted))
      const bars=make(out,'div',undefined,'hist')
      t.hist.forEach((n,i)=>{
        const el=make(bars,'div')
        make(el,'small',n)
        make(el,'div').style.height=(75*n/Math.max(...t.hist))+'px'
        make(el,'b',i)
      })
    }
  }
  make(out,'h2','数据预览 · 前 8 行及部分命中行')
  table(out,['行',...r.labels],r.preview)
  make(out,'small','SHA-256　'+r.sha)
}
function stale(){
  $('#analysis').hidden=true
  $('#dataStatus').textContent='参数已变更，请重新分析。'
}
async function runStats(){
  const index=$('#sheet').selectedIndex<0?0:$('#sheet').selectedIndex
  const header=Number($('#header').value)
  const exclude=Array.from($('#columns').querySelectorAll('input')).flatMap((el,i)=>el.checked?[]:[i])
  const checkDigits=$('#digits').checked
  const f=new FormData()
  Object.entries({file:tableFile,sheet:index,header,exclude:JSON.stringify(exclude),digits:checkDigits,independent:$('#independent').checked}).forEach(([k,v])=>f.set(k,v))
  $('#analysis').hidden=true
  $('#dataStatus').textContent='正在分析…'
  const r=await api('stats',f)
  analysis={...r,file:tableFile.name,sheet:r.sheets[index],header,checkDigits,exclude}
  $('#sheet').replaceChildren(...r.sheets.map((s,i)=>new Option(s,i,false,i===index)))
  if(r.empty){
    $('#dataStatus').textContent='当前表没有足够的数据行，请更换工作表或修改表头行。'
    notify('请检查工作表和表头。')
    return
  }
  $('#columns').replaceChildren()
  r.labels.forEach((s,i)=>{
    const label=make($('#columns'),'label')
    const check=make(label,'input')
    check.type='checkbox'
    check.checked=!exclude.includes(i)
    label.append(s)
  })
  $('#head').replaceChildren()
  table($('#head'),['行',...r.labels.map((_,i)=>i+1)],r.head.map((row,i)=>[i+1,...row]))
  drawStats(analysis)
  drawSeries(r.series)
  $('#analysis').hidden=false
  $('#dataStatus').textContent=''
  notify('')
}
async function startTable(file){
  $('#backNumbers').hidden=!selectedReport()
  tab(1)
  $('#paperNumbers').hidden=true
  $('#checks').hidden=true
  tableFile=file
  $('#head').replaceChildren()
  $('#dataName').textContent=file.name
  $('#sheet').replaceChildren()
  $('#options').hidden=false
  $('#settings').hidden=false
  $('#settings').open=false
  $('#columns').replaceChildren()
  $('#digits').checked=false
  $('#independent').checked=false
  $('#header').value=1
  notify('正在读取数据表…')
  await runStats()
}
$('#options').oninput=stale
$('#sheet').onchange=()=>work(async()=>{
  $('#columns').replaceChildren()
  $('#head').replaceChildren()
  $('#header').value=1
  await runStats()
})
$('#runStats').onclick=()=>work(runStats)
$('#sample').onclick=()=>work(()=>startTable(csvFile([['测量 A','测量 B','测量 C','独立观测'],...Array.from({length:120},(_,i)=>{
  const n=i===88?87:i, x=(n*37+n*n*11)%1231
  const sampleIndex=n>=50&&n<59?n-40:n
  return [(x/100).toFixed(2),(x/50).toFixed(2),(100-x/100).toFixed(2),n===73?'95.00':n===45?'':(9+Math.sin(sampleIndex)).toFixed(2)]
})],'模拟数据.csv')))
$('#dataJSON').onclick=()=>download('json',JSON.stringify(analysis,null,2))
$('#dataReport').onclick=()=>{
  const css=Array.from(document.styleSheets).flatMap(s=>Array.from(s.cssRules)).map(r=>r.cssText).join('\n')
  download('html','<!doctype html><meta charset="utf-8"><title>PaperCheck 统计筛查</title><style>'+css+'</style><main><h1>PaperCheck · 统计筛查</h1>'+$('#output').outerHTML+'</main>')
}

