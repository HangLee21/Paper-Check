const $=s=>document.querySelector(s), sides=[], colors=['#5842ff','#008579']
let result, busy=false
function status(text,error=false){
  $('#status').textContent=text
  $('#status').className=error?'error':''
}
function reset(){
  $('#bandInfo').hidden=true
  result=null
  $('#results').hidden=true
  sides.forEach(p=>p.draw())
  status('选区已更新，点击开始比对。')
}
async function task(fn){
  if(busy)return
  busy=true
  $('main').inert=true
  try{await fn()} catch(e){status(e.message,true)}
  finally{busy=false;$('main').inert=false}
}
async function api(url,body){
  const response=await fetch('/'+url,body?{method:'POST',body,signal:window.reviewSignal,headers:{'X-PaperCheck':'1'}}:{})
  if(response.status===413)throw Error('文件过大，单次请求上限为 48 MB。')
  if(!response.headers.get('Content-Type')?.includes('json'))throw Error('处理失败，请检查文件和本地服务。')
  const data=await response.json()
  if(data.error)throw Error(data.error)
  return data
}
async function image(src){
  const img=new Image()
  img.src=src
  await img.decode()
  return img
}
function setSource(p,img,meta,box){
  p.find('.label').value=''
  p.viewport=null
  Object.assign(p,meta,{img,box:box||[0,0,img.width,img.height]})
  p.canvas.width=img.width
  p.canvas.height=img.height
  p.find('strong').textContent=p.name
  p.find('.label').value=''
  p.find('.prev').disabled=p.page<=1
  p.find('.next').disabled=p.page>=p.pages
  p.draw()
}
async function loadFile(p,file,page=1){
  $('#bandInfo').hidden=true
  status('正在读取页面…')
  const form=new FormData()
  form.set('file',file)
  form.set('page',page)
  const {src,sha,pages,factor}=await api('render',form)
  setSource(p,await image(src),{file,name:file.name,page,pages,sha,factor})
  reset()
}
function panel(i){
  const el=$('#panel').content.firstElementChild.cloneNode(true)
  $('#pair').append(el)
  const find=s=>el.querySelector(s),canvas=find('canvas'),ctx=canvas.getContext('2d')
  const p={el,find,canvas}
  find('.prev').disabled=find('.next').disabled=true
  find('strong').textContent='请选择实验图像'
  sides.push(p)
  find('.badge').textContent='AB'[i]
  const file=find('[type=file]')
  find('.pick').onclick=()=>file.click()
  file.onchange=()=>{
    const f=file.files[0]
    if(f)task(()=>loadFile(p,f))
    file.value=''
  }
  find('.prev').onclick=()=>task(()=>loadFile(p,p.file,p.page-1))
  find('.next').onclick=()=>task(()=>loadFile(p,p.file,p.page+1))
  find('.full').onclick=()=>{if(!p.img)return;p.viewport=null;p.box=[0,0,p.img.width,p.img.height];reset()}
  find('.zoom').onclick=()=>find('.zoom').textContent=el.classList.toggle('large')?'完成':'放大'
  canvas.ondblclick=find('.zoom').onclick
  p.draw=()=>{
    if(!p.img)return
    const [dx,dy,w,h]=p.viewport||[0,0,p.img.width,p.img.height]
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    ctx.setTransform(1,0,0,1,-dx,-dy)
    ctx.drawImage(p.img,0,0)
    ctx.lineWidth=Math.max(2,canvas.width/200)
    ctx.strokeStyle=colors[i]
    ctx.strokeRect(...p.box)
    if(result && result.metrics.template!==i){
      ctx.strokeStyle='#ff5e21'
      ctx.strokeRect(...result.metrics.hit)
    }
    find('span').textContent=p.page+' / '+p.pages+' 页　'+p.box[2]+' × '+p.box[3]+' px'
  }
  function point(e){
    const r=canvas.getBoundingClientRect()
    return [(p.viewport?.[0]||0)+Math.round(canvas.width*Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))),
            (p.viewport?.[1]||0)+Math.round(canvas.height*Math.min(1,Math.max(0,(e.clientY-r.top)/r.height)))]
  }
  let start
  canvas.onpointerdown=e=>{
    if(e.button!==0||!p.img)return
    start=point(e)
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(!start)return
    const [x,y]=point(e),[u,v]=start
    if(Math.min(Math.abs(x-u),Math.abs(y-v))<3)return
    p.box=[Math.min(x,u),Math.min(y,v),Math.abs(x-u),Math.abs(y-v)]
    if(result)reset()
    else p.draw()
  }
  canvas.onpointerup=canvas.onpointercancel=()=>{start=null}
}
panel(0);panel(1)
document.onkeydown=e=>{if(e.key==='Escape')$('.large .zoom')?.click()}
$('#copy').onclick=()=>{
  const {img,file,name,page,pages,sha,factor}=sides[0]
  if(!img)return status('请先导入 A 图。',true)
  setSource(sides[1],img,{file,name,page,pages,sha,factor})
  reset()
  status('请在同一页上分别框选两个不相交的区域。')
}
function overlay(){
  const c=$('#overlay'),ctx=c.getContext('2d')
  c.width=result.a.width;c.height=result.a.height
  ctx.drawImage(result.a,0,0)
  ctx.globalAlpha=$('#blend').value/100
  ctx.drawImage(result.b,0,0)
}
$('#blend').oninput=overlay
async function compare(){
  if(sides.some(p=>!p.img))return status('先导入两幅图或载入模拟条带。',true)
  reset()
  status('正在搜索匹配区域…')
  const form=new FormData(),[a,b]=sides
  for(const [i,p] of sides.entries()){
    form.set('AB'[i],await (await fetch(p.img.src)).blob())
    form.set('box'+'AB'[i],p.box.join(','))
  }
  form.set('same',a.sha===b.sha&&a.page===b.page)
  const {metrics:m,aligned,target,diff}=await api('compare',form)
  const [one,two,delta]=await Promise.all([aligned,target,diff].map(image))
  result={metrics:m,a:one,b:two}
  sides.forEach(p=>p.draw())
  $('#results').hidden=false
  const d=$('#diff')
  d.width=delta.width;d.height=delta.height
  d.getContext('2d').drawImage(delta,0,0)
  overlay()
  $('#summary').textContent='AB'[m.template]+' → '+'BA'[m.template]+'　·　'+m.trials.length+' 组有效参数'
  $('#metrics').replaceChildren()
  for(const [key,val] of [['最佳方向',m.direction],['模板缩放',m.scale+'×'],['归一化相关系数',m.score.toFixed(4)],['结构相似度 SSIM',m.ssim.toFixed(4)]]){
    const el=document.createElement('div')
    el.textContent=key
    el.appendChild(document.createElement('b')).textContent=val
    $('#metrics').append(el)
  }
  $('#trials').textContent=m.trials.map(t=>t.direction+'　'+t.scale+'×　'+t.score.toFixed(5)+'　相对位置 '+t.offset.join(', ')).join('\n')
  status((sides.some(p=>!p.file)?'含模拟数据　·　':'')+'橙框为匹配位置，蓝框和绿框为所选区域。')
}
$('#go').onclick=()=>task(compare)
$('#demo').onclick=()=>task(async()=>{
  $('#bandInfo').hidden=true
  const data=await api('demo')
  for(const [i,p] of sides.entries()){
    setSource(p,await image(data.images[i]),{name:'模拟条带 '+ 'AB'[i],file:null,sha:'demo-v1-'+i,page:1,pages:1,factor:1},data.boxes[i])
  }
  await compare()
})

