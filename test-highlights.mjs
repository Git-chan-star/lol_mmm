import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {readScore,readLife,detect,choose,scan}=createRequire(import.meta.url)('./public/highlights.js')
const frame=t=>({t,conf:.93,k:3,d:0,a:0,life:.91})
const sequence=(fn,n=90)=>Array.from({length:n},(_,t)=>({...frame(t),...fn(t)}))
const get=frames=>detect(frames,frames.length)
const unchanged=sequence(()=>({}))
assert.deepEqual(get(unchanged),[])
assert.deepEqual(get(sequence(t=>({k:t===20?6:3}))),[])
assert.deepEqual(get(sequence(t=>({k:t===20?0:3}))),[])
assert.deepEqual(get(sequence(t=>({a:t<10?0:2}))),[])
assert.deepEqual(get(sequence(t=>({d:t<20?0:1,life:t>=15?.02:.8}))),[])
assert.deepEqual(get(sequence(t=>({life:t>=85?.02:.8}))),[])
assert.deepEqual(get(sequence(t=>({k:t<20?1:6,conf:t>=10&&t<20?0:.96}))),[])
assert.equal(readScore(new Uint8Array(384*44)),null)
const life=new Uint8Array(640*76*4)
assert.equal(readLife(life),null)
for(let y=37;y<48;y++)for(let x=120;x<131;x++)life[(640*y+x)*4+1]=140
assert.ok(readLife(life)>.03&&readLife(life)<.05)
const frames=sequence(t=>({
 k:3+(t>=16)+(t>=50)+(t>=55)+(t>=61)+(t>=77)+(t>=82),
 life:t>=14&&t<24?.03:.8
}))
const scenes=get(frames)
assert.deepEqual(scenes.map(x=>x.count),[3,1,2])
assert.equal(scenes[1].low,14)
const strict=choose(scenes,90,'strict')
assert.equal(strict.length,2)
assert.equal(strict[0].scene.low,14)
assert.deepEqual(strict[1].scene.hits,[49.5,54.5,60.5])
assert.equal(choose(scenes,90,'life').length,1)
assert.equal(choose(scenes,90,'focus').length,3)
assert.ok(choose(scenes,90,'strict').reduce((s,[a,b])=>s+b-a,0)<50)
assert.deepEqual(choose(scenes,3,'focus'),[])
const single=get(sequence(t=>({k:t>=20?4:3,life:t>=18?.6:1})))
assert.equal(choose(single,60,'strict').length,0)
assert.equal(choose(single,60,'wide').length,1)
const timeline=await scan(1800,async t=>{
 const {t:_,...f}=frames[Math.min(89,t)]
 return f
},()=>{})
assert.equal(choose(timeline.scenes,90,'strict').length,2)
assert.ok(timeline.samples<600)
assert.equal((await scan(90,async()=>({}),()=>{})).scenes.length,0)
console.log('PASS: no filler, OCR outlier, missing readings, death, survival, kill grouping, timing, filters, sparse scan')
