const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}
function intro(g,cover,t){
 const {width:w,height:h}=g.canvas
 const glide=1-(1-t)**3,exit=smooth((t-.79)/.21)
 // Hold the type on the left margin. The art drifts, then pushes into the cut.
 const k=1.015+.044*glide+.065*exit
 g.drawImage(cover,-w*(k-1)*.34,-h*(k-1)*.61,w*k,h*k)
 g.save()
 g.globalCompositeOperation='screen'
 const x=w*(1.8*t-.42)
 g.transform(1,0,-.38,1,0,0)
 const shine=g.createLinearGradient(x,0,x+w*.46,0)
 for(const [stop,c] of [[0,'#ffffff00'],[.65,'#e6ffb32e'],[.96,'#ffffff0c'],[1,'#ffffff00']])shine.addColorStop(stop,c)
 g.fillStyle=shine;g.fillRect(x,0,w*.46,h)
 g.fillStyle='#dcff8a';g.fillRect(x+.35*w,0,w*.0016,h)
 g.restore()
 for(let i=0;i<26;i++){
  const a=(i*.618+t*.18)%1,b=(i*.357-t*.32+1)%1
  g.fillStyle='rgba(209,255,132,'+(.52*Math.sin(Math.PI*b))+')'
  g.fillRect(w*a,h*b,w*(.001+i%4*.002),h*.002)
 }
 g.fillStyle='#e7ffbf';g.fillRect(0,h*.992,w*t,h*.008)
 g.fillStyle='rgba(232,255,193,'+exit*.32+')';g.fillRect(0,0,w,h)
}
// Both recordings were dedicated to the public domain under CC0.
const commonsTracks=Object.fromEntries(Object.entries({"trance":"b/b2/Frank_Nora_-_Trance_D_Base_Dance.ogg","west":"b/b0/Statusq_-_3_am_West_End.opus"}).map(([id,path])=>[id,{
 url:'https://upload.wikimedia.org/wikipedia/commons/'+path,
 credit:'https://commons.wikimedia.org/wiki/File:'+path.split('/').at(-1)
}]))
async function publicTrack(song){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000)
 try{
  activeUpload=controller
  const response=await fetch(song.url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!response.ok)throw Error()
  const bytes=await response.arrayBuffer()
  ensure()
  return await new OfflineAudioContext(2,1,48000).decodeAudioData(bytes)
 }catch{
  ensure()
  throw Error('음악을 불러오지 못했어요. 다른 곡을 선택하거나 다시 시도해 주세요.')
 }finally{clearTimeout(timer);activeUpload=null}
}
function assignEffects(plan){
 let pool=[],last
 for(const c of plan){
  if(!c.hits.length)continue
  if(!pool.length)pool=['echo','prism','flare','tunnel']
  const options=pool.filter(k=>k!==last)
  c.fx=last=options[Math.floor(Math.random()*options.length)]
  pool.splice(pool.indexOf(last),1)
 }
}
// Decode only the selected chapter, even for hour-long recordings.
async function readPart(M,file,part,maxSeconds){
 const input=new M.Input({formats:M.ALL_FORMATS,source:new M.BlobSource(file)})
 try{
  const audio=await input.getPrimaryAudioTrack()
  if(!audio||!await audio.canDecode())throw Error('곡의 시작 시간과 음악 파일을 확인하세요.')
  const start=part.start,end=Math.min(part.end??Infinity,start+maxSeconds,await input.computeDuration())
  if(!(end>start))throw Error('곡의 시작 시간과 음악 파일을 확인하세요.')
  let out,used=0
  for await(const {buffer,timestamp} of new M.AudioBufferSink(audio).buffers(start,end)){
   ensure()
   const rate=buffer.sampleRate
   out??=new AudioBuffer({numberOfChannels:Math.min(2,buffer.numberOfChannels),sampleRate:rate,length:Math.ceil((end-start)*rate)})
   const pos=Math.round((timestamp-start)*rate),from=Math.max(0,-pos),to=Math.min(buffer.length,out.length-pos)
   if(to<=from)continue
   for(let ch=0;ch<out.numberOfChannels;ch++)out.copyToChannel(buffer.getChannelData(ch).subarray(from,to),ch,pos+from)
   used+=to-from
  }
  if(!used)throw Error('곡의 시작 시간과 음악 파일을 확인하세요.')
  return out
 }finally{input.dispose()}
}
// Look for a sustained horizontal turquoise cast meter in the player's own HUD.
function castInset(ctx,frame,c,t,dt){
 if(dt< -1.55||dt>.32||!c.scene||c.scene.backdoor)return
 if(!c.meter)c.meter=canvas(144,48).getContext('2d',{willReadFrequently:true})
 const w=frame.width,h=frame.height
 c.meter.drawImage(frame,w*.39,h*.735,w*.22,h*.16,0,0,144,48)
 const pixels=c.meter.getImageData(0,0,144,48).data
 let row=-1
 for(let y=5;y<46;y++){
  let run=0
  for(let x=0;x<144;x++){
   const i=(y*144+x)*4
   run=pixels[i+1]>125&&pixels[i+2]>120&&pixels[i]<pixels[i+1]*.62?run+1:0
   if(run>=34&&x-run<52){row=y;break}
  }
  if(row>=0)break
 }
 if(row>=0){
  if(Math.abs(row-c.prevRow)<=2){
   c.strip??=canvas(640,106)
   c.strip.getContext('2d').drawImage(frame,w*.39,h*(.735+row/300-.028),w*.22,h*.037,0,0,640,106)
   c.shown=t
  }
  c.prevRow=row
 }else c.prevRow=undefined
 if(!c.strip||t-c.shown>.34)return
 const W=ctx.canvas.width,H=ctx.canvas.height
 ctx.save()
 ctx.globalAlpha=smooth(1-(t-c.shown)/.34)*smooth((.32-dt)/.16)
 ctx.drawImage(c.strip,W*.335,H*.695,W*.33,H*.097)
 ctx.restore()
}
function paint(ctx,frame,c,t){
 const {width:w,height:h}=ctx.canvas
 const hit=c.hits.reduce((p,k)=>Math.abs(k-t)<Math.abs(p-t)?k:p,Infinity)
 const dt=t-hit,primary=hit===c.hits.at(-1)
 const rise=smooth((dt+.84)/.81),release=1-smooth((dt-.055)/.43)
 const push=rise*release*((c.scene?.score??200)>=175?1:.48)
 const snap=smooth((dt+.065)/.084)*(1-smooth((dt-.019)/.17))*(primary?1:.62)
 // Blend nearby HUD observations so the crop never snaps between detections.
 let fx=.5,fy=.5,weight=1
 for(const f of c.scene?.centers||[]){
  const a=3*smooth(1-Math.abs(f.t-t)/.9)
  fx+=a*f.x;fy+=a*f.y;weight+=a
 }
 fx/=weight;fy/=weight
 const fxMode=c.fx||'echo'
 const zoom=1+.065*push+(fxMode==='tunnel' ? .18 : fxMode==='flare' ? .07 : .124)*push+(fxMode==='prism' ? .045 : .088)*snap
 const scale=Math.min(w/frame.width,h/frame.height)*zoom
 const dw=frame.width*scale,dh=frame.height*scale
 // Without a hit dt is -Infinity. Even zero shake times cos(-Infinity) is NaN.
 const x=(w-dw)*fx+(snap?w*.006*snap*Math.cos(dt*65):0)
 const y=(h-dh)*fy+(snap?h*.007*snap*Math.sin(dt*72):0)
 ctx.fillStyle='black';ctx.fillRect(0,0,w,h);ctx.drawImage(frame,x,y,dw,dh)
 if(fxMode==='prism'&&snap>.05){
  // Opposing displaced highlights, kept away from the crosshair.
  ctx.save()
  ctx.globalCompositeOperation='screen'
  for(const side of [-1,1]){
   ctx.globalAlpha=.16*snap
   ctx.drawImage(frame,x+side*w*.016*snap,y,dw,dh)
   const tint=ctx.createLinearGradient(side<0?0:w,0,w*fx,0)
   tint.addColorStop(0,side<0?'#06cbff':'#ff3366');tint.addColorStop(1,'transparent')
   ctx.fillStyle=tint;ctx.fillRect(0,0,w,h)
  }
  ctx.restore()
 }else if(fxMode==='flare'&&push>.01){
  ctx.save();ctx.globalCompositeOperation='screen'
  ctx.translate(w*fx,h*fy);ctx.rotate(-.13)
  const glow=ctx.createRadialGradient(0,0,0,0,0,w*.56)
  glow.addColorStop(0,'#fff4cd');glow.addColorStop(.27,'#ff9841');glow.addColorStop(1,'transparent')
  ctx.fillStyle=glow
  ctx.scale(1,.28);ctx.globalAlpha=.12*push;ctx.fillRect(-w,-w,2*w,2*w)
  ctx.scale(1,.1);ctx.globalAlpha=.55*snap;ctx.fillRect(-w,-w,2*w,2*w)
  ctx.restore()
 }else if(fxMode==='tunnel'&&push>.01){
  ctx.save()
  ctx.translate(w*fx,h*fy)
  ctx.strokeStyle='#daf4ff';ctx.globalAlpha=.16*snap+.07*push
  for(let i=0;i<46;i++){
   ctx.rotate(2*Math.PI/46)
   const r=h*(.35+.25*((i*17)%23)/23+.12*dt)
   ctx.lineWidth=h*(.001+i%3*.001)
   ctx.beginPath();ctx.moveTo(r,0);ctx.lineTo(r+h*(.12+.35*snap),0);ctx.stroke()
  }
  ctx.restore()
 }else if(fxMode==='echo'&&snap>.05){
  ctx.save();ctx.globalCompositeOperation='screen'
  for(const k of [.012,.032,.061]){
   ctx.globalAlpha=.082*snap
   ctx.drawImage(frame,x-dw*k*fx,y-dh*k*fy,dw*(1+k),dh*(1+k))
  }
  ctx.restore()
 }
 const join=smooth(1-(t-c.a)/.12)
 if(push+join>0){
  const shade=ctx.createRadialGradient(w*fx,h*fy,h*.19,w*fx,h*fy,h*.84)
  shade.addColorStop(0,'#00000000');shade.addColorStop(1,'rgba(2,8,20,'+(.48*push)+')')
  ctx.fillStyle=shade;ctx.fillRect(0,0,w,h)
  ctx.fillStyle='rgba(222,246,255,'+(.072*snap+.025*join)+')';ctx.fillRect(0,0,w,h)
 }
 if(Number.isFinite(dt))castInset(ctx,frame,c,t,dt)
 if(c.scene?.low&&zoom>1.001){
  const a=frame.width,b=frame.height
  ctx.drawImage(frame,a*.337,b*.897,a*.326,b*.103,w*.337,h*.897,w*.326,h*.103)
 }
}
async function renderMovie({forceWebM=false}={}){
 if(!cuts.length)throw Error('장면을 한 개 이상 선택해 주세요.')
 if(cuts.reduce((n,[a,b])=>n+b-a,0)>180.1)throw Error('구간의 합계를 3분 이내로 줄여 주세요.')
 if(!window.VideoEncoder||!window.AudioEncoder)throw Error('영상 인코딩을 지원하는 PC용 Chrome 또는 Edge에서 열어 주세요.')
 const M=globalThis.MovieCodecs
 if(!M)throw Error('편집 모듈 로드 실패. 새로고침하거나 로컬 설치 시 npm install 후 다시 실행하세요.')
 const plan=Timeline.plan(cuts,true),fps=Timeline.fps
 assignEffects(plan)
 const ending=$('#outro').value.trim()
 const owner=user?.id
 for(const edit of plan)edit.start+=fps
 const last=plan.at(-1).start+plan.at(-1).frames,tail=45,total=last+tail,seconds=total/fps
 const height=+$('#quality').value,width=height/9*16
 const c=canvas(width,height),ctx=c.getContext('2d')
 const volume=+$('#volume').value/100,musicVol=+$('#musicVol').value/100
 const style=$('#track').value
 const [,mixIndex,songIndex]=style.split(':')
 const part=style.startsWith('mix:')?Timeline.mixes[mixIndex][songIndex]:style.startsWith('part-')?Timeline.chapters($('#chapters').value)[Number(style.slice(5))]:null
 const bgm=style==='file'||part?$('#music').files[0]:null
 if((style==='file'||part)&&!bgm)throw Error('음악 파일을 선택해 주세요.')
 const max=height===1080?10000000:6000000
 const bitrate=cloud&&$('#bitrate').value==='cloud'?Math.min(max,Math.floor(42000000*8/seconds-128000)):max
 $('#listen audio')?.pause();$('#source').pause();$('#result video')?.pause();$('#result').hidden=true
 job('매드무비 제작 중 · 0%');$('#job').scrollIntoView({block:'center'})
 let input,out,finished=false
 try{
  const jpg=await jpeg(),skin=Artwork.caption(),champ=$("#champ").value.trim(),title=$("#title").value.trim()||"Mad Movie"
  const source=file instanceof Blob?new M.BlobSource(file):new M.UrlSource(new URL(objectURL,location.href))
  input=new M.Input({formats:M.ALL_FORMATS,source})
  const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
  if(!video||!await video.canDecode())throw Error('영상을 디코딩할 수 없어요. H.264 MP4로 다시 시도해 주세요.')
  if(audio&&volume&&!await audio.canDecode())throw Error('게임 소리 코덱을 지원하지 않아요. AAC 또는 Opus 원본을 사용하세요.')
  const sink=new M.CanvasSink(video,{poolSize:3})
  const audioSink=audio&&volume?new M.AudioBufferSink(audio):null
  const music=!musicVol?null:part?await readPart(M,bgm,part,seconds+2):bgm?await new OfflineAudioContext(2,1,48000).decodeAudioData(await bgm.arrayBuffer()):style==='off'||!musicVol?null:
   commonsTracks[style]?await publicTrack(commonsTracks[style]):
   Timeline.score(style==='auto'?(plan.some(x=>x.scene?.score>=200)||plan.length>=5?'pulse':'drift'):style)
  Timeline.syncMusic(plan,music)
  const withAudio=!!(audioSink||music)
  const mp4=!forceWebM&&await M.canEncodeVideo('avc',{width,height,bitrate})&&(!withAudio||await M.canEncodeAudio('aac',{numberOfChannels:2,sampleRate:48000,bitrate:128000}))
  const ext=mp4?'mp4':'webm'
  out=new M.Output({format:mp4?new M.Mp4OutputFormat():new M.WebMOutputFormat(),target:new M.BufferTarget()})
  const vs=new M.CanvasSource(c,{codec:mp4?'avc':'vp9',bitrate,keyFrameInterval:2})
  out.addVideoTrack(vs,{frameRate:fps})
  const sound=withAudio?new M.AudioBufferSource({codec:mp4?'aac':'opus',bitrate:128000}):null
  if(sound)out.addAudioTrack(sound)
  out.setMetadataTags({title,images:[{kind:'coverFront',mimeType:'image/jpeg',data:new Uint8Array(await jpg.arrayBuffer())}]})
  await out.start()
  const cover=await createImageBitmap(jpg)
  try{
   for(let i=0;i<fps;i++){
    ensure();intro(ctx,cover,i/(fps-1))
    await vs.add(i/fps,1/fps,{keyFrame:i===0})
   }
  }finally{cover.close()}
  if(sound)await sound.add(await Timeline.mix({start:0,frames:fps},null,music,0,musicVol,ensure))
  for(const edit of plan){
   ensure()
   // Sample the frame center to avoid systematically presenting peaks a frame late.
   const times=Array.from({length:edit.frames},(_,i)=>edit.source((i+.5)/fps))
   const pcm=sound?await Timeline.mix(edit,audioSink,music,volume,musicVol,ensure):null
   let i=0
   for await(const sample of sink.canvasesAtTimestamps(times)){
    ensure()
    if(!sample)throw Error('선택 구간에 영상 프레임이 없어요. 시작 지점을 조정해 주세요.')
    paint(ctx,sample.canvas,edit,times[i])
    const frame=edit.start+i,pct=Math.floor(100*frame/total)
    if(i%10===0)job('매드무비 제작 중 · '+pct+'%',pct)
    await vs.add(frame/fps,1/fps,{keyFrame:i===0})
    i++
   }
   if(i!==edit.frames)throw Error('일부 프레임을 읽지 못해 제작을 중단했어요.')
   if(sound)await sound.add(pcm)
  }
  const still=await createImageBitmap(c)
  try{
   for(let i=0;i<tail;i++){
    ensure()
    const t=i/(tail-1),k=1+.075*(1-(1-t)**3),a=smooth(t*4)
    ctx.drawImage(still,width*(1-k)/2,height*(1-k)/2,width*k,height*k)
    ctx.fillStyle='rgba(2,6,15,'+a*.7+')';ctx.fillRect(0,0,width,height)
    ctx.fillStyle='#020409';ctx.fillRect(0,0,width,height*.105*a);ctx.fillRect(0,height*(1-.105*a),width,height*.105*a)
    ctx.save();ctx.globalAlpha=a;ctx.textAlign='center'
    ctx.translate(width/2,height*(.53+.06*(1-a)))
    ctx.font='italic 900 '+height*.109+'px Arial, "Malgun Gothic", sans-serif';ctx.fillStyle='white'
    const full=ctx.measureText(ending).width
    if(full>width*.85)ctx.font='italic 900 '+Math.max(height*.047,height*.109*width*.85/full)+'px Arial, "Malgun Gothic", sans-serif'
    ctx.fillText(ending,0,0,width*.85)
    ctx.fillStyle='#c8ff68';ctx.fillRect(-width*.17*a,height*.04,width*.34*a,height*.005)
    ctx.font='bold '+height*.036+'px Arial'
    ctx.fillText($('#nick').value.trim()||champ||title,0,height*.13,width*.74)
    ctx.restore()
    ctx.fillStyle='rgba(0,0,0,'+smooth((t-.75)*4)+')';ctx.fillRect(0,0,width,height)
    await vs.add((last+i)/fps,1/fps)
   }
  }finally{still.close()}
  if(sound)await sound.add(await Timeline.mix({start:last,frames:tail,ending:true},null,music,0,musicVol,ensure))
  ensure();vs.close();sound?.close();await out.finalize();finished=true;ensure()
  const blob=new Blob([out.target.buffer],{type:'video/'+ext})
  if(blob.size<300)throw Error('영상 출력에 실패했어요. 해상도를 낮춰 주세요.')
  rendered={blob,jpg,style:'CLUTCH',title,champ,skin,seconds,ext,owner}
  return rendered
 }finally{
  if(out&&!finished)await out.cancel().catch(()=>{})
  input?.dispose()
  idle()
 }
}

