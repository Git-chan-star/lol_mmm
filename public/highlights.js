// K/D/A is the recording player's own scoreboard. Reject uncertain readings.
// 8 x 12 four-level digit and slash masks, in a normalized 1080p HUD.
const Highlights=(()=>{
const masks=[
 '012332101221012213100013130000131300001313000013130000131300001313000013131000130221112200133210',
 '000132000123330000112300000023000000230000002300000023000000230000002300000023000000230000002200',
 '002332101231012201100023000000130000002200000231000023100001310000132000012200001220000013333333',
 '011232100221012200000023000000230000012200013320000001220000002300000012010000131221022201233210',
 '000002310000133100012231000132310012212100120121013101311220013123100131233333330000012100000121',
 '123333331220000012200000122000001222331001200122000000230000001300000013000000231221113200233310',
 '000023000001320000022000001310000122000001333310022101221310001313000013131000130221112200223310',
 '133333330000001300000122000001310000023000001310000023000001210000013000001220000023100000220000',
 '002332100221012213100013131000230221012201333330122101222310001323000012130000121221012200233310',
 '001233200231012213100013230000131310002302210132002333310000122000002310000121000002200000132000',
 '000002200000121010001300100122001001210010023000101210001013000010220000012100000130000012200000'
].map(s=>{
 const a=Float32Array.from(s,Number),mean=a.reduce((t,v)=>t+v,0)/96
 const norm=Math.sqrt(a.reduce((t,v)=>t+(v-mean)**2,0))
 return a.map(v=>(v-mean)/norm)
})
// Search both separators before decoding, so team score, CS and timer are excluded.
function readScore(gray,w=384,y=7,origin=127){
 const cache=new Map()
 function at(x){
  if(cache.has(x))return cache.get(x)
  const a=new Float32Array(96),scores=new Float32Array(11)
  let sum=0,sq=0,k=0
  for(let r=0;r<12;r++)for(let i=0;i<8;i++){
   const v=gray[(y+r)*w+x+i]
   a[k++]=v;sum+=v;sq+=v*v
  }
  const norm=Math.sqrt(Math.max(0,sq-sum*sum/96))
  if(norm>205){
   for(let j=0;j<11;j++){
    let dot=0
    for(let i=0;i<96;i++)dot+=a[i]*masks[j][i]
    scores[j]=dot/norm
   }
  }
  cache.set(x,scores)
  return scores
 }
 function digit(x){
  let best=0,n=-1
  for(let dx=-1;dx<=1;dx++){
   const scores=at(x+dx)
   for(let i=0;i<10;i++){
    const s=scores[i]-.035*Math.abs(dx)
    if(s>best){best=s;n=i}
   }
  }
  return {n,s:best}
 }
 let best=null
 for(let width of [1,2]){
  for(let d=-2;d<=1;d++){
   const first=origin+width*8+d,slash=at(first)[10]
   if(slash<.55)continue
   for(let deaths of [1,2]){
    for(let offset=-1;offset<=1;offset++){
     const second=first+15+(deaths-1)*8+offset,slash2=at(second)[10]
     if(slash2<.55)continue
     const numbers=(x,n)=>Array.from({length:n},(_,i)=>digit(x+8*i))
     const kills=numbers(first-8*width,width),dead=numbers(first+7,deaths),assist=numbers(second+7,1)
     const extra=digit(second+15)
     if(extra.s>.64)assist.push(extra)
     const digits=[...kills,...dead,...assist]
     if(digits.some(z=>z.s<.51))continue
     const conf=(slash+slash2+digits.reduce((n,z)=>n+z.s,0))/(digits.length+2)
     if(conf<.665||best&&best.conf>=conf)continue
     const value=a=>a.reduce((n,z)=>10*n+z.n,0)
     best={k:value(kills),d:value(dead),a:value(assist),conf}
    }
   }
  }
 }
 return best
}
// Sample several lines of the player's bottom HUD, excluding the white HP text.
function readLife(data,stride=4){
 const ends=[]
 for(const row of [38,39,40,44,46]){
  let start=-1,last=-1
  for(let x=116;x<=416;x++){
   const p=(640*row+x)*stride,r=data[p],g=data[p+1],b=data[p+2]
   if(g>57&&g>r+28&&g>b+28){
    if(start<0)start=x
    if(last<0||x-last<6||last>=224&&last<322&&x<=322)last=x
   }
  }
  if(start>=116&&start<=124&&last-start>=2)ends.push(Math.min(1,(last-118)/296))
 }
 if(ends.length<3)return null
 return ends.sort((a,b)=>a-b)[Math.floor(ends.length/2)]
}
// Only use a change if readings before and after agree. Count increases,
// not official multi-kill medals. A gap or a reset starts a new sequence.
function detect(samples,duration){
 const valid=samples.filter(s=>s.conf>=.665)
 const events=[],spikes=[]
 const near=(a,b)=>b.t-a.t<=6.1&&b.t>a.t
 const confirms=(a,b)=>near(a,b)&&b.k>=a.k&&b.k-a.k<=2&&b.d>=a.d&&b.d-a.d<=1&&b.a>=a.a&&b.a-a.a<=3
 for(let i=2;i+1<valid.length;i++){
  const [prev,before,now,after]=valid.slice(i-2,i+2)
  if(now.k<=before.k||now.k-before.k>5||!confirms(prev,before)||!near(before,now)||!confirms(now,after))continue
  if(now.d<before.d||now.d>before.d+1||now.a<before.a||now.a>before.a+4)continue
  events.push({t:now.t-(now.t-before.t)*.5,from:before.k,to:now.k,d:before.d})
 }
 for(let i=1;i<valid.length;i++){
  const f=valid[i]
  if(!(f.life>0&&f.life<=.05)||spikes.some(t=>f.t-t<=12))continue
  const lead=valid.filter(s=>s.t>=f.t-10&&s.t<f.t&&s.d===f.d&&s.life>.18)
  if(!lead.length)continue
  const later=valid.find(s=>s.t>=f.t+8&&s.t<=f.t+11.5&&s.life>0)
  if(!later||later.d!==f.d||later.k<f.k)continue
  const run=valid.filter(s=>s.t>=f.t&&s.t<=later.t)
  if(run.length<4||run.some((s,j)=>s.d!==f.d||j&&!near(run[j-1],s)))continue
  spikes.push(f.t)
 }
 const groups=[]
 for(const e of events){
  const prev=groups.at(-1)
  if(prev&&e.t-prev.peak<=11&&e.t-prev.first<=21&&prev.to===e.from&&e.d===prev.d){
   prev.peak=e.t;prev.to=e.to;prev.hits.push(e.t)
  }else groups.push({...e,peak:e.t,first:e.t,hits:[e.t]})
 }
 for(const t of spikes){
  const group=groups.filter(g=>t>=g.first-7&&t<=g.peak+5).sort((a,b)=>Math.abs(t-a.peak)-Math.abs(t-b.peak))[0]
  if(group)group.low=t
  else groups.push({peak:t,first:t,low:t,hits:[t],from:0,to:0})
 }
 const scenes=[]
 for(const group of groups){
  const {first,peak,from,to,low,hits}=group
  const count=to-from
  const begin=Math.min(low??first,first)
  const fight=valid.filter(s=>s.t>=begin-12&&s.t<=peak+2)
  const hp=fight.filter(s=>s.life>0)
  const lost=hp.reduce((best,f,i)=>Math.max(best,...hp.slice(0,i).map(b=>b.life-f.life)),0)
  const assist=fight.length>1&&fight.at(-1).a>fight[0].a
  // Ignore isolated last hits without evidence of a fight.
  if(count===1&&!low&&lost<.16&&!assist)continue
  let start=begin-(low?9:count>1?7:6)
  for(let j=hp.length-1;j>0;j--){
   const f=hp[j],b=hp[j-1]
   if(f.t>=start-1.5&&f.t<=first&&f.t-b.t<=4&&b.life-f.life>.045)start=Math.min(start,b.t-1.3)
  }
  const end=Math.min(duration,Math.max(peak+3.4,low?low+8.5:0))
  start=Math.max(0,begin-12,start)
  const title=[low?'체력 5% 이하 생존 추정':'',count>=2?count+'킬 연속':count?'교전 중 처치':''].filter(Boolean).join(' · ')
  const reason=[count?'내 킬 '+from+' → '+to:'',low?'8초 이상 데스 증가 없음':lost>.05?'체력 바 약 '+Math.round(lost*100)+'%p 감소':'',assist?'어시스트 증가':''].filter(Boolean).join(' · ')
  const score=(count>=3?300:count===2?105:20)+(low?170:0)+count*15+Math.round(lost*40)+(assist?10:0)
  scenes.push({start,end,peak,hits,title,reason,score,count,low})
 }
 return scenes.sort((a,b)=>b.score-a.score||a.peak-b.peak)
}
function choose(scenes,limit,mode){
 const cuts=[]
 let remaining=limit
 for(const s of scenes){
  if(mode==='focus'&&!s.low&&s.count<2)continue
  if(mode==='strict'&&!s.low&&s.count<3)continue
  if(mode==='multi'&&s.count<2||mode==='life'&&!s.low)continue
  if(s.end-s.start>remaining+.001||cuts.some(([a,b])=>s.start<b+1&&s.end>a-1))continue
  const cut=[s.start,s.end]
  cut.scene=s;cuts.push(cut)
  remaining-=s.end-s.start
 }
 return cuts.sort((a,b)=>a[0]-b[0])
}
// Read a sparse pass, then refine the seconds in which kills or low HP
// first appeared. No full-video frame buffers are kept in memory.
async function scan(duration,read,progress){
 const step=duration>540?4:duration>150?2:1
 const frames=new Map(),last=Math.max(0,duration-.1)
 async function add(t){
  if(!frames.has(t))frames.set(t,{t,...await read(t)})
  return frames.get(t)
 }
 let previous
 const refine=new Set()
 for(let t=0;t<last;t+=step){
  progress(t/last*.72,'본인 킬·데스·어시스트와 체력 바를 읽고 있어요.')
  const s=await add(t)
  if(previous&&s.conf&&t-previous.t<=8&&s.k>previous.k&&s.k-previous.k<=5||
    s.life>0&&s.life<=.14||previous?.life>.4&&s.life>0&&previous.life-s.life>=.35){
   for(let u=Math.max(0,t-2*step);u<=t+step&&u<last;u++)if(!frames.has(u))refine.add(u)
  }
  if(s.conf)previous=s
 }
 await add(last)
 let done=0
 for(const u of [...refine].sort((a,b)=>a-b)){
  progress(.72+.28*done++/refine.size,'처치 전후와 생존 여부를 1초 간격으로 확인하고 있어요.')
  await add(u)
 }
 const all=[...frames.values()].sort((a,b)=>a.t-b.t)
 return {scenes:detect(all,duration),readings:all.filter(f=>f.conf).length,samples:all.length}
}
return {readScore,readLife,detect,choose,scan}
})()
if(typeof module!=='undefined')module.exports=Highlights
