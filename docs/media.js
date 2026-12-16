import {checkStats,compare,signature} from './analysis.js'
import {make,fmt,info,kpis,heading} from './ui.js'

const directions=['原向','水平翻转','垂直翻转','旋转 180°']
function thumbnail(image,tag){
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,640/Math.max(image.width,image.height))
  canvas.width=Math.max(1,Math.round(image.width*ratio))
  canvas.height=Math.max(1,Math.round(image.height*ratio))
  const g=canvas.getContext('2d')
  g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height)
  g.drawImage(image,0,0,canvas.width,canvas.height)
  return {tag,url:canvas.toDataURL('image/jpeg',.86),sig:signature(canvas),aspect:image.width/image.height}
}
function showImages(root,pics){
  const div=make(root,'div','','cols')
  for(const item of pics){
    const card=make(div,'div','','box')
    const im=make(card,'img')
    im.src=item.url;im.alt=item.tag
    info(card,item.tag)
  }
}
export async function images(files,root){
  const pics=[]
  for(const file of files){
    const img=await createImageBitmap(file)
    try{pics.push(thumbnail(img,file.name+' · '+img.width+' × '+img.height))}finally{img.close()}
  }
  const r=compare(pics[0].sig,pics[1].sig)
  showImages(root,pics)
  if(!r){info(root,'至少一幅图的灰度变化太小，无法稳定计算相关性。');return}
  heading(root,'最接近的方向为'+directions[r.best]+'，灰度相关系数 '+r.score.toFixed(4))
  info(root,'将整图缩小到 40 × 40 灰度网格，比较四个方向上的 Pearson 相关系数。接近 1 表示明暗布局相似。画幅、背景和边框也会影响得分。')
  if(Math.abs(Math.log(pics[0].aspect/pics[1].aspect))>.15)info(root,'两张图的宽高比差异较大，建议先裁成同等范围再比较。')
  const grid=make(root,'div','','cols')
  r.scores.forEach((n,i)=>{
    const el=make(grid,'div','',i===r.best?'hit':'box')
    make(el,'b',directions[i]+'　'+n.toFixed(4))
    const meter=make(el,'div','','meter')
    make(meter,'i').style.width=(100*Math.max(0,Math.min(1,n)))+'%'
  })
  info(root,'条长只显示正相关的部分，负相关请看数值。')
}
function embedded(page,pdf,list,idx,pics){
  for(let i=0;i<list.fnArray.length&&pics.length<60;i++){
    if(list.fnArray[i]!==pdf.OPS.paintImageXObject)continue
    const key=list.argsArray[i][0]
    const cache=key.startsWith('g_')?page.commonObjs:page.objs
    if(!cache.has(key))continue
    const x=cache.get(key)
    if(!x||Math.min(x.width,x.height)<80||x.width*x.height>12000000)continue
    let src=x.bitmap
    if(!src&&x.data){
      if(![pdf.ImageKind.RGBA_32BPP,pdf.ImageKind.RGB_24BPP].includes(x.kind))continue
      src=document.createElement('canvas');src.width=x.width;src.height=x.height
      const g=src.getContext('2d'), pixels=g.createImageData(src.width,src.height)
      if(x.kind===pdf.ImageKind.RGBA_32BPP)pixels.data.set(x.data)
      else for(let j=0,k=0;j<x.data.length;){
        pixels.data[k++]=x.data[j++];pixels.data[k++]=x.data[j++];pixels.data[k++]=x.data[j++];pixels.data[k++]=255
      }
      g.putImageData(pixels,0,0)
    }
    if(!src)continue
    const pic=thumbnail(src,'第 '+idx+' 页 · '+x.width+' × '+x.height)
    if(pic.sig)pics.push(pic)
  }
}
export async function paper(file,root,status){
  const pdf=await import('./vendor/pdf.js')
  pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.js',import.meta.url).href
  const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
    useSystemFonts:true,cMapUrl:new URL('./vendor/cmaps/',import.meta.url).href,cMapPacked:true,maxImageSize:12000000,enableXfa:false})
  const pics=[],tests=[],pvals=[],pages=[],matches=[]
  let textPages=0,failed=0
  try{
    const d=await task.promise, count=Math.min(60,d.numPages)
    for(let n=1;n<=count;n++){
      status('正在检查第 '+n+' / '+count+' 页…')
      let page
      try{
        page=await d.getPage(n)
        const content=await page.getTextContent()
        const text=content.items.map(i=>i.str).join(' ').replace(/\s+/g,' ').trim()
        if(text)textPages++
        if(tests.length<80)tests.push(...checkStats(text).slice(0,80-tests.length).map(t=>({...t,page:n})))
        const marks=text.match(/\bp\s*[=<>≤≥]\s*(?:0?\.\d+|1\.0+)(?:e[-+]?\d+)?/gi)||[]
        if(marks.length)pvals.push({page:n,marks})
        if(pages.length<6){
          const m=/\b(?:GSE\d{3,9}|10\.\d{4,9}\/[-.\w/]+|data availability|competing interests|conflicts? of interest)\b/i.exec(text)
          if(m)pages.push([n,text.slice(Math.max(0,m.index-15),m.index+152)])
        }
        if(pics.length<60){
          const list=await page.getOperatorList()
          if(list.fnArray.includes(pdf.OPS.paintImageXObject)){
            const vp=page.getViewport({scale:1})
            const v=page.getViewport({scale:480/Math.max(vp.width,vp.height)})
            const canvas=document.createElement('canvas');canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height)
            await page.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise
            embedded(page,pdf,list,n,pics)
          }
        }
      }catch{failed++}finally{page?.cleanup()}
    }
    for(let i=1;i<pics.length;i++)for(let j=0;j<i;j++){
      if(Math.abs(Math.log(pics[i].aspect/pics[j].aspect))>.1)continue
      const r=compare(pics[i].sig,pics[j].sig)
      if(r.score>=.97)matches.push({...r,a:pics[j],b:pics[i]})
    }
    kpis(root,[[count+' / '+d.numPages,'扫描页数'],[textPages,'含文本页数'],[tests.length,'可复算统计量'],[pics.length,'参与比较的位图']])
    if(!textPages)info(root,'没有读到可提取的文字。扫描件需先做 OCR。')
    if(failed)info(root,failed+' 页有部分内容读取失败，本次结果覆盖不完整。')
    heading(root,'统计复算')
    if(tests.length){
      const flagged=tests.filter(t=>t.bad)
      info(root,'发现 '+flagged.length+' 处超出舍入范围的结果。按常见 t、r 双侧及 F、χ² 右尾检验估算，未处理单侧或多重校正。最多复算 80 项。')
      for(const t of [...tests].sort((a,b)=>Number(b.bad)-Number(a.bad)).slice(0,16)){
        const el=make(root,'div','',t.bad?'hit':'box')
        make(el,'b','第 '+t.page+' 页 · '+(t.bad?'核对统计口径':'在舍入范围内'))
        make(el,'p',t.text+'　→　复算 P ≈ '+fmt(t.p))
      }
      if(tests.length>16)info(root,'仅展示前 16 项，差异项优先。')
    }else info(root,'未找到同时含统计量、自由度与 P 值的可复算表达式。仅有 P 值时需要配套数据。')
    if(pvals.length){
      const fold=make(root,'details')
      make(fold,'summary','查找 P 值标注 · '+pvals.length+' 页')
      for(const p of pvals)info(fold,'第 '+p.page+' 页　'+p.marks.slice(0,8).join('  /  '))
    }
    heading(root,'图像比对')
    info(root,'最多检查 60 幅两边均不小于 80 像素、具有灰度变化的内嵌位图。仅比较宽高比接近的整图，无法覆盖局部条带、矢量图或裁剪。')
    if(pics.length<2)info(root,'可比较位图不足两幅。也可以直接选择两张图片比对。')
    else if(!matches.length)info(root,'所比较的整图中，没有灰度相关系数达到 0.97 的组合。')
    else{
      info(root,'共有 '+matches.length+' 组相似候选，最多显示前 6 组。检查是否为重复页眉、图例或共用对照。')
      for(const r of matches.sort((a,b)=>b.score-a.score).slice(0,6)){
        const el=make(root,'div','','hit')
        make(el,'b',directions[r.best]+' · 灰度相关系数 '+r.score.toFixed(4))
        showImages(el,[r.a,r.b])
      }
    }
    if(pages.length){
      heading(root,'来源与披露线索')
      for(const [n,t] of pages)make(root,'div','第 '+n+' 页　… '+t+' …','box')
    }
  }finally{await task.destroy()}
}
