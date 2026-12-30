function paint(ctx,frame,c,t){
 const {width:w,height:h}=ctx.canvas
 const hit=Math.min(...c.hits.map(k=>Math.abs(k-t)))
 const impact=Math.max(0,1-hit/.48)
 const focus=c.scene?.centers?.reduce((p,f)=>!p||Math.abs(f.t-t)<Math.abs(p.t-t)?f:p,null)
 const zoom=1+(selected===0?.16:selected===1?.09:0)*impact
 const scale=Math.min(w/frame.width,h/frame.height)*zoom
 const dw=frame.width*scale,dh=frame.height*scale
 const x=(w-dw)*(focus?.x??.5),y=(h-dh)*(focus?.y??.5)
 ctx.fillStyle='black';ctx.fillRect(0,0,w,h);ctx.drawImage(frame,x,y,dw,dh)
 // Keep the health evidence legible in a clutch zoom.
 if(c.scene?.low&&zoom>1.01){
  const a=frame.width,b=frame.height
  ctx.drawImage(frame,a*.337,b*.897,a*.326,b*.103,w*.337,h*.897,w*.326,h*.103)
 }
 const left=t-c.a,right=c.b-t
 if(selected===0&&impact>.3){
  ctx.fillStyle='rgba(255,80,40,'+impact*.18+')';ctx.fillRect(0,0,w,h)
 }else if(selected===2&&(impact>.1||left<.18)){
  for(let i=0;i<6;i++){
   let y=h*(.1+i*.14)
   ctx.drawImage(ctx.canvas,0,y,w,h*.07,(i%2?1:-1)*w*.024,y,w,h*.07)
  }
  ctx.fillStyle='#ad27ff29';ctx.fillRect(0,0,w,h)
 }else if(selected===3){
  ctx.fillStyle='#ffc36314';ctx.fillRect(0,0,w,h)
  ctx.fillStyle='black';ctx.fillRect(0,0,w,h*.076);ctx.fillRect(0,h*.924,w,h*.076)
 }
 if(selected===3){
  ctx.fillStyle='rgba(0,0,0,'+Math.max(0,1-Math.min(left,right)/.24)+')';ctx.fillRect(0,0,w,h)
 }
}
async function renderMovie(){
 if(!cuts.length)throw Error('장면을 한 개 이상 선택해 주세요.')
 if(cuts.reduce((n,[a,b])=>n+b-a,0)>180.1)throw Error('구간의 합계를 3분 이내로 줄여 주세요.')
 if(!window.VideoEncoder||!window.AudioEncoder)throw Error('영상 인코딩을 지원하는 PC용 Chrome 또는 Edge에서 열어 주세요.')
 const M=globalThis.MovieCodecs
 if(!M)throw Error('편집 모듈 로드 실패. 새로고침하거나 로컬 설치 시 npm install 후 다시 실행하세요.')
 const plan=Timeline.plan(cuts,selected===1),fps=Timeline.fps
 const total=plan.at(-1).start+plan.at(-1).frames,seconds=total/fps
 const height=+$('#quality').value,width=height/9*16
 const c=canvas(width,height),ctx=c.getContext('2d')
 const volume=+$('#volume').value/100,musicVol=+$('#musicVol').value/100
 const bgm=$('#music').files[0]
 const max=height===1080?10000000:6000000
 const bitrate=cloud&&$('#bitrate').value==='cloud'?Math.min(max,Math.floor(42000000*8/seconds-128000)):max
 $('#source').pause();$('#result video')?.pause();$('#result').hidden=true
 job('영상과 소리의 시간축을 맞추고 있어요');$('#job').scrollIntoView({block:'center'})
 let input,out,finished=false
 try{
  const source=file instanceof Blob?new M.BlobSource(file):new M.UrlSource(new URL(objectURL,location.href))
  input=new M.Input({formats:M.ALL_FORMATS,source})
  const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
  if(!video||!await video.canDecode())throw Error('영상을 디코딩할 수 없어요. H.264 MP4로 다시 시도해 주세요.')
  if(audio&&volume&&!await audio.canDecode())throw Error('게임 소리 코덱을 지원하지 않아요. AAC 또는 Opus 원본을 사용하세요.')
  const sink=new M.CanvasSink(video,{poolSize:3})
  const audioSink=audio&&volume?new M.AudioBufferSink(audio):null
  const music=bgm?await new OfflineAudioContext(2,1,48000).decodeAudioData(await bgm.arrayBuffer()):null
  const withAudio=!!(audioSink||music)
  const mp4=await M.canEncodeVideo('avc',{width,height,bitrate})&&(!withAudio||await M.canEncodeAudio('aac',{numberOfChannels:2,sampleRate:48000,bitrate:128000}))
  const ext=mp4?'mp4':'webm'
  out=new M.Output({format:mp4?new M.Mp4OutputFormat():new M.WebMOutputFormat(),target:new M.BufferTarget()})
  const vs=new M.CanvasSource(c,{codec:mp4?'avc':'vp9',bitrate,keyFrameInterval:2})
  out.addVideoTrack(vs,{frameRate:fps})
  const sound=withAudio?new M.AudioBufferSource({codec:mp4?'aac':'opus',bitrate:128000}):null
  if(sound)out.addAudioTrack(sound)
  await out.start()
  for(const edit of plan){
   ensure()
   const times=Array.from({length:edit.frames},(_,i)=>edit.source(i/fps))
   const pcm=sound?await Timeline.mix(edit,audioSink,music,volume,musicVol,ensure):null
   let i=0
   for await(const sample of sink.canvasesAtTimestamps(times)){
    ensure()
    if(!sample)throw Error('선택 구간에 영상 프레임이 없어요. 시작 지점을 조정해 주세요.')
    paint(ctx,sample.canvas,edit,times[i])
    const frame=edit.start+i,pct=Math.floor(100*frame/total)
    if(i%10===0)job('매드무비 제작 중 · '+pct+'%',pct,'게임 소리와 영상을 같은 시간에 맞춰 저장하고 있어요.')
    await vs.add(frame/fps,1/fps,{keyFrame:i===0})
    i++
   }
   if(i!==edit.frames)throw Error('일부 프레임을 읽지 못해 제작을 중단했어요.')
   if(sound)await sound.add(pcm)
  }
  ensure();vs.close();sound?.close();await out.finalize();finished=true;ensure()
  const blob=new Blob([out.target.buffer],{type:'video/'+ext})
  if(blob.size<300)throw Error('영상 출력에 실패했어요. 해상도를 낮춰 주세요.')
  if(exportUrl)URL.revokeObjectURL(exportUrl)
  exportUrl=URL.createObjectURL(blob);rendered={blob,style:presets[selected][0],seconds:seconds}
  const result=$('#result');result.hidden=false;result.className='panel'
  result.innerHTML=`<h2>매드무비가 완성됐어요</h2><video controls playsinline src="${exportUrl}"></video><div class="row"><a class="primary" href="${exportUrl}" download="mad-movie.${ext}">${icon('Download')} ${ext.toUpperCase()} 다운로드</a>${btn('poster','썸네일 저장','Image')}${cloud&&blob.size>cloud.limit?'<p>50MB를 초과했어요. PC에 내려받거나 더 짧게 다시 제작하세요.</p>':btn('saveResult','보관함에 저장','Save')}</div>`
  const player=result.querySelector('video')
  player.onloadedmetadata=()=>{if(Number.isFinite(player.duration))rendered.seconds=player.duration}
  result.scrollIntoView({block:'center'})
 }finally{
  if(out&&!finished)await out.cancel().catch(()=>{})
  input?.dispose()
  idle()
 }
}
