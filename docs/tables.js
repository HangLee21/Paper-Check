import {columns, matchColumns} from './analysis.js'
import {make,fmt,info,kpis,heading} from './ui.js'

const xml=(bytes)=>{
  if(!bytes) throw Error('无法读取工作簿结构。')
  const d=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'application/xml')
  if(d.querySelector('parsererror'))throw Error('工作簿 XML 无法读取。')
  return d
}
async function workbook(file) {
  if(!window.fflate)await new Promise((resolve,reject)=>{
    const s=document.createElement('script')
    s.src='vendor/fflate.js';s.onload=resolve;s.onerror=()=>reject(Error('Excel 模块加载失败。'));document.head.append(s)
  })
  let size=0
  const archive=fflate.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
    if(!/^xl\/(workbook\.xml|_rels\/workbook.xml.rels|sharedStrings.xml|worksheets\/sheet\d+\.xml)$/.test(f.name))return false
    size+=f.originalSize
    if(f.originalSize>16e6||size>35e6)throw Error('工作簿解压后过大，请将需要检查的工作表另存为 CSV。')
    return true
  }})
  const strings=archive['xl/sharedStrings.xml']
    ?Array.from(xml(archive['xl/sharedStrings.xml']).querySelectorAll('si'),s=>s.textContent):[]
  const targets=new Map(Array.from(xml(archive['xl/_rels/workbook.xml.rels']).getElementsByTagNameNS('*','Relationship'),r=>[r.getAttribute('Id'),r.getAttribute('Target')]))
  const list=[]
  for(const sheet of xml(archive['xl/workbook.xml']).querySelectorAll('sheet')){
    const path=targets.get(sheet.getAttribute('r:id'))
    if(!path)continue
    const bytes=archive[path.startsWith('/')?path.substring(1):'xl/'+path]
    if(!bytes)continue
    list.push({name:sheet.getAttribute('name'),load:()=>{
      const rows=[]
      for(const cell of xml(bytes).querySelectorAll('sheetData row c')){
        const m=/^([A-Z]+)(\d+)$/.exec(cell.getAttribute('r'))
        if(!m||+m[2]>10001||+m[2]<1)continue
        const col=Array.from(m[1]).reduce((c,x)=>26*c+x.charCodeAt()-64,0)
        if(col>60)continue
        const type=cell.getAttribute('t'),v=cell.querySelector('v')?.textContent
        const row=rows[+m[2]-1]??=[]
        row[col-1]=type==='s'?strings[v]:type==='inlineStr'?cell.querySelector('is')?.textContent:v
      }
      return Array.from(rows,r=>r||[])
    }})
    if(list.length>=12)break
  }
  if(!list.length)throw Error('未找到可读取的工作表，请另存为 CSV。')
  return list
}
function graph(parent,v,bars=false){
  const min=bars?0:Math.min(...v),max=Math.max(...v)
  const y=x=>145-119*(x-min)/(max-min||1)
  const step=Math.max(1,Math.ceil(v.length/260))
  const view=v.filter((_,i)=>i%step===0||i===v.length-1)
  let body='<path stroke="#d1dcd8" fill="none" d="M40 25H475 M40 85H475 M40 145H475"/>'
  if(bars){
    v.forEach((n,i)=>body+='<rect x="'+(54+i*42)+'" y="'+y(n)+'" width="27" height="'+(145-y(n))+'" rx="3" fill="'+(n===max?'#aa4729':'#17766b')+'"/><text x="'+(68+i*42)+'" y="164" text-anchor="middle">'+i+'</text>')
  }else{
    const x=i=>46+i*414/(view.length-1)
    body+='<polyline fill="none" stroke="#08786a" stroke-width="3" points="'+view.map((n,i)=>x(i)+','+y(n)).join(' ')+'"/>'
    if(v.length<=32)view.forEach((n,i)=>body+='<circle cx="'+x(i)+'" cy="'+y(n)+'" r="4" fill="#a24223"><title>'+n+'</title></circle>')
    body+='<text x="44" y="17">'+fmt(max)+'</text><text x="44" y="168">'+fmt(min)+'</text>'
  }
  const div=make(parent,'div')
  div.innerHTML='<svg role="img" aria-label="'+(bars?'小数第一位的频数':'数值变化趋势')+'" class="chart" viewBox="0 0 495 180">'+body+'</svg>'
}
function report(root,rows,sample){
  root.replaceChildren()
  if(rows.length<2)return info(root,'这张表缺少数据行。可切换工作表，或检查文件是否包含列名。')
  const trimmed=rows.slice(0,10001)
  const cols=columns(trimmed),hits=matchColumns(cols)
  kpis(root,[[trimmed.length-1,'检查行数'],[cols.length,'数值列'],[cols.reduce((n,c)=>n+c.values.length,0),'有效读数'],[hits.length===12?'≥12':hits.length,'跨列重复片段']])
  if(!cols.length)return info(root,'未找到至少有两个有效数字的列。请检查表头与数字格式。')
  if(sample){
    info(root,'这两列摘自 Nature 图 5e 的 G4:K4 与 AI4:AM4，按原顺序转置为五行。')
    const a=make(root,'a','查看论文与 Source Data ↗','detail')
    a.href='https://doi.org/10.1038/s41586-026-10750-x';a.target='_blank';a.rel='noopener'
  }
  for(const h of hits){
    const el=make(root,'div','','hit')
    make(el,'b','第 '+h.first+'–'+h.last+' 行 · 连续 '+h.values.length+' 个数完全相同')
    make(el,'p',h.a.name+'  ↔  '+h.b.name)
    make(el,'p',h.values.slice(0,8).join('   ·   ')+(h.values.length>8?' …':''),'detail')
    info(el,'先核对两列是否共用同一组对照，或引用了相同的单元格。')
  }
  if(!hits.length)info(root,'同一行位置未找到连续 4 项及以上、且包含不同数值的跨列重复片段。')
  heading(root,'每列有哪些特点？')
  info(root,'折线按非空数值的出现顺序绘制，长序列会抽样显示。方差按 n − 1 计算。小数分布根据解析后的数值统计，不保留显示用的末尾零。')
  const grid=make(root,'div','','cols')
  for(const c of cols){
    const card=make(grid,'div','','box')
    make(card,'h3',c.name)
    info(card,'有效值 '+c.values.length+'　均值 '+fmt(c.mean)+'　样本方差 '+fmt(c.variance))
    graph(card,c.values)
    if(c.counts.size===1)make(card,'strong','全列数值恒定，建议核对列的用途。')
    if(c.outliers.length)make(card,'p','按 1.5 倍四分位距筛出 '+c.outliers.length+' 个极端值，见第 '+c.outliers.slice(0,8).join('、')+(c.outliers.length>8?' 等':'')+' 行。')
    if(c.half>=Math.max(5,c.values.length*.5))make(card,'p',c.half+' 个值的小数部分为 0.5，请核对是否按半个单位取整。','hit')
    else if(c.decimalCount>=10&&c.digits[c.top]>=c.decimalCount*.6)make(card,'p','有 '+c.digits[c.top]+' 个小数的十分位是 '+c.top+'，请核对精度与取整规则。','hit')
    if(c.decimalCount>=5){
      const d=make(card,'details');make(d,'summary','小数第一位分布 · '+c.decimalCount+' 个非整数')
      graph(d,c.digits,true)
      info(d,'0 至 9 的出现次数分别为 '+c.digits.join('、')+'。')
    }
  }
}
export async function tables(file,root,sample=false){
  const ext=file.name.split('.').pop().toLowerCase()
  let sheets
  if(ext==='xlsx')sheets=await workbook(file)
  else{
    if(file.size>8e6)throw Error('文本表格请控制在 8 MB 内，或拆分后再试。')
    const text=(await file.text()).replace(/^\uFEFF/,'')
    let rows
    if(ext==='json'){
      const arr=JSON.parse(text)
      if(!Array.isArray(arr)||!arr.length||arr.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('JSON 需要是由记录对象组成的数组。')
      const names=Object.keys(arr[0]).slice(0,60)
      rows=[names,...arr.slice(0,10000).map(x=>names.map(n=>x[n]))]
    }else{
      const parsed=Papa.parse(text,{delimiter:ext==='tsv'?'\t':'',preview:10001})
      if(parsed.errors.some(e=>e.type==='Quotes'))throw Error('表格引号未正确闭合。')
      rows=parsed.data
      if(rows.at(-1)?.length===1&&rows.at(-1)[0]==='')rows.pop()
    }
    sheets=[{load:()=>rows}]
  }
  info(root,'以第一行为列名，读取前 10,000 行数据和前 60 列。跳过非数值单元格，Excel 公式使用文件中缓存的结果。')
  const sel=make(root,'select')
  sel.setAttribute('aria-label','选择工作表');sel.hidden=ext!=='xlsx'
  sheets.forEach(s=>make(sel,'option',s.name||file.name))
  const panel=make(root,'div')
  sel.onchange=()=>{try{report(panel,sheets[sel.selectedIndex].load(),sample)}catch(e){panel.textContent=e.message}}
  sel.onchange()
}
