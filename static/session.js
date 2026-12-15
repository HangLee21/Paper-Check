let currentPage='home'
const jumpTitles={case:'综合报告',images:'图像比对',numbers:'数据分析',ai:'AI 全文检索'}
for(const [id,name] of Object.entries(jumpTitles)){
  const el=button($('#journey'),name,()=>showPage(id))
  el.dataset.pane=id
}
async function loadMelo(){
  const response=await fetch('/case/melo')
  if(!response.ok)throw Error('未找到 case/nihms631122.pdf，请直接上传作者稿。')
  const pat=await fetch('/linked/example')
  const files=pat.ok?[new File([await pat.blob()],'WO2015085096A1.pdf',{type:'application/pdf'})]:[]
  await reviewFile(new File([await response.blob()],'Melo 2014 · Cancer Cell.pdf',{type:'application/pdf'}),false,files)
  if(!pat.ok)notify('专利副本缺失，可手动添加。',true)
}
function syncPage(id){
  currentPage=id
  const p=selectedReport()
  window.studioBind?.(p)
  $('#current').hidden=!p
  $('#library').hidden=!p||id!=='images'
  if(p){
    $('#restorePaper').hidden=id!=='images'
    $('#paper').selectedIndex=papers.indexOf(p)
    $('#catalog').textContent=id==='numbers'?'论文中的候选表格（'+p.tables.length+'）':'选择图像或页面（'+p.figures.length+' 幅图）'
    if(!$('#library').hidden){
      gallery(id==='numbers'?1:(p.figures.length?0:2))
      collapse(true)
    }
    for(const b of $('#journey').children)b.classList.toggle('selected',b.dataset.pane===id)
  }
}
function method(i){
  Array.from($('#methods').children).forEach((b,k)=>b.classList.toggle('selected',k===i))
  Array.from($('#calculators').children).forEach((b,k)=>b.hidden=k!==i)
}
;['原文统计量','GRIM 均值核验','P 值复算','均值置信区间','批量扫描'].forEach((name,i)=>button($('#methods'),name,()=>method(i)))
function showValues(root,p){
  root.replaceChildren()
  if(!p){
    make(root,'p','导入论文后，这里会按原文页码显示样本量、误差和 P 值。也可以直接使用其他标签手动复算。')
    button(root,'分析 Melo 论文',()=>$('#exampleXml').click())
    return
  }
  const definitions={'P 值':'描述零假设成立时观测到当前或更极端结果的概率。只报 p < 0.05 无法复算。','样本量':'n 表示观测数量。请区分组内样本、总样本与技术重复。','± 形式':'中心值与误差项。必须看图注确认误差项是 SD、SE 还是置信区间。'}
  const tabs=make(root,'div',undefined,'valueTabs row')
  const list=make(root,'div')
  const groups=Object.entries(p.report.text.mentions)
  groups.forEach(([label,rows],i)=>{
    const b=button(tabs,label+'　'+rows.length,()=>{
      list.replaceChildren()
      for(const node of tabs.children)node.classList.toggle('selected',node===b)
      make(list,'p',definitions[label])
      if(!rows.length)make(list,'p','本次未定位到该类表达。')
      rows.slice(0,30).forEach(v=>{
        const line=make(list,'div',undefined,'evidenceRow')
        make(line,'b',v.value)
        make(line,'span',v.quote)
        const page=Number(v.at.match(/\d+/)?.[0])
        button(line,v.at+' ↗',()=>openPage(page))
      })
    })
  })
  const first=groups.findIndex(([,rows])=>rows.length)
  tabs.children[Math.max(0,first)].onclick()
}
function openPage(page){
  const p=selectedReport()
  if(!p?.file)return
  const url=URL.createObjectURL(p.file)
  window.open(url+'#page='+page,'_blank','noopener')
  setTimeout(()=>URL.revokeObjectURL(url),180000)
}
function clearStats(){
  historyRows.length=0
  $('#saveChecks').textContent='导出本次记录'
  for(const f of [$('#grim'),$('#test'),$('#interval')]){
    f.reset()
    f.querySelectorAll('input').forEach(i=>{if(i.name!=='items')i.value=''})
    f.nextElementSibling.replaceChildren()
  }
  configure()
  $('#scanText').value=selectedReport()?.texts.join('\n').slice(0,250000)||''
  $('#scanResult').replaceChildren()
  showValues($('#observed'),selectedReport())
  method(0)
}
$('#interval').onsubmit=e=>{
  e.preventDefault()
  const out=$('#interval').nextElementSibling
  runLab(out,async()=>{
    const r=await audit({job:'interval',...Object.fromEntries(new FormData($('#interval')))})
    saveLog({kind:'CI',...r})
    out.replaceChildren()
    make(out,'b',r.level+'% 均值置信区间　['+fmt(r.low)+', '+fmt(r.high)+']')
    make(out,'p','标准误 SE = SD / √n = '+fmt(r.se)+'，自由度 '+(r.n-1)+'。')
  })
}
$('#interval').oninput=()=>$('#interval').nextElementSibling.replaceChildren()
$('#importTable').onclick=()=>$('#files').click()
const restore=button($('#copy').parentElement,'恢复论文选区',()=>work(()=>restoreImages(selectedReport())))
restore.id='restorePaper'
restore.hidden=true
$('#sample').insertAdjacentHTML('afterend','<button id="backNumbers" hidden>回到论文数值</button>')
$('#backNumbers').onclick=()=>{
  $('#options').hidden=$('#analysis').hidden=$('#backNumbers').hidden=true
  $('#settings').hidden=true
  $('#dataStatus').textContent=''
  $('#checks').hidden=false
  showNumbers(selectedReport())
  notify('')
}
async function restoreImages(p){
  reset()
  const top=pairsFor(p)[0]
  for(const side of sides){side.find('.label').value='';side.img=null;side.canvas.width=1;side.file=null;side.find('strong').textContent='请选择实验图像'}
  if(top)return applyPair(p,top)
  $('#bandInfo').hidden=true
  for(const [i,s] of sides.entries()){
    const pick=p.figures[i]||p.pages[i]||p.pages[0]
    if(!pick)continue
    await loadFile(s,p.file,pick.page)
    if(pick.box){
      const dims=[s.img.width,s.img.height]
      s.box=pick.box.map((v,k)=>Math.floor(v*dims[k%2]))
      s.viewport=s.box.slice()
      s.draw()
    }
  }
}
async function readCurrent(){
  const p=selectedReport()
  if(!p){if($('#passages').value.trim())return $('#pasteAsk').click();throw Error('请先导入论文。')}
  const page=Number($('#aiPage').value),query=$('#query').value.trim()
  $('#citePage').hidden=!page
  $('#passageTitle').textContent=page?p.labels[page-1]:'全文 · '+p.texts.length+' / '+p.total+' 页'
  $('#evidence').textContent='正在检索…'
  const result=page||query?await audit({job:'search',pages:page?[p.texts[page-1]]:p.texts,query}):p.report.text.search
  paintSearch(result,p,page)
}
$('#pasteAsk').onclick=$('#ask').onclick
$('#ask').onclick=()=>selectedReport()?work(readCurrent):$('#pasteAsk').click()
$('#query').onkeydown=e=>{if(e.key==='Enter')$('#ask').click()}
$('#usePDF').onclick=()=>{$('#query').value='';work(readCurrent)}
$('#aiPage').onchange=()=>work(readCurrent)
$('#citePage').onclick=()=>openPage($('#aiPage').value)
for(const [title,question] of [['用了哪些对照？','What controls and reference groups were used?'],['如何归一化？','How were the results normalized and quantified?'],['样本量是多少？','样本量是多少？'],['数据在哪里？','数据在哪里下载？'],['资助与利益披露','资助与利益披露']]){
  button($('#queries'),title,()=>{$('#query').value=question;$('#ask').click()})
}
async function activatePaper(next){
  const p=selectedReport()
  $('#reports').selectedIndex=reports.indexOf(p)
  $('#paper').selectedIndex=papers.indexOf(p)
  $('#options').hidden=$('#analysis').hidden=$('#backNumbers').hidden=true
  $('#settings').hidden=true
  $('#dataStatus').textContent=''
  $('#output').replaceChildren()
  tableFile=null;analysis=null
  clearStats()
  $('#checks').hidden=false
  showNumbers(p)
  const selector=$('#aiPage')
  selector.replaceChildren(new Option("全文检索",0),...p.labels.map((v,i)=>new Option(v,i+1)))
  selector.value=0
  $('#query').value=''
  $('#evidence').replaceChildren()
  $('#passages').value=''
  for(const el of [selector,$('#usePDF'),$('#citePage')])el.disabled=false
  $('#loading').hidden=false
  $('#loadName').textContent=p.name
  $('#loadLabel').textContent='正在整理可疑位置和原文出处…'
  try{
    syncLinked(p)
    recommendations(p)
    $('#checks').open=false
    try{await restoreImages(p)}catch(e){status(e.message,true)}
    await readCurrent().catch(()=>make($('#evidence'),'p','本地模型未能完成检索，请查看原页。'))
  }finally{
    $('#loading').hidden=true
    showPage(next)
  }
}
for(const el of [$('#aiPage'),$('#usePDF'),$('#citePage')])el.disabled=true
clearStats()

