import {createApp,ref,computed,watch,nextTick,shallowRef} from 'vue/dist/vue.esm-bundler.js'
import {animate,stagger} from 'motion'
import {Crosshair, Undo2, FileDown, ChartColumn, MousePointer2, Plus, Minus, Check, ChevronRight, Play, Pause, ScanLine, FileChartColumn, X, RefreshCw, FileSpreadsheet, Database, ArrowUpRight} from 'lucide-vue-next'
import {startSky} from './sky.js'

const $=s=>document.querySelector(s)
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const show=(element,delay=0)=>{if(!reduced.matches&&element)animate(element,{opacity:[0,1],y:[9,0]},{duration:.32,delay,ease:[.2,.75,.25,1]})}
const ui=window.paperUI
let activePage='home'
const sky=startSky($('#wave'))
const effects=ref(!reduced.matches)
function refreshMotion(){
  sky.play(effects.value&&activePage==='home'&&!document.hidden)
}
document.addEventListener('visibilitychange',refreshMotion)
watch(effects,refreshMotion)
createApp({components:{Play,Pause},setup:()=>({effects}),template:'<button :title="effects?\'暂停动态背景\':\'播放动态背景\'" :aria-label="effects?\'暂停动态背景\':\'播放动态背景\'" @click="effects=!effects"><Pause v-if="effects" :size="14"/><Play v-else :size="14"/></button>'}).mount('#effectSwitch')
function transition(id){
  activePage=id
  refreshMotion()
  if(id==='home')sky.resize()
  if(reduced.matches)return
  const nodes=id==='home'?document.querySelectorAll('#home #hero,.publication,#launchers button'):document.querySelectorAll('#'+id+' > article:not([hidden]),#'+id+' > .row,#'+id+' .reportHero,#'+id+' .reportIndex a,#'+id+' .summaryBox,#'+id+' .digit-grid')
  if(nodes.length)animate(nodes,{opacity:[0,1],y:[12,0]},{duration:.36,delay:stagger(.032),ease:[.2,.7,.2,1]})
}
const precision=c=>Math.min(8,Math.max(0,Math.round(-Math.log10(step(c)))))
const step=c=>Math.abs((c.high-c.low)/(c.box[3]-c.box[1]))
const val=(c,point)=>Number(c.low)+(c.box[3]-point.y)*step(c)
const valueText=(c,point)=>val(c,point).toFixed(precision(c))
const xVal=(c,point)=>Number(c.x0)+(point.x-c.box[0])*(c.x1-c.x0)/(c.box[2]-c.box[0])
const valid=c=>!!c?.box&&[c.low,c.high].every(Number.isFinite)&&c.high>c.low&&(c.mode!=='points'||([c.x0,c.x1].every(Number.isFinite)&&c.x1>c.x0))
const csvCell=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"'
const rowsCsv=(c)=>c.points.map((p,i)=>[p.label||String(i+1),c.mode==='points'?Number(xVal(c,p).toPrecision(6)):'',valueText(c,p),p.x,p.y])
function csvFile(c,source){
  const header=['类别','X 估读','Y 估读','像素 X','像素 Y','单位','来源','页码','图组','Y 下限','Y 上限','1 像素对应 Y','标定框 L T R B','X 下限','X 上限','说明','SHA256']
  const rows=rowsCsv(c).map(r=>[...r,c.unit,source.name,c.page,c.title,c.low,c.high,+step(c).toPrecision(4),c.box.join(' '),c.x0,c.x1,'图上估读，非逐样本原始数据',source.sha])
  return '\ufeff'+[header,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n')
}
const clone=o=>JSON.parse(JSON.stringify(o))
const blank=page=>({page,title:'第 '+page+' 页 · 自选图',mode:'bars',unit:'',low:0,high:1,x0:0,x1:1,box:null,points:[]})
const paper=shallowRef(null)
const studio=createApp({
  components:{Crosshair,Undo2,FileDown,ChartColumn,MousePointer2,Plus,Minus,Check,ChevronRight,ScanLine,FileChartColumn,X,RefreshCw,FileSpreadsheet,Database,ArrowUpRight},
  setup(){
    const loaded=ref(false),img=ref(null),canvas=ref(null),chart=ref(blank(1)),idx=ref(0),selected=ref(-1),pointA=ref(null),calibrating=ref(false),mode=ref('move'),message=ref(''),zoom=ref(1),working=ref(false),history=ref([]),page=ref(1),localSrc=ref(''),state=ref(''),showScale=ref(false)
    const original=ref(null)
    let version=0,drag=null
    const c=chart
    const ready=computed(()=>valid(c.value))
    const hasData=computed(()=>ready.value&&c.value.points.length>0&&!calibrating.value)
    const preset=computed(()=>!!paper.value?.chart&&idx.value>=0)
    const help=computed(()=>calibrating.value?(pointA.value?'再点击绘图区右上角（最高值）':'点击绘图区左下角（零点或最低值）'):mode.value==='add'?'点击柱顶或散点中心添加读数。':'拖动定位点微调；选中后可用方向键逐像素移动。')
    function put(q,src){
      c.value=clone(q)
      original.value=clone(q)
      page.value=q.page
      if(localSrc.value!==src)loaded.value=false;localSrc.value=src;selected.value=q.points.length?0:-1
      history.value=[];pointA.value=null;calibrating.value=!q.box
      showScale.value=!q.box;mode.value='move';message.value='';state.value='';zoom.value=1
      nextTick(()=>{if(canvas.value)canvas.value.scrollTo(0,0)})
    }
    const edits=new WeakMap()
    function remember(){
      if(!paper.value||idx.value<0||!localSrc.value)return
      if(!edits.has(paper.value))edits.set(paper.value,{})
      edits.get(paper.value)[idx.value]=clone(c.value)
    }
    function selectExample(i){
      remember()
      ++version;working.value=false
      const t=paper.value.chart
      idx.value=i
      put({...t.plots[i],page:t.page},t.src)
      const edited=edits.get(paper.value)?.[i]
      if(edited?.box){ c.value=clone(edited);selected.value=c.value.points.length?0:-1 }
    }
    async function pageLoad(n){
      remember()
      const v=++version
      working.value=true
      try{
        const src=await ui.page(paper.value.file,n)
        if(v!==version)return
        idx.value=-1
        put(blank(n),src)
      }catch(e){if(v===version){page.value=c.value.page;message.value=e.message}}
      finally{if(v===version)working.value=false}
    }
    function mountPaper(p){
      if(p===paper.value)return
      remember()
      ++version
      paper.value=p;idx.value=-1;working.value=false;localSrc.value='';chart.value=blank(1)
      page.value=p?.figures?.[0]?.page||1
      if(p?.chart)selectExample(0)
    }
    function save(){
      history.value=[...history.value.slice(-29),clone(c.value)]
      state.value=''
    }
    function undo(){
      if(calibrating.value&&c.value.box){calibrating.value=false;pointA.value=null;return}
      if(history.value.length){c.value=history.value.pop();selected.value=-1;state.value='';calibrating.value=!c.value.box;pointA.value=null}
    }
    function project(e){
      const im=img.value,r=im.getBoundingClientRect()
      return [Math.round((e.clientX-r.left)*im.naturalWidth/r.width),Math.round((e.clientY-r.top)*im.naturalHeight/r.height)]
    }
    function assign(p,x,y){
      const [l,t,r,b]=c.value.box
      p.x=Math.min(r,Math.max(l,x));p.y=Math.min(b,Math.max(t,y))
    }
    function begin(e){
      if(working.value||e.button!==0)return
      const [x,y]=project(e)
      if(calibrating.value){
        if(!pointA.value){pointA.value=[x,y];return}
        const [l,b]=pointA.value
        if(x-l<12||b-y<12){message.value='两角方向或距离不正确，请重新选择左下角。';pointA.value=null;return}
        save();c.value.box=[l,y,x,b];c.value.points=[];selected.value=-1
        calibrating.value=false;pointA.value=null;message.value='请核对下限和上限，然后识别柱形或逐点标记。'
        mode.value=c.value.mode==='points'?'add':'move'
      }else if(mode.value==='add'){
        const [l,t,r,b]=c.value.box
        if(x<l||y<t||x>r||y>b){message.value='请在标定框内部取点。';return}
        save();selected.value=c.value.points.length;c.value.points.push({x,y,label:'点 '+(selected.value+1)})
      }
    }
    function grab(e,i){
      if(calibrating.value)return
      selected.value=i;drag=i;save();e.currentTarget.setPointerCapture(e.pointerId)
    }
    function move(e){
      if(drag===null)return
      if(c.value.points[drag])assign(c.value.points[drag],...project(e))
    }
    function adjust(dx,dy){
      const p=c.value.points[selected.value]
      if(!p)return
      save();assign(p,p.x+dx,p.y+dy)
    }
    function key(e){
      if(!e.key.startsWith('Arrow')||e.target.tagName==='INPUT')return
      e.preventDefault()
      adjust(...({ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]})[e.key])
    }
    function remove(i){
      save();c.value.points.splice(i,1);selected.value=Math.min(i,c.value.points.length-1)
    }
    const pos=(x,y)=>({left:100*x/img.value.naturalWidth+'%',top:100*y/img.value.naturalHeight+'%'})
    const rect=computed(()=>{
      if(!loaded.value||!img.value||!c.value.box||!img.value.naturalWidth)return {}
      const [l,t,r,b]=c.value.box
      return {...pos(l,t),width:100*(r-l)/img.value.naturalWidth+'%',height:100*(b-t)/img.value.naturalHeight+'%'}
    })
    async function detect(){
      const v=++version
      working.value=true
      try{
        const form=new FormData()
        form.set('file',await (await fetch(localSrc.value)).blob())
        form.set('box',JSON.stringify(c.value.box))
        const {points}=await ui.api('digitize',form)
        if(v!==version)return
        if(!points.length)throw Error('未检出实心柱。请检查基线位置或改用手动加点。')
        save()
        c.value.points=points.map((p,i)=>({...p,label:(points.length===c.value.points.length&&c.value.points[i]?.label)||'柱 '+(i+1)}))
        mode.value='move';selected.value=0;message.value='识别到 '+points.length+' 根候选柱，请核对柱顶与误差线。'
      }catch(e){if(v===version)message.value=e.message}finally{if(v===version)working.value=false}
    }
    function send(){
      const item=clone(c.value),p=paper.value
      if(!p.readings)p.readings=[]
      const key=item.page+'|'+item.title
      p.readings=p.readings.filter(x=>x.key!==key)
      p.readings.push({key,item})
      state.value='当前读数已写入综合报告。'
      ui.go('case')
    }
    function exportCsv(){
      ui.download('csv',csvFile(c.value,{name:paper.value.name,sha:paper.value.report.sha}))
    }
    function analyze(){
      const r=rowsCsv(c.value).map(row=>[row[0],row[2]])
      ui.analyze([['类别','图表估读 Y'],...r],paper.value.name+' · '+c.value.title+' · 图表估读.csv')
    }
    window.studioBind=mountPaper
    window.studioOpen=async(i)=>{
      if(i>=0&&paper.value?.chart)selectExample(i)
      if(!localSrc.value&&paper.value&&!working.value)await pageLoad(page.value)
    }
    watch(localSrc,async()=>{await nextTick();if(img.value)show(img.value)})
    return {loaded,paper,chart,canvas,img,idx,page,showScale,working,history,step,ready,hasData,help,mode,dragEnd:()=>drag=null,selected,calibrating,pointA,zoom,localSrc,message,state,preset,selectExample,pageLoad,detect,send,exportCsv,analyze,begin,grab,move,adjust,remove,undo,key,pos,rect,val,valueText,xVal,
      resetChart:()=>put(original.value,localSrc.value),calibrate:()=>{pointA.value=null;calibrating.value=true;showScale.value=true;message.value=''},
      openExample:()=>ui.melo(),upload:()=>$('#files').click(),viewPage:()=>ui.open(c.value.page),onLoad:()=>{loaded.value=true}}
  },template:document.getElementById('studioTemplate').innerHTML
})
studio.mount('#plotApp')
window.stagePage=transition
refreshMotion()
transition('home')


