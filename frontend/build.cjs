const fs=require('fs')
require('esbuild').buildSync({
  entryPoints:['studio.js'],bundle:true,outfile:'../static/studio.min.js',
  define:{'process.env.NODE_ENV':'"production"',__VUE_OPTIONS_API__:'true',__VUE_PROD_DEVTOOLS__:'false',__VUE_PROD_HYDRATION_MISMATCH_DETAILS__:'false'},
  minify:true,legalComments:'eof'
})
const index='../static/index.html'
const html=fs.readFileSync(index,'utf8')
const start=html.indexOf('<section id="plots"'),end=html.indexOf('<section id="images"')
if(end<0)throw Error('workbench missing')
fs.writeFileSync(index,html.slice(0,start<0?end:start)+fs.readFileSync('chart.html','utf8')+'\n'+html.slice(end))
const licenses=['vue','motion','motion-dom','motion-utils','framer-motion','lucide-vue-next','@vue/runtime-dom','@vue/compiler-dom','@vue/shared','@vue/reactivity','@vue/compiler-core','@vue/runtime-core','@babel/parser','estree-walker','entities','source-map-js','csstype','tslib']
fs.writeFileSync('../static/THIRD-PARTY.txt',licenses.map(name=>{
 let path='node_modules/'+name
 if(!fs.existsSync(path))return ''
 let f=fs.readdirSync(path).find(x=>/^licen[sc]e/i.test(x))
 return f?name+'\n'+fs.readFileSync(path+'/'+f,'utf8'):''
}).join('\n\n'))
