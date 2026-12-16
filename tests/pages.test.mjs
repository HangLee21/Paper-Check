import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {columns,matchColumns,checkStats,compare} from '../docs/analysis.js'
const require=createRequire(import.meta.url)
globalThis.jStat=require('../docs/vendor/jstat.js').jStat
const rows=readFileSync(new URL('../docs/sample.csv',import.meta.url),'utf8').trim().split(/\r?\n/).map(l=>l.split(','))
const hits=matchColumns(columns(rows))
assert.deepEqual(hits.map(h=>[h.first,h.last]),[[2,6]])
assert.equal(hits[0].values[0],0.10935884)
rows[3][0]=''
assert.equal(matchColumns(columns(rows)).length,0)
assert.equal(matchColumns(columns([['a','b'],[1,1],[1,1],[1,1],[1,1]])).length,0)
assert.equal(columns([['a'],[1.5],[2.5],[3.5]])[0].variance,1)
const stats=checkStats('t(28) = 2.36, p = .01. F(1, 30) = 4.17, p = .05. χ²(2)=5.991, P=.05')
assert.deepEqual(stats.map(t=>t.bad),[true,false,false])
assert.ok(Math.abs(stats[0].p-.0254774)<.00001)
const a=Array(1600).fill(0), b=a.slice()
a[5]=b[34]=1
assert.equal(compare(a,b).best,1)
console.log('Pages analysis checks passed')
