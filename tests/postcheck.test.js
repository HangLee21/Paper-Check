const assert=require('node:assert/strict')
const check=require('../static/postcheck')
const scan=require('../evaluation/frozen-v13b.json')
// These checks use only the reference order and page numbers, not the course handout.
const refs=[[19],[18,23],[16],[27],[16],[],[18],[18],[23]]
  .map((pages,i)=>['test-'+(i+1),pages,'test'])
const before=JSON.stringify(scan)
const results=check(scan,refs)
assert.equal(JSON.stringify(scan),before)
assert.deepEqual(results.map(r=>r.status),['常规候选对应','需实验记录','需实验记录','需核对补图','需实验记录','图号待核对','方向不符','常规候选对应','扩展候选'])
assert.deepEqual(check({...scan,sha:'another'},refs),[])
const c=scan.cross[0]
function changed(patch){return check({...scan,cross:[{...c,...patch}]},refs)}
assert.equal(changed({sha:'another',name:'WO2015085096A1.pdf'})[8].status,'缺指定专利')
assert.equal(changed({extended:[]})[8].status,'未匹配')
for(const patch of [{labels:['pre-miR21','tRNA-Val']},{other:102},{page:18},{labels:null}]){
  assert.equal(changed({extended:c.extended.map(h=>({...h,...patch}))})[8].status,'未匹配')
}
assert.equal(changed({extended:c.extended.map(h=>({...h,direction:'水平翻转'}))})[6].status,'扩展候选')
assert.equal(check({...scan,bands:scan.bands.map(h=>({...h,op:'原向'}))},refs)[0].status,'方向不符')
console.log('Post-scan checks passed')
