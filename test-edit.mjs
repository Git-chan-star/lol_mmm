import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {matchEvents,detect,choose}=require('./public/highlights.js')
const {plan,mix}=require('./public/timeline.js')
const frames=Array.from({length:600},(_,t)=>({t,k:Math.floor(t/24),d:0,a:0,conf:1,level:10,life:.8}))
const ranked=detect(frames,600)
assert.equal(ranked.length,24)
assert.equal(choose(ranked,90).length,10)
assert.equal(choose(ranked,90,100).length,10)
assert.equal(choose(ranked.map(s=>({...s,score:40})),90).length,10)
assert.equal(choose(ranked,180,600,[],3).length,3)
assert.equal(choose(ranked,180,600,[],16).length,16)
const pin=[22,25],auto=choose(ranked,120,600,[pin])
assert.ok(auto.includes(pin)&&auto.length===11&&!auto.some(c=>c.scene===ranked[0]))
for(let i=20;i<24;i++)Object.assign(frames[i],{enemies:4,allies:3})
for(let i=23;i<27;i++)Object.assign(frames[i],{life:.03})
for(let i=24;i<30;i++)Object.assign(frames[i],{enemies:0,me:{x:450,y:201}})
frames[28].overlay=true
const best=detect(frames,600)[0]
assert.ok(best.surrounded&&best.win&&best.end<28)
const soloFight=(foes,helpers=0,death=Infinity)=>Array.from({length:60},(_,t)=>({
 t,conf:1,k:+(t>=23),d:+(t>=death),a:0,me:{x:420,y:215},
 life:t>=22&&t<29?.03:.8,allies:1+helpers,enemies:t>=18&&t<27?foes:0
}))
for(const n of [2,3]){
 const play=detect(soloFight(n),60)[0]
 assert.ok(play.solo&&!play.win&&play.surrounded)
 assert.ok(play.start<=16&&play.end>27&&play.end<29)
 assert.ok(!detect(soloFight(n,1),60)[0].solo)
 // Death at 32s is ten seconds after low HP, only five after escape.
 assert.equal(detect(soloFight(n,0,32),60)[0].low,undefined)
}
const quiet=soloFight(1).map(f=>({...f,life:.8}))
const single=detect(quiet,60)[0]
assert.ok(single.end-single.peak>=1&&single.end-single.peak<=1.5)
const exact=detect(quiet,60,[{t:22.78,id:1,kills:1},{t:22.78,id:2,assist:true}])[0]
assert.deepEqual(exact.hits,[22.78])
assert.equal(exact.count,1)
const timeline={info:{frames:[{timestamp:0,participantFrames:{1:{level:9}},events:[
 {type:'CHAMPION_KILL',timestamp:51000,killerId:1,victimId:8,victimDamageReceived:[{participantId:1,magicDamage:30,physicalDamage:700},{participantId:5,magicDamage:900}]},
 {type:'BUILDING_KILL',teamId:100,towerType:'NEXUS_TURRET',timestamp:120000},
 {type:'BUILDING_KILL',teamId:200,killerId:1,towerType:'NEXUS_TURRET',timestamp:191000,position:{x:13000,y:13200}},
 {type:'GAME_END',winningTeam:100,timestamp:203000}
]}]}}
const extra=matchEvents(timeline,[1],1)
assert.equal(extra[0].damage,730)
assert.equal(extra[0].t,50)
assert.ok(!detect([],220,extra).find(s=>s.peak===50).reason.includes('킬 0 → 1'))
assert.ok(extra[1].backdoor)
assert.ok(detect([],220,extra)[0].backdoor)
assert.throws(()=>matchEvents(timeline,[1,3,5]))
globalThis.AudioBuffer=class{
 constructor(opts){Object.assign(this,opts);this.data=Array.from({length:this.numberOfChannels},()=>new Float32Array(this.length))}
 getChannelData(n){return this.data[n]}
}
const edits=Array.from({length:12},(_,i)=>Object.assign([i*10+.125,i*10+3.78],{scene:{hits:[i*10+2]}}))
for(const slow of [true,false]){
 let total=0
 for(const c of plan(edits,slow)){
  const buffer=new AudioBuffer({sampleRate:44100,length:44100*4,numberOfChannels:1})
  buffer.data[0].fill(1,44100*2,44100*2+441)
  const sink={async *buffers(){yield {timestamp:c.a-.125,buffer}}}
  const audio=await mix(c,sink,null,1,0,()=>{})
  const t=audio.data[0].findIndex(x=>x>.5)/48000
  assert.ok(Math.abs(c.source(t)-c.hits[0])<.0001)
  assert.equal(c.start*1600,total)
  total+=audio.length
 }
}
for(const mode of ['pulse','drift']){
 const song=require('./public/timeline.js').score(mode)
 assert.ok(song.length>480000&&song.data[0].some(x=>x>.1))
}
const plain=plan([Object.assign([0,2],{scene:{hits:[1],impact:null}})],true)[0]
assert.equal(plain.frames,60)
assert.deepEqual(plain.hits,[])
const constant=new AudioBuffer({sampleRate:48000,length:48000,numberOfChannels:1})
constant.data[0].fill(1)
const mixed=await mix({...plain,hits:[1]},null,constant,0,.5,()=>{})
assert.ok(mixed.data[0][48000]<mixed.data[0][30000]*.6)
const outro=await mix({frames:45,start:60,ending:true},null,constant,0,.5,()=>{})
assert.ok(outro.data[0].at(-1)<.001)
console.log('PASS: top N, disadvantage, separate survival horizon, timeline, 24 sync markers with cuts, speed changes and resampling')


// Two user-added ranges with no automatic highlights must draw every frame.
{
 const {paint,assignEffects}=runInNewContext(readFileSync(new URL('./public/render.js',import.meta.url),'utf8')+'\n;({paint,assignEffects})')
 const edits=plan([[12,17],[72,78]].map(range=>Object.assign(range,{pinned:true})),true)
 assignEffects(edits)
 let drawn=0
 const frame={width:1920,height:1080}
 const ctx={canvas:{width:1280,height:720},fillRect(){},createRadialGradient(){return {addColorStop(){}}},
  drawImage(source,...rect){
   assert.equal(source,frame)
   assert.deepEqual(rect,[0,0,1280,720])
   drawn++
  }}
 for(const edit of edits){
  assert.equal(edit.hits.length,0)
  for(let i=0;i<edit.frames;i++)paint(ctx,frame,edit,edit.source((i+.5)/30))
 }
 assert.equal(drawn,330)
}

{
 const {chapters,syncMusic}=require('./public/timeline.js')
 assert.deepEqual(chapters('0:00 First\n03:20 - Next\n1:00:00'),[
  {start:0,end:200,name:'First'},{start:200,end:3600,name:'Next'},{start:3600,name:'Track 3'}])
 assert.throws(()=>chapters('01:00 A\n00:05 B'))
 const pcm=new Float32Array(48000*4)
 pcm.fill(.9,96000,97000)
 const music={sampleRate:48000,getChannelData:()=>pcm}
 syncMusic(plan([Object.assign([0,3],{hit:1})],true),music)
 assert.ok(music.offsetSamples>30000&&music.offsetSamples<46000)
}

const {mixes}=require('./public/timeline.js')
assert.deepEqual(mixes.map(m=>m.length),[17,30])
for(const mix of mixes)mix.forEach((p,i)=>assert.ok(p.start<p.end&&(!i||mix[i-1].end<=p.start)))

{
 const pixels=new Uint8ClampedArray(144*48*4)
 const meter={drawImage(){},getImageData:()=>({data:pixels})}
 const {castInset}=runInNewContext(readFileSync(new URL('./public/render.js',import.meta.url),'utf8')+'\n;({castInset})',{canvas:()=>({getContext:()=>meter})})
 let shown=0
 const frame={width:1920,height:1080},ctx={canvas:frame,save(){},restore(){},drawImage(){shown++}}
 const edit={scene:{}}
 const sample=t=>castInset(ctx,frame,edit,t,t-1)
 sample(0)
 for(let x=25;x<90;x++)pixels.set([10,188,195,255],(144*20+x)*4)
 sample(.1)
 assert.equal(shown,0)
 sample(.14)
 assert.equal(shown,1)
 pixels.fill(0)
 sample(.6)
 assert.equal(shown,1)
}
console.log('PASS: 47 mix ranges, transient alignment and cast meter gating')
