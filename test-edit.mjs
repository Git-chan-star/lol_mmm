import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {matchEvents,detect,choose}=require('./public/highlights.js')
const {plan,mix}=require('./public/timeline.js')
const frames=Array.from({length:600},(_,t)=>({t,k:Math.floor(t/24),d:0,a:0,conf:1,level:10,life:.8}))
const ranked=detect(frames,600)
assert.equal(ranked.length,24)
assert.equal(choose(ranked,90).length,8)
assert.equal(choose(ranked,90,'rank',3).length,3)
for(let i=20;i<24;i++)Object.assign(frames[i],{enemies:4,allies:3})
for(let i=23;i<27;i++)Object.assign(frames[i],{life:.03})
for(let i=24;i<30;i++)Object.assign(frames[i],{enemies:0,me:{x:450,y:201}})
frames[28].overlay=true
const best=detect(frames,600)[0]
assert.ok(best.surrounded&&best.win&&best.end<28)
const timeline={info:{frames:[{timestamp:0,participantFrames:{1:{level:9}},events:[
 {type:'CHAMPION_KILL',timestamp:51000,killerId:1,victimId:8,victimDamageReceived:[{participantId:1,magicDamage:30,physicalDamage:700},{participantId:5,magicDamage:900}]},
 {type:'BUILDING_KILL',teamId:100,towerType:'NEXUS_TURRET',timestamp:120000},
 {type:'BUILDING_KILL',teamId:200,killerId:1,towerType:'NEXUS_TURRET',timestamp:191000,position:{x:13000,y:13200}},
 {type:'GAME_END',winningTeam:100,timestamp:203000}
]}]}}
const extra=matchEvents(timeline,[1],1)
assert.equal(extra[0].damage,730)
assert.equal(extra[0].t,50)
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
console.log('PASS: top N, disadvantage, separate survival horizon, timeline, 24 sync markers with cuts, speed changes and resampling')
