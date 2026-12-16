import {startSky} from './sky.js'
import {tables} from './tables.js'
import {paper,images} from './media.js'
const $=id=>document.getElementById(id)
const sky=startSky($('wave'))
let motion=!matchMedia('(prefers-reduced-motion: reduce)').matches,visible=true
const update=()=>{
  sky.play(motion&&visible&&!document.hidden)
  $('motion').textContent=motion?'Ⅱ':'▷'
  $('motion').setAttribute('aria-label',motion?'暂停动效':'开启动效')
}
$('motion').onclick=()=>{motion=!motion;update()}
document.addEventListener('visibilitychange',update)
new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;update()}).observe($('wave'))
update()
function diagram(id,col,body){
  $(id).style.background=col
  $(id).innerHTML='<svg aria-hidden="true" viewBox="0 0 360 135" preserveAspectRatio="xMidYMid slice">'+body+'</svg>'
}
const series=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
diagram('curves','#113f3c',series(26,i=>'<path fill="none" stroke="'+(i%5?'#83c7b6':'#ffda9d')+'" stroke-width=".9" d="M-20 '+(147-i*3)+'Q80 '+(90-i*5)+' 165 '+(88-i*1.7)+'T400 '+(5+i*4)+'"/>'))
diagram('bands','#efdcc9',series(11,i=>series(2,j=>'<rect x="'+(16+31*i)+'" y="'+(32+44*j)+'" rx="3" width="21" height="'+(23+6*Math.sin(i*4))+'" fill="'+(j?'#923d25':'#114842')+'" opacity="'+(.5+.4*Math.sin(i*2))+'"/>'))+'<path d="M104 20h126v46H104z M104 71h126v44H104z" stroke="#9d452b" fill="none" stroke-width="1.4"/>')
diagram('bars','#dce9df',series(14,i=>series(2,j=>{let h=30+45*(i/14)+19*Math.cos(i*2+j*.8);return '<rect x="'+(17+24*i+j*9)+'" y="'+(113-h)+'" height="'+h+'" width="7" fill="'+(j?'#b65936':'#17554e')+'"/>'})))
const film=$('film'),video=film.querySelector('video')
$('watch').onclick=()=>{film.showModal();video.play().catch(()=>{})}
$('close').onclick=()=>film.close()
film.addEventListener('close',()=>video.pause())
film.onclick=e=>{if(e.target===film)film.close()}
let busy=false
function status(text){$('state').hidden=!text;$('state').textContent=text}
function clear(){
  $('content').replaceChildren()
  $('result').hidden=true
  $('filename').textContent=''
  status('')
}
async function inspect(list,sample=false){
  if(busy||!list.length)return
  busy=true;clear()
  const controls=['pick','try','sample'].map($)
  controls.forEach(b=>b.disabled=true)
  try{
    status('正在浏览器中读取…')
    const files=[...list],f=files[0],out=$('content')
    if(files.some(x=>!x.size||x.size>48*1024*1024))throw Error('请检查文件是否为空或大于 48 MiB。')
    if(files.every(x=>/\.(jpe?g|png|webp)$/i.test(x.name))){
      if(files.length!==2)throw Error('图片比对需要同时选中两张图片。')
      await images(files,out)
    }else if(files.length!==1)throw Error('请一次选择一篇 PDF、一份数据表或两张图片。')
    else if(/\.pdf$/i.test(f.name))await paper(f,out,status)
    else if(/\.(csv|tsv|xlsx|json)$/i.test(f.name))await tables(f,out,sample)
    else throw Error('支持 PDF、CSV、TSV、XLSX、JSON 或两张 JPG、PNG、WebP 图片。')
    status('')
    $('filename').textContent=sample?'Nature · 图 5e 重复数列':files.map(x=>x.name).join(' 和 ')
    $('result').hidden=false
    $('result').focus({preventScroll:true})
    $('result').scrollIntoView()
  }catch(e){
    clear()
    status(e.name==='PasswordException'?'请先解锁 PDF。':e.name==='InvalidPDFException'?'无法读取 PDF，请检查文件是否完整。':e.name==='SyntaxError'?'数据格式有误，请检查文件内容。':'无法完成分析。'+String(e.message).slice(0,180))
    $('state').scrollIntoView({block:'center'})
  }finally{busy=false;controls.forEach(b=>b.disabled=false)}
}
$('files').onchange=e=>{const list=[...e.target.files];e.target.value='';inspect(list)}
$('pick').onclick=()=>$('files').click()
$('try').onclick=$('sample').onclick=async()=>{
  try{
    const r=await fetch('sample.csv')
    if(!r.ok)throw Error()
    await inspect([new File([await r.blob()],'sample.csv')],true)
  }catch{status('案例读取失败，请刷新重试。')}
}
$('print').onclick=()=>window.print()
$('clear').onclick=()=>{clear();$('pick').focus()}
document.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('drag')})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')})
document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag');inspect(e.dataTransfer.files)})
