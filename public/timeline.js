// A single edit decision list maps both video frames and PCM samples to
// source timestamps. Only the output grid is quantized, never decode time.
const Timeline=(()=>{
 const fps=30,hz=48000
 function plan(cuts,flow){
  let cursor=0
  return cuts.map(c=>{
   const [a,b]=c,hits=(c.scene&&'impact' in c.scene?[c.scene.impact]:c.scene?.hits?.length?c.scene.hits:[c.hit??c.scene?.peak]).filter(t=>t!=null&&t>=a&&t<b)
   const peak=hits.at(-1)
   const left=flow&&peak!=null&&(c.scene?.score??200)>=175?Math.max(a,peak-.23):b
   const right=left===b?b:Math.min(b,peak+.13)
   const slow=(right-left)/.68,span=left-a+slow+b-right
   const frames=Math.max(1,Math.round(span*fps)),start=cursor
   cursor+=frames
   function source(u){
    const t=u*span*fps/frames
    if(t<=left-a)return a+t
    if(t<=left-a+slow)return left+(t-left+a)*.68
    return right+t-(left-a)-slow
   }
   return {a,b,start,frames,source,hits,scene:c.scene}
  })
 }
 // Each decoded audio packet carries its own PTS. Write only the part
 // overlapping this cut. Preserve gaps and stream offsets as silence.
 async function mix(c,sink,music,volume,musicVol,check){
  const len=c.frames*(hz/fps)
  const out=new AudioBuffer({numberOfChannels:2,length:len,sampleRate:hz})
  const channels=[out.getChannelData(0),out.getChannelData(1)]
  let i=0,found=false
  if(sink&&volume>0){
   for await(const {buffer,timestamp} of sink.buffers(Math.max(0,c.a-.2),c.b)){
    check()
    const l=buffer.getChannelData(0),r=buffer.numberOfChannels>1?buffer.getChannelData(1):l
    while(i<len){
     const offset=(c.source(i/hz)-timestamp)*buffer.sampleRate
     if(offset>=l.length)break
     if(offset>=0){
      const k=Math.floor(offset),n=Math.min(l.length-1,k+1),d=offset-k
      const gain=volume*Math.min(1,i/192,(len-i)/192)
      channels[0][i]=(l[k]+d*(l[n]-l[k]))*gain
      channels[1][i]=(r[k]+d*(r[n]-r[k]))*gain
      found=true
     }
     i++
    }
   }
   if(!found)throw Error('이 구간에서 게임 오디오를 읽지 못했어요. 원본의 소리와 구간을 확인해 주세요.')
  }
  if(music&&musicVol){
   const gain=new Float32Array(len)
   for(let j=0;j<len;j+=48){
    const dt=c.hits?.length?c.source(j/hz)-c.hits.at(-1):Infinity
    const swell=Math.max(0,1-Math.abs(dt+.46)/.74)
    const duck=Math.max(0,1-Math.abs(dt)/.23)
    const release=Math.max(0,1-Math.abs(dt-.38)/.45)
    // Leave a pocket for the game cue, then bring the beat back up.
    const level=(.78+.25*swell-.61*duck+.38*release)*musicVol
    gain.fill(level*(c.ending?Math.min(1,(1-j/len)*1.4):1)*Math.min(1,(c.start/fps+j/hz)*20),j,j+48)
   }
   for(let ch=0;ch<2;ch++){
    const src=music.getChannelData(Math.min(ch,music.numberOfChannels-1))
    for(let j=0;j<len;j++){
     const m=(Math.floor((j+c.start*hz/fps)*music.sampleRate/hz)+(music.offsetSamples||0))%src.length
     channels[ch][j]=Math.max(-1,Math.min(1,channels[ch][j]+src[m]*gain[j]))
    }
   }
  }
  return out
 }
 // Original eight-bar instrumental. Render once at the same rate as the edit.
 function score(style){
  const fast=style==='pulse',beat=60/(fast?144:112),tau=Math.PI*2
  const track=new AudioBuffer({numberOfChannels:2,length:Math.round(32*beat*hz),sampleRate:hz})
  let seed=129
  const notes=fast?[38,41,34,36,38,33,34,36]:[41,36,38,34,41,40,38,36]
  for(let ch=0;ch<2;ch++){
   const out=track.getChannelData(ch)
   for(let i=0;i<out.length;i++){
    const b=i/hz/beat,bar=Math.floor(b/4),q=Math.floor(b*4)%16
    const root=440*2**((notes[bar]-69)/12),t=b%4*beat,u=b%1*beat,v=b%.5*beat
    const phase=tau*root*t
    const env=Math.min(1,t*15,(4*beat-t)*10)
    const pad=env*(Math.sin(phase*2)+Math.sin(phase*3.003)+Math.sin(phase*(bar%3?2.38:2.52)+ch*.24))
    const bass=Math.sin(phase)*Math.min(1,u*33,(beat-u)*24)*Math.exp(-u*3)
    const pattern=fast?[0,7,12,15,7,0,19,12]:[12,7,0,7,15,12,19,7]
    const tone=root*2**(1+pattern[(q>>1)+(bar%2)*2&7]/12)
    const arp=Math.sin(tau*tone*v)*Math.min(1,v*230,(beat/2-v)*120)*Math.exp(-v*15)
    const kick=(fast||Math.floor(b)%2===0)?Math.sin(tau*(48*u+2*(1-Math.exp(-50*u))))*Math.exp(-u*14):0
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const noise=(seed/2147483648-1)*(.13*Math.exp(-v*75)+(Math.floor(b)%2?.31*Math.exp(-u*24):0))
    out[i]=Math.tanh(.14*pad+.48*bass+.23*arp+.9*kick+noise)*Math.min(1,i/200,(out.length-i)/200)
   }
  }
  return track
 }
 // Line up the first prominent impact with a nearby musical attack.
 function syncMusic(edits,music){
  const edit=edits.find(e=>e.hits.length&&e.scene?.score>=175)||edits.find(e=>e.hits.length)
  if(!edit||!music)return
  const hit=edit.hits.at(-1)
  let lo=0,hi=edit.frames/fps
  for(let i=0;i<16;i++){const mid=(lo+hi)/2;if(edit.source(mid)<hit)lo=mid;else hi=mid}
  const rate=music.sampleRate,src=music.getChannelData(0),step=Math.round(rate*.01)
  const at=Math.floor((edit.start/fps+hi+.055)*rate)
  let best=0,offset=0,last=0
  for(let i=-step;i<rate*1.5;i+=step){
   let e=0
   for(let j=0;j<step;j+=4)e+=Math.abs(src[(at+i+j)%src.length])
   const onset=(e-last)*(1-.25*i/rate)
   if(i>=0&&onset>best){best=onset;offset=i}
   last=e
  }
  music.offsetSamples=offset
 }
 function chapters(text){
  const rows=[]
  for(const line of text.trim().split(/\r?\n/)){
   if(!line.trim())continue
   const match=line.trim().match(/^(?:(\d+):)?(\d+):([0-5]\d)(?:\s+|[-–|]+|$)(.*)$/)
   const start=match&&Number(match[1]||0)*3600+Number(match[2])*60+Number(match[3])
   if(!match||!Number.isFinite(start)||(match[1]&&+match[2]>=60)||start<=(rows.at(-1)?.start??-1))throw Error('시작 시간을 오름차순으로 입력하세요.')
   if(rows.length)rows.at(-1).end=start
   rows.push({start,name:match[4].replace(/^[-–|]\s*/,'')||'Track '+(rows.length+1)})
  }
  return rows
 }
 // Metadata only. Playback requires the user's corresponding mix.
 const mixes=[chapters(`00:00 Tobu - Mesmerize
04:16 Tobu - Color
08:30 Alan Walker - Spectre
12:16 Tobu - Seven
16:09 Different Heaven & EH!DE - My Heart
20:36 Alex Skrindo & Stahl! - Moments
23:52 Different Heaven - Nekozilla
26:38 Tobu - Infectious
30:52 Tobu - Candyland
34:12 DEAF KEV - Invincible
38:45 Vanze - Forever
42:57 Tobu - Life
46:00 Alan Walker - Force
50:01 Jim Yosef - Firefly
54:17 Tobu & Itro - Sunburst
57:28 Tobu - Good Time
1:00:46 Jim Yosef - Lights`),
 chapters(`00:01 Robin Hustin x TobiMorrow - Light It Up (feat. Jex)
03:05 Blazars - Northern Lights
06:12 Lost Sky - Where We Started (feat. Jex)
09:54 Diamond Eyes - Flutter
13:54 Jim Yosef - Speed
17:18 Diamond Eyes - 23
21:47 ROY KNOX - Earthquake
24:45 Jim Yosef & Anna Yvette - Linked
28:29 Jim Yosef - Can't Wait (feat. Anna Yvette)
31:56 Unknown Brain x Rival - Control (feat. Jex)
34:43 Lost Sky - Fearless pt.II (feat. Chris Linton)
37:58 Spektrem - Shine
42:17 Defqwop - Awakening
45:56 Tobu - Lost
48:58 Jim Yosef & Alex Skrindo - Ruby
52:08 Unknown Brain - Superhero (feat. Chris Linton)
55:09 EMDI - Hurts Like This (feat. Veronica Bravo)
57:33 Cartoon - On & On (feat. Daniel Levi)
1:01:02 BEAUZ & JVNA - Crazy
1:04:10 Ascence - Places Like That
1:07:09 Diviners feat. Contacreast - Tropic Love
1:11:51 K-391 - Earth
1:15:45 Koven x ROY KNOX - About Me
1:18:19 Unknown Brain x Rival - Control (Music Video)
1:21:07 Kaivon - First Love (feat. Pauline Herr)
1:24:51 Poylow - Got Me (feat. Nito-Onna)
1:28:14 Sam Ourt, AKIAL & Srikar - Escape
1:30:07 Elektronomia - Summersong 2018
1:34:23 Julius Dreisig & Zeus X Crona - Invisible
1:37:45 Culture Code - Feel Again (feat. Harley Bird)`)]
 mixes[0].at(-1).end=3869
 mixes[1].at(-1).end=6098
 mixes[1][5].end=1306
 return {fps,plan,mix,score,syncMusic,chapters,mixes}
})()
if(typeof module!=='undefined')module.exports=Timeline
