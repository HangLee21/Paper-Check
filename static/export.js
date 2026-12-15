function record(){
  return {version:'1.2',date:new Date().toISOString(),sources:sides.map(p=>({
    name:p.name,page:p.page,sha256:p.file?p.sha:null,simulation:!p.file,
    label:p.find('.label').value,size:[p.img.width,p.img.height],factor:p.factor,box:p.box,
    relative:p.box.map((v,i)=>v/(i%2?p.img.height:p.img.width))
  })),metrics:result.metrics}
}
function download(ext,content){
  const link=document.createElement('a')
  link.download='PaperCheck-'+Date.now()+'.'+ext
  link.href=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type:'text/plain;charset=utf-8'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function sheet(){
  const c=document.createElement('canvas'),ctx=c.getContext('2d'),m=result.metrics
  c.width=1600;c.height=1000
  ctx.fillStyle='white';ctx.fillRect(0,0,1600,1000)
  ctx.fillStyle='#19243d';ctx.font='bold 36px Microsoft YaHei'
  ctx.fillText('PaperCheck　图像比对'+(sides.some(p=>!p.file)?'　/　含模拟数据':''),50,62)
  ctx.font='26px Microsoft YaHei'
  ctx.fillText('AB'[m.template]+' → '+'BA'[m.template]+'　'+m.direction+'　'+m.scale+'×　 NCC '+m.score.toFixed(4)+'　 SSIM '+m.ssim.toFixed(4)+'　 |　橙框为匹配位置',50,115)
  function fit(img,x,y,w,h){
    const scale=Math.min(w/img.width,h/img.height)
    ctx.drawImage(img,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale)
  }
  sides.forEach((p,i)=>{
    const x=50+760*i
    ctx.fillText('AB'[i]+'　'+p.name+'　p.'+p.page+'　'+p.find('.label').value,x,180,730)
    fit(p.canvas,x,205,730,440)
    ctx.fillText(i?'匹配区域（灰度）':'对齐后模板（灰度）',x,705)
    fit(i?result.b:result.a,x,730,730,185)
  })
  ctx.fillText('分数越高，两处图案越相似。',50,970)
  return c
}
$('#png').onclick=()=>sheet().toBlob(b=>download('png',b))
$('#json').onclick=()=>download('json',JSON.stringify(record(),null,2))
$('#csv').onclick=()=>{
  const r=record()
  const cell=v=>'"'+String(v).replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"'
  const rows=[['文件A','页A','区域A','文件B','页B','区域B','模板','方向','缩放','相关系数','相对命中框']]
  for(const t of r.metrics.trials)rows.push([...r.sources.flatMap(p=>[p.name,p.page,p.box]),'AB'[r.metrics.template],t.direction,t.scale,t.score,t.offset])
  download('csv','\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n'))
}
$('#report').onclick=()=>{
  const r=record()
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  download('html','<!doctype html><meta charset="utf-8"><title>PaperCheck 图像比对</title><style>body{font:16px/1.7 sans-serif;max-width:1050px;margin:25px auto;color:#172941}img{max-width:100%}pre,p{white-space:pre-wrap;overflow-wrap:anywhere}</style><img src="'+sheet().toDataURL()+'"><h2>绝对差异图</h2><img src="'+$('#diff').toDataURL()+'"><h2>原始页面（渲染）</h2>'+sides.map((p,i)=>'<p>'+esc(p.name+'　页 '+p.page+'　'+r.sources[i].label)+'</p><img src="'+p.img.src+'">').join('')+'<h2>来源与参数</h2><pre>'+esc(JSON.stringify(r,null,2))+'</pre>')
}


