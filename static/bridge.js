function openPlot(index){
  showPage('plots')
  if(index!==undefined)window.studioOpen(index)
}
window.paperUI={
  api,download,go:id=>{if(id==='case'&&selectedReport())$('#backNumbers').click();showPage(id)},open:openPage,
  async page(file,n){
    const f=new FormData();f.set('file',file);f.set('page',n)
    return (await api('render',f)).src
  },
  analyze:(rows,name)=>work(()=>startTable(csvFile(rows,name))),
  melo:()=>work(async()=>{await loadMelo();openPlot(0)})
}
function chartSection(p,root){
  if(p.chartError)make(root,'p',p.chartError)
  if(p.chart){
    make(root,'h3','图 2A · 柱形估读（第 18 页）')
    make(root,'p','按原文图版预设两套线性坐标，在共用基线附近定位实心柱，向上搜索柱顶。每组单独校准。数值来自图像像素，不代表独立样本；未提取误差线。')
    const img=make(root,'img')
    img.src=p.chart.src;img.alt='原文图 2A，两组柱状图';img.style.width='100%'
  }
  const entries=[...(p.chart?.plots||[]),...(p.readings||[]).map(r=>r.item)]
  for(const [i,c] of entries.entries()){
    const scale=(c.high-c.low)/(c.box[3]-c.box[1])
    const digits=Math.min(8,Math.max(0,Math.round(-Math.log10(scale))))
    make(root,'h3',(i<(p.chart?.plots.length||0)?'自动估读':'人工保存')+'　'+c.title+'　·　第 '+(c.page||p.chart.page)+' 页')
    make(root,'p','Y 范围 '+c.low+' – '+c.high+' '+c.unit+'，每像素约 '+Number(scale.toPrecision(3))+'。标定框 '+c.box.join(', ')+'（左、上、右、下）。')
    table(root,['项目','X 估读','Y 估读','像素 X','像素 Y'],c.points.map(t=>[t.label,c.mode==='points'?Number((c.x0+(t.x-c.box[0])*(c.x1-c.x0)/(c.box[2]-c.box[0])).toPrecision(6)):'—',(c.low+(c.box[3]-t.y)*scale).toFixed(digits),t.x,t.y]))
    if(i<(p.chart?.plots.length||0))button(root,'核对 '+c.title+' 柱顶　↗',()=>openPlot(i))
  }
  if(!p.chart)button(root,'图表数字化　↗',()=>openPlot())
}
