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
 if(best){
  const number=(right,second)=>{
   let value=null,quality=.59
   for(let x=right-2;x<=right+2;x++){
    const a=digit(x),b=digit(x+(second?8:-8))
    if(a.s<quality)continue
    value=b.s>.67?(second?a.n*10+b.n:b.n*10+a.n):a.n
    quality=a.s
   }
   return value
  }
  const blue=number(24,false),red=number(56,true)
  if(blue!=null&&red!=null)best.gap=red-blue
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
// The bottom HUD uses smaller, fixed-position level glyphs than K/D/A.
// 18-bit rows of the digits only, not champion art.
const levelMasks=[
 "000000lc00lc00740074007400740074007400740000",
 "000001hc02io00u8003k003k007400e800sg03400000",
 "000001hc00xs001s003k00ow005c005c00xs01hc0000",
 "000000ao00ao00ow00ow00hs00w000w00340003k0000",
 "0000034002dc02dc032800xs001s005c00xs01hc0000",
 "0000007400lc00e8016o01hc02io02io02io01hc0000",
 "00000340001s003k003k00740074007400e800e80000",
 "000001hc02io00xs02io01hc02io01q802io01hc0000",
 "000001hc02io00xs02io01hc00ao007400lc00e80000",
 "000009o009so03h403h403h403h403a003h403cg0000",
 "000004s004s001lc01lc01lc01lc01lc01lc01m80000",
 "000009o009so039k03680368036o037k039c03js0000",
 "000009o009lk036g0368038w036g036g03a003cg0000",
 "000009io09io0374038w0380039s039s03js03680000",
 "000009vc09s003gg03jk03a0036g036g03a003cg0000",
 "000009i809k0037k03b403cg03h403a003h403cg0000",
 "000009vc09hk03680374036o036o036o037k03b40000",
 "000009o009so03a003h403cg03h403h403a003cg0000",
 "000009o009so03a003h403cg0374036o038g037k0000",
 "00000by00kb006vg00y400y401qk03bg06h80ozc0000"
].map(s=>s.match(/..../g).map(row=>parseInt(row,36)))
function readLevel(data){
 const rows=[]
 for(let y=45;y<56;y++){
  let row=0
  for(let x=72;x<90;x++)row=row*2+Number(data[(y*640+x)*4+1]>116)
  rows.push(row)
 }
 let best=0,level=null
 for(let i=0;i<levelMasks.length;i++){
  let union=0,overlap=0
  for(let y=0;y<11;y++){
   const m=levelMasks[i][y]
   for(let p=m|rows[y];p;p&=p-1)union++
   for(let p=m&rows[y];p;p&=p-1)overlap++
  }
  if(overlap>8&&overlap/union>Math.max(.42,best)){best=overlap/union;level=i+1}
 }
 return level
}
// Half-size 16:9 field. A champion bar has a dark level badge, a long
// framed HP strip and a short vertical span. Minion bars lack a badge.
function readField(p,stride=4){
 const w=960,bars=[]
 function color(j){
  const r=p[j],g=p[j+1],b=p[j+2]
  return r>98&&r>g+49&&r>b+40?1:g>90&&g>r+32&&g>b+26?2:b>130&&b>r+55&&b>g+20?3:0
 }
 function dark(j){return p[j]+p[j+1]+p[j+2]<163}
 for(let y=28;y<452;y++){
  for(let x=14,j=(y*w+14)*stride;x<903;x++,j+=stride){
   const team=color(j)
   if(!team||color(j-stride)===team||color(j+2*stride)!==team||!dark(j-3*stride))continue
   if(x>782&&y>290||x<142&&y<65||x<170&&y>270)continue
   let bright=0,shadow=0,tint=0
   for(let dy=-2;dy<=3;dy++)for(let dx=-11;dx<=-3;dx++){
    const i=j+(dy*w+dx)*stride
    if(dark(i))shadow++
    if(team===1?p[i]>p[i+2]+20:p[i+2]>p[i]+12)tint++
    if(p[i]+p[i+1]+p[i+2]>320)bright++
   }
   if(shadow<27||!bright||tint<22)continue
   let thick=0
   for(let h=-4;h<=4;h++){
    const k=j+h*w*stride
    if(color(k+stride)===team&&color(k+2*stride)===team&&dark(k-3*stride))thick++
   }
   if(thick<3)continue
   let fill=0,empty=0,off=0
   for(let k=0;k<52;k++){
    const i=j+k*stride
    if(color(i)===team){if(off<5)fill=k+1;off=0}
    else {off++;if(p[i]+p[i+1]+p[i+2]<91)empty++}
   }
   if(fill+empty<44||fill<3)continue
   let above=0,below=0
   for(let h=1;h<=7;h++){
    let top=0,base=0
    for(let k=0;k<52;k+=4){
     if(dark(j+(k-h*w)*stride))top++
     if(dark(j+(k+h*w)*stride))base++
    }
    above=Math.max(top,above);below=Math.max(base,below)
   }
   if(above<6||below<6||bars.some(b=>Math.abs(b.x-x-26)<35&&Math.abs(b.y-y)<9))continue
   bars.push({x:x+26,y,team,hp:fill/52});x+=49;j+=49*stride
  }
 }
 const me=bars.find(b=>b.team===2)
 const close=bars.filter(b=>me&&Math.hypot(b.x-me.x,b.y-me.y)<325)
 const foes=close.filter(b=>b.team===1),friends=close.filter(b=>b.team===3)
 // Check the camera rectangle in the enemy base on a standard right minimap.
 let whites=0
 for(let y=377;y<425;y++)for(let x=901;x<955;x++){
  const i=(y*w+x)*stride
  if(Math.min(p[i],p[i+1],p[i+2])>182)whites++
 }
 let core=0
 if(whites>17)for(let y=100;y<414;y+=3)for(let x=220;x<730;x+=3){
  const i=(y*w+x)*stride
  if(p[i]>190&&p[i]>p[i+1]+27&&p[i+2]>110&&p[i+2]>p[i+1]-22)core++
 }
 // Detect the large dark scoreboard overlay, not the small K/D/A HUD.
 let board=0
 for(let y=128;y<408;y+=14)for(let x=237;x<723;x+=18){
  const i=(y*w+x)*stride
  if(p[i]<36&&p[i+1]<53&&p[i+2]<62&&p[i+1]>p[i])board++
 }
 return {me,foes,allies:me?1+friends.length:0,enemies:foes.length,base:core>88,overlay:board>270}
}
// Distinguish evidence needed for classification from footage shown to viewers.
const near=(a,b)=>b.t>a.t&&b.t-a.t<=6.1
const countAround=(frames,fn)=>frames.filter(fn).length
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
function annotate(samples){
 for(let i=0;i<samples.length;i++){
  const f=samples[i],p=samples[i-1]
  f.drop=0;f.burst=0
  if(!p||!near(p,f)||p.overlay||f.overlay)continue
  if(p.life&&f.life&&p.d===f.d)f.drop=Math.max(0,p.life-f.life)
  // Compare only spatially matched visible bars. This is a percentage
  // of enemy health lost, never an attribution of damage to this player.
  if(f.t-p.t>1.5||!p.me||!f.me)continue
  const pool=[...p.foes||[]]
  for(const b of f.foes||[]){
   const distance=a=>Math.hypot((a.x-p.me.x)-(b.x-f.me.x),(a.y-p.me.y)-(b.y-f.me.y))
   pool.sort((a,c)=>distance(a)-distance(c))
   if(!pool.length||distance(pool[0])>108)continue
   const lost=pool.shift().hp-b.hp
   if(lost>.07&&lost<.91)f.burst+=lost
  }
 }
}
function detect(samples,duration,extra=[]){
 const valid=samples.filter(s=>s.conf>=.665)
 annotate(valid)
 const events=[],spikes=[]
 const confirms=(a,b)=>near(a,b)&&b.k>=a.k&&b.k-a.k<=2&&b.d>=a.d&&b.d-a.d<=1&&b.a>=a.a&&b.a-a.a<=3
 for(let i=2;i+1<valid.length;i++){
  const [prev,b,n,after]=valid.slice(i-2,i+2)
  if(!confirms(prev,b)||!near(b,n)||!confirms(n,after)||n.d<b.d||n.d>b.d+1||n.a<b.a||n.a>b.a+4)continue
  const t=n.killTime??(b.t+n.t)/2
  if(n.k>b.k&&n.k-b.k<=5)events.push({t,from:b.k,to:n.k,d:b.d})
  else if(n.k===b.k&&n.a>b.a&&(n.enemies||b.enemies||n.drop>.08||b.drop>.08))events.push({t,from:b.k,to:n.k,d:b.d,assist:true})
 }
 const groups=[]
 for(const e of events){
  const g=groups.at(-1)
  // Continuous pursuit (Vayne/Katarina) keeps a combo together. Split
  // separated plays when a scoreboard or a long quiet interval intervenes.
  const bridge=g&&valid.filter(f=>f.t>g.peak&&f.t<e.t)
  if(g&&e.t-g.peak<=11&&e.t-g.first<=25&&g.to===e.from&&e.d===g.d&&
    !bridge.some(f=>f.overlay)&&!(e.t-g.peak>6&&bridge.length>=4&&bridge.every(f=>f.enemies===0&&f.drop<.03))){
   g.peak=e.t;g.to=e.to;g.hits.push(e.t);g.assist||=e.assist
  }else groups.push({...e,first:e.t,peak:e.t,hits:[e.t]})
 }
 const closest=(t,lo,hi)=>groups.filter(g=>t>=g.first-lo&&t<=g.peak+hi).sort((a,b)=>Math.abs(t-a.peak)-Math.abs(t-b.peak))[0]
 for(let i=1;i<valid.length;i++){
  const f=valid[i]
  if(!(f.life>0&&f.life<=.05)||spikes.some(t=>f.t-t<=12))continue
  if(!valid.some(s=>s.t>=f.t-10&&s.t<f.t&&s.d===f.d&&s.life>.18))continue
  // A low reading can occur mid-chase. Start the survival clock only
  // after pressure subsides, but keep the quiet verification time offscreen.
  const pressure=s=>!s.overlay&&(s.enemies>=1&&s.enemies<=5||s.drop>.03||s.burst>.09)
  const recent=valid.slice(0,i).filter(s=>s.t>=f.t-5&&s.enemies>=2&&s.enemies<=5&&!s.overlay)
  const chase=recent.length>=2||f.enemies>=1&&f.enemies<=5
  let escape=f.t
  if(chase){
   const tail=valid.slice(i).filter(s=>s.t<=f.t+12)
   const calm=s=>s.life>0&&!s.overlay&&!pressure(s)&&(s.me||s.life>.05)
   const exit=tail.find((s,j)=>j>0&&calm(s)&&tail[j+1]&&calm(tail[j+1])&&near(s,tail[j+1]))
   if(!exit)continue
   escape=exit.t
  }
  const later=valid.find(s=>s.t>=escape+8&&s.t<=escape+12&&s.life>0)
  if(!later||later.d!==f.d||later.k<f.k)continue
  const run=valid.slice(i,valid.indexOf(later)+1)
  if(run.length<4||run.some((s,j)=>s.d!==f.d||j&&!near(run[j-1],s)))continue
  spikes.push(f.t)
  const g=closest(f.t,7,5)
  if(g){g.low=f.t;g.escape=escape}
  else groups.push({peak:f.t,first:f.t,low:f.t,escape,hits:[f.t],from:0,to:0,d:f.d})
 }
 // Include disengagements and high-pressure trades even with no KDA change.
 for(const f of valid){
  if(f.overlay||!f.enemies||f.enemies>5||closest(f.t,9,8))continue
  const run=valid.filter(b=>b.t>=f.t-3&&b.t<=f.t&&!b.overlay)
  const loss=run.reduce((n,b)=>n+b.burst,0)
  if((loss>.53&&f.me||f.enemies>=2&&f.drop>.22)&&run.some(b=>b!==f&&b.enemies)){
   groups.push({peak:f.t,first:f.t,hits:[f.t],from:0,to:0,d:f.d,trade:true})
  }
 }
 // Enemy base pressure alone cannot prove a backdoor. Require a sustained
 // disadvantage, isolated push, red nexus and the disappearance of the HUD.
 const endgame=valid.filter(f=>f.t>duration-35&&!f.overlay)
 const base=endgame.filter(f=>f.base&&f.me&&f.allies===1&&f.enemies<=1)
 if(base.length>=2&&endgame.at(-1)?.t<duration-1&&base.at(-1).t>duration-12&&
    countAround(endgame,f=>f.base&&f.allies>=2)<2&&countAround(valid,f=>f.t>duration-180&&f.gap>=6)>=4){
  const peak=base.at(-1).t
  groups.push({peak,first:base[0].t,hits:[peak],from:0,to:0,backdoor:true})
 }
 for(const info of extra){
  if(info.t<0||info.t>=duration)continue
  let g=closest(info.t,2,2)
  if(!g&&!info.backdoor)g=groups.find(v=>v.official?.some(k=>k.id===info.id)&&info.t-v.peak<=11&&info.t>=v.peak&&info.t-v.first<25)
  if(!g){
   g={peak:info.t,first:info.t,hits:[info.t],from:0,to:0,d:valid.findLast(f=>f.t<=info.t)?.d}
   groups.push(g)
  }
  // Prefer precise event times over the midpoint between HUD samples.
  // A kill and its assist can belong to both selected participants.
  if(!g.official?.some(e=>e.t===info.t)){
   const idx=g.hits.findIndex(t=>Math.abs(t-info.t)<=1&&!g.official?.some(e=>e.t===t))
   if(idx<0)g.hits.push(info.t)
   else g.hits[idx]=info.t
   g.hits.sort((a,b)=>a-b)
   g.first=g.hits[0];g.peak=g.hits.at(-1)
  }
  if(info.assist)g.assist=true
  g.official=[...g.official||[],info]
 }
 const scenes=[]
 for(const g of groups){
  const {first,peak,from,to,low,hits,official=[]}=g
  const count=Math.max(to-from,...official.map(v=>Math.max(v.kills||0,official.filter(e=>e.id===v.id&&e.kills).length)))
  const begin=Math.min(low??first,first)
  const fight=valid.filter(f=>f.t>=begin-9&&f.t<=Math.max(peak,low??peak)+1&&!f.overlay)
  const hp=fight.filter(f=>f.life>0)
  const lost=hp.reduce((best,f,i)=>Math.max(best,...hp.slice(0,i).map(b=>b.life-f.life)),0)
  const level=official.find(v=>v.level)?.level||fight.at(-1)?.level
  const damage=official.reduce((n,v)=>n+(v.damage||0),0)
  const burst=Math.max(0,...fight.map(f=>fight.filter(b=>b.t>f.t-3&&b.t<=f.t).reduce((s,b)=>s+b.burst,0)))
  const pressure=damage?damage/(450+90*(level||10)):burst*10/(6+(level||10)*.4)
  const stressed=fight.filter(f=>f.t>=(low??begin)-5&&f.t<=(low??begin)&&f.enemies>=2&&f.enemies<=5)
  const surrounded=low!=null&&stressed.length>=2
  const resolved=(count||g.assist)&&valid.some(f=>f.t>=peak+2&&f.t<=peak+6&&!f.overlay&&f.d===g.d&&f.me&&f.enemies<=1&&f.life)
  const win=official.some(v=>v.outnumbered)||Boolean(resolved&&
   countAround(fight,f=>f.allies>=1&&f.allies<=3&&f.enemies>=4&&f.enemies<=5)>=2)
  const solo=!win&&(official.some(v=>v.solo)||Boolean(count&&resolved&&
   countAround(fight,f=>f.t>=begin-5&&f.allies===1&&f.enemies>=2&&f.enemies<=3)>=2&&
   !fight.some(f=>f.t>=begin-5&&f.allies>1)))
  const backdoor=g.backdoor||official.some(v=>v.backdoor)
  // Start at approach/first exchange, not a fixed offset from the kill.
  const extended=solo||win||surrounded
  let start=begin-2.55,last=begin
  for(const f of [...fight].reverse()){
   if(f.t>=begin)continue
   if(last-f.t>2.6||f.t<begin-(extended?8:6))break
   if(f.drop>.04||f.burst>.08||(f.enemies&&f.enemies<=5&&(extended||begin-f.t<2.5))){
    start=Math.min(start,f.t-(extended?2:1.25));last=f.t
   }
  }
  const before=valid.filter(f=>f.t>=start&&f.t<begin&&f.overlay).at(-1)
  start=Math.min(begin,Math.max(0,start,before?before.t+.5:0))
  // Hold the gold/kill cue. Continue only while there is pursuit, damage
  // or an immediate trade death (as in Escape Artist and Shimadah).
  let end=Math.max(peak,low||0)+(count===1?1.05:1.35)
  if(g.escape>peak)end=Math.max(end,g.escape+.65)
  for(const f of valid.filter(f=>f.t>peak&&f.t<=peak+6)){
   if(f.overlay){end=Math.min(end,f.t-.35);break}
   if(f.t>end+.7)break
   if(f.d>g.d){end=f.t+.55;break}
   if(f.drop>.03||f.burst>.09||f.enemies>0&&f.enemies<=5&&f.life<.22)end=Math.max(end,f.t+1.15)
  }
  if(backdoor){start=Math.max(0,peak-9);end=Math.min(duration,peak+5)}
  end=Math.min(duration,end)
  if(end-start<.5)continue
  const title=[backdoor?'역전 백도어 후보':'',win?'수적 열세 교전 승리 추정':solo?'1대2 또는 1대3 승리 추정':'',low!=null&&!count&&!damage?(surrounded?'다대일 5% 생존 추정':'체력 5% 이하 생존 추정'):'',
   count>=2?count+'킬 연속':count?'교전 중 처치':g.assist?'어시스트':g.trade||damage?'집중 교전':''].filter(Boolean).join(' · ')
  const reason=[to>from?'킬 '+from+' → '+to:'',level?'Lv.'+level:'',low!=null?'8초 이상 생존 확인':lost>.05?'체력 약 '+Math.round(lost*100)+'%p 감소':'',
   damage?'처치 대상에게 준 기록 피해 '+Math.round(damage):burst>.1?'주변 적 체력 감소 약 '+Math.round(burst*100)+'%p':'',
   official.length?'기록 #'+[...new Set(official.map(v=>v.id))].join(' · #'):'',surrounded?'적 2명 이상 접근 추정':''].filter(Boolean).join(' · ')
  const execution=burst>=.45&&fight.some(f=>f.me&&f.enemies&&f.enemies<=3)
  const score=Math.round((backdoor?420:0)+(win?100:solo?85:0)+(surrounded?5:0)+(low!=null?4:0)+
   (count?130+95*(count-1):0)+Math.min(2,pressure)*(damage?120:55)+(execution?35:0)+(g.assist?18:0))
  const impact=official.filter(v=>v.kills||v.damage>=600||v.backdoor).at(-1)?.t??
   events.filter(v=>!v.assist&&hits.includes(v.t)).at(-1)?.t??(backdoor?peak:null)
  const centers=fight.filter(f=>f.me).map(f=>({t:f.t,x:f.me.x/960,y:(f.me.y+48)/540}))
  scenes.push({start,end,peak,hits,title,reason,score,impact,count,low,win,solo,backdoor,surrounded,damage,centers})
 }
 return scenes.sort((a,b)=>b.score-a.score||a.peak-b.peak)
}
// Optional Riot Match-V5 timeline. Seconds = game clock - clock at video start.
// Do not assign the damage of an entire minute to a single kill.
function matchEvents(json,players,offset=0){
 const frames=json?.info?.frames
 if(!Array.isArray(frames)||!frames.length||!players.length||players.length>2||
    players.some(id=>!Number.isInteger(id)||id<1||id>10)||!Number.isFinite(offset))throw Error('타임라인과 참가자 번호(1~10)를 확인하세요.')
 const all=frames.flatMap(f=>f.events||[]).filter(e=>Number.isFinite(e.timestamp)).sort((a,b)=>a.timestamp-b.timestamp)
 const results=[]
 const team=id=>id<=5?100:200
 const distance=(a,b)=>a&&b?Math.hypot(a.x-b.x,a.y-b.y):Infinity
 for(const id of new Set(players)){
  if(!frames.some(f=>f.participantFrames?.[id]))throw Error('타임라인에 해당 참가자가 없어요.')
  const side=team(id),nexus=side===100?{x:13200,y:13200}:{x:1600,y:1600}
  const levelAt=t=>all.filter(e=>e.type==='LEVEL_UP'&&e.participantId===id&&e.timestamp<=t).at(-1)?.level||
   frames.filter(f=>f.timestamp<=t).at(-1)?.participantFrames?.[id]?.level
  const kills=all.filter(e=>e.type==='CHAMPION_KILL')
  for(const e of kills){
   const own=e.killerId===id
   if(!own&&!e.assistingParticipantIds?.includes(id))continue
   const damage=(e.victimDamageReceived||[]).filter(d=>d.participantId===id)
    .reduce((s,d)=>s+(d.magicDamage||0)+(d.physicalDamage||0)+(d.trueDamage||0),0)
   const local=kills.filter(k=>Math.abs(k.timestamp-e.timestamp)<10000&&distance(k.position,e.position)<2300)
   const involved=new Set(local.flatMap(k=>[k.killerId,k.victimId,...k.assistingParticipantIds||[]]).filter(p=>p>=1&&p<=10))
   const allies=[...involved].filter(p=>team(p)===side).length
   const balance=local.reduce((s,k)=>s+(team(k.victimId)===side?-1:1),0)
   const multi=all.find(k=>k.type==='CHAMPION_SPECIAL_KILL'&&k.killerId===id&&k.killType==='KILL_MULTI'&&Math.abs(k.timestamp-e.timestamp)<100)
   results.push({t:e.timestamp/1000-offset,id,damage,level:levelAt(e.timestamp),kills:own?multi?.multiKillLength||1:0,
    assist:!own,outnumbered:allies>=1&&allies<=3&&involved.size-allies>=4&&balance>0,
    solo:own&&allies===1&&involved.size>=3&&involved.size<=4&&balance>0&&!local.some(k=>k.victimId===id)})
  }
  const finish=all.find(e=>e.type==='GAME_END'&&e.winningTeam===side)
  if(!finish)continue
  const push=all.filter(e=>e.type==='BUILDING_KILL'&&e.killerId===id&&e.teamId!==side&&
   e.towerType==='NEXUS_TURRET'&&distance(nexus,e.position)<2500&&finish.timestamp-e.timestamp<45000&&
   e.timestamp<=finish.timestamp&&!(e.assistingParticipantIds||[]).length)
  const deficit=frames.some(f=>{
   if(f.timestamp<finish.timestamp-300000||f.timestamp>finish.timestamp)return false
   const values=Object.values(f.participantFrames||{})
   return values.length===10&&values.reduce((s,p)=>s+(team(p.participantId)===side?-1:1)*p.totalGold,0)>=4000
  })
  const exposed=all.some(e=>e.type==='BUILDING_KILL'&&e.teamId===side&&e.towerType==='NEXUS_TURRET'&&e.timestamp<finish.timestamp)
  if(push.length&&(deficit||exposed))results.push({id,t:finish.timestamp/1000-offset,backdoor:true})
 }
 return results.sort((a,b)=>a.t-b.t)
}
function choose(scenes,limit,duration=Infinity,pinned=[],requested=10){
 const cuts=[...pinned]
 let remaining=limit-pinned.reduce((n,[a,b])=>n+b-a,0)
 const top=Math.min(20,Math.max(1,Math.floor(requested)||10))
 for(const s of [...scenes].sort((a,b)=>b.score-a.score)){
  const n=cuts.length-pinned.length
  if(n>=top)break
  if(s.score<15||s.end-s.start>remaining+.001||cuts.some(([a,b])=>s.start<b+1&&s.end>a-1))continue
  cuts.push(Object.assign([s.start,s.end],{scene:s}))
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
  progress(t/last*.72)
  const s=await add(t)
  if(previous&&s.conf&&t-previous.t<=8&&(s.k>previous.k&&s.k-previous.k<=5||s.a>previous.a)||
    s.enemies>=2&&s.enemies<=5&&!s.overlay||s.base||s.life>0&&s.life<=.14||previous?.life>.4&&s.life>0&&previous.life-s.life>=.35){
   for(let u=Math.max(0,t-2*step);u<=t+step&&u<last;u++)if(!frames.has(u))refine.add(u)
  }
  if(s.conf)previous=s
 }
 await add(last)
 let done=0
 for(const u of [...refine].sort((a,b)=>a-b)){
  progress(.72+.28*done++/refine.size)
  await add(u)
 }
 const all=[...frames.values()].sort((a,b)=>a.t-b.t)
 // Refine confirmed counter changes without adding samples to the scoring window.
 const good=all.filter(f=>f.conf>=.665)
 for(let i=1;i+1<good.length;i++){
  const a=good[i-1],b=good[i]
  if(b.k!==a.k+1||good[i+1].k<b.k||b.t-a.t>1.5)continue
  let lo=a.t,hi=b.t
  for(let j=0;j<4;j++){
   const mid=(lo+hi)/2,f=await read(mid)
   if(!(f.conf>=.665)||f.k!==a.k&&f.k!==b.k)break
   if(f.k===a.k)lo=mid
   else hi=mid
  }
  b.killTime=(lo+hi)/2
 }
 return {scenes:detect(all,duration),readings:all.filter(f=>f.conf).length,samples:all.length,frames:all}
}
return {readScore,readLife,readLevel,readField,matchEvents,detect,choose,scan}
})()
if(typeof module!=='undefined')module.exports=Highlights
