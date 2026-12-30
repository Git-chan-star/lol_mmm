function paint(ctx,player,ratio,left,right,hit){
 const {width:w,height:h}=ctx.canvas
 const impact=Math.max(0,1-hit/.48)
 ctx.imageSmoothingQuality='high'
 draw(ctx,player,1+(selected===0?impact*.08:selected===1?.04*Math.sin(Math.PI*ratio):0))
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
 const fade=Math.max(0,1-Math.min(left,right)/(selected===3?.48:.15))
 if(fade){ctx.fillStyle='rgba(0,0,0,'+fade+')';ctx.fillRect(0,0,w,h)}
}
async function renderMovie(preparedAudio=null){
 if(!cuts.length)throw Error('장면을 한 개 이상 선택해 주세요.')
 const total=cuts.reduce((n,[a,b])=>n+b-a,0)
 if(total<.5)throw Error('최소 0.5초 이상 선택해 주세요.');if(total>180.1)throw Error('합계가 3분 이내가 되도록 구간을 줄여 주세요.')
 const type=['video/mp4;codecs=avc1.420028,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t))
 if(!type)throw Error('이 브라우저는 영상 출력을 지원하지 않아요. PC용 Chrome 또는 Edge를 사용해 주세요.')
 const h=+$('#quality').value,c=canvas(h/9*16,h),ctx=c.getContext('2d'),player=document.createElement('video')
 const ac=preparedAudio||new AudioContext(),out=ac.createMediaStreamDestination()
 if(cloud&&sourceId)player.crossOrigin='anonymous'
 player.playsInline=true;player.preload='auto'
 const track=ac.createMediaElementSource(player),gain=ac.createGain()
 track.connect(gain).connect(out);gain.gain.value=$('#volume').value/100
 let bgm,rec,stream,recordError,elapsed=0
 $('#source').pause();$('#result video')?.pause();$('#result').hidden=true
 job('편집 준비 중');$('#job').scrollIntoView({block:'center'})
 try{
  await ac.resume()
  const music=$('#music').files[0]
  if(music){
   const buffer=await ac.decodeAudioData(await music.arrayBuffer())
   bgm=ac.createBufferSource();bgm.buffer=buffer;bgm.loop=true
   const musicGain=ac.createGain();musicGain.gain.value=$('#musicVol').value/100;bgm.connect(musicGain).connect(out)
  }
  let ready=once(player,'loadeddata');player.src=objectURL;await ready
  stream=c.captureStream(30);stream.addTrack(out.stream.getAudioTracks()[0])
  const chunks=[]
  const maxRate=h===1080?10000000:6000000
  const seconds=total*(selected===1?1.09:1)+cuts.length*.15
  const rate=cloud&&$('#bitrate').value==='cloud'?Math.min(maxRate,Math.floor(42000000*8/seconds-128000)):maxRate
  rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:rate,audioBitsPerSecond:128000})
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  rec.onerror=e=>{recordError=e.error||Error('영상을 출력할 수 없어요.')}
  const start=performance.now()
  for(const cut of cuts){
   const [a,b]=cut,beats=cut.scene?.hits.filter(t=>t>=a&&t<=b)||[(a+b)/2]
   player.playbackRate=1
   ensure();await seek(player,a)
   paint(ctx,player,0,0,b-a,Infinity)
   if(rec.state==='inactive'){rec.start(1000);bgm?.start()}else{await ac.resume();rec.resume()}
   await player.play();let prev=a,changed=performance.now()
   while(!player.ended&&player.currentTime<b){
    ensure()
    if(recordError)throw recordError
    const t=player.currentTime,r=(t-a)/(b-a)
    if(t!==prev){prev=t;changed=performance.now()}
    if(performance.now()-changed>7000)throw Error('재생이 멈췄어요. 영상 형식을 확인해 주세요.')
    const distance=Math.min(...beats.map(hit=>Math.abs(t-hit)))
    const speed=selected===1&&distance<.95?.72:1
    if(player.playbackRate!==speed)player.playbackRate=speed
    paint(ctx,player,r,t-a,b-t,distance)
    let pct=Math.min(99,Math.floor((elapsed+t-a)/total*100))
    job('매드무비 제작 중 · '+pct+'%',pct,'편집을 마칠 때까지 이 탭을 열어 두세요.')
    await wait(23)
   }
   player.pause();elapsed+=b-a
   if(elapsed<total-.001){rec.pause();await ac.suspend()}
  }
  ensure()
  const done=once(rec,'stop');rec.stop();await done
  if(recordError)throw recordError
  const ext=type.includes('mp4')?'mp4':'webm'
  const blob=new Blob(chunks,{type:'video/'+ext})
  if(blob.size<300)throw Error('영상 출력에 실패했어요. 해상도를 낮춰 주세요.')
  if(exportUrl)URL.revokeObjectURL(exportUrl)
  exportUrl=URL.createObjectURL(blob);rendered={blob,style:presets[selected][0],seconds:(performance.now()-start)/1000}
  const result=$('#result');result.hidden=false;result.className='panel'
  result.innerHTML=`<h2>매드무비가 완성됐어요</h2><video controls playsinline src="${exportUrl}"></video><div class="row"><a class="primary" href="${exportUrl}" download="mad-movie.${ext}">${icon('Download')} ${ext.toUpperCase()} 다운로드</a>${btn('poster','썸네일 저장','Image')}${cloud&&blob.size>cloud.limit?'<p>50MB를 초과했어요. PC에 내려받거나 더 짧게 다시 제작하세요.</p>':btn('saveResult','보관함에 저장','Save')}</div>`
  const video=result.querySelector('video')
  video.onloadedmetadata=()=>{if(Number.isFinite(video.duration))rendered.seconds=video.duration}
  result.scrollIntoView({block:'center'})
 }finally{
  player.pause();player.removeAttribute('src');player.load()
  if(rec&&rec.state!=='inactive')rec.stop()
  stream?.getTracks().forEach(t=>t.stop());ac.close();idle()
 }
}
