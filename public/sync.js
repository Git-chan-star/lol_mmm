const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s)),main=$('main')
const btn=op=>'<button data-op="'+op+'"></button>',esc=s=>s||'',icon=()=>'',outLink=icon,outEntry=icon,clock=String,presets=[['IMPACT'],['FLOW']],art=icon
let user=null,cloud=null,objectURL='',file=null,rendered=null,selected=0,busy=false
function log(s){const p=document.createElement('p');p.textContent=s;$('#results').append(p)}
const toast=log
async function fixture(M,count){
 const mp4=count>2&&await M.canEncodeVideo('avc',{width:640,height:360,bitrate:500000})&&
  await M.canEncodeAudio('aac',{sampleRate:48000,numberOfChannels:2,bitrate:128000})
 const out=new M.Output({format:mp4?new M.Mp4OutputFormat():new M.WebMOutputFormat(),target:new M.BufferTarget()})
 const c=canvas(640,360),g=c.getContext('2d')
 const video=new M.CanvasSource(c,{codec:mp4?'avc':'vp9',bitrate:500000,keyFrameInterval:2})
 const audio=new M.AudioBufferSource({codec:mp4?'aac':'opus',bitrate:128000})
 out.addVideoTrack(video);out.addAudioTrack(audio)
 await out.start()
 for(let j=0;j<count*2;j++){
  const pcm=new AudioBuffer({length:48000,sampleRate:48000,numberOfChannels:mp4?2:1})
  if(j%2){
   const tone=pcm.getChannelData(0)
   for(let i=0;i<4800;i++)tone[i]=.6*Math.sin(i*Math.PI/30)
   if(mp4)pcm.copyToChannel(tone,1)
  }
  for(let i=0;i<30;i++){
   g.fillStyle=j%2&&i<3?'white':'black';g.fillRect(0,0,640,360)
   await video.add(j+i/30,1/30)
  }
  await audio.add(pcm)
 }
 video.close();audio.close();await out.finalize()
 const ext=mp4?'mp4':'webm'
 return new File([out.target.buffer],'갱플랭크.'+ext,{type:'video/'+ext})
}
async function run(count){
 const demo=await fixture(MovieCodecs,count)
 log('원본 · '+demo.type+' · '+count+'개 구간')
 maker();await openMedia(demo)
 log('일러스트 · '+$('#artStatus').textContent+' '+(posterArt?'JPG '+(await jpeg()).size+' B':''))
 cuts=Array.from({length:count},(_,i)=>[i*2+(i%2?.1:.2),i*2+(i%2?1.8:1.6)])
 for(const [i,c] of cuts.entries())c.scene={hits:[i*2+1]}
 $('#quality').value='720'
 for(selected of [0,1]){
  await renderMovie()
  const M=MovieCodecs
  const input=new M.Input({formats:M.ALL_FORMATS,source:new M.BlobSource(rendered.blob)})
  const v=await input.getPrimaryVideoTrack(),a=await input.getPrimaryAudioTrack()
  let ons=[],sounds=[],last=-1
  for await (const {canvas,timestamp} of new M.CanvasSink(v,{width:32,height:18,fit:'fill',poolSize:1}).canvases()){
   if(canvas.getContext('2d').getImageData(10,7,1,1).data[1]>125&&timestamp>last+.5)ons.push(last=timestamp)
  }
  last=-1
  for await(const {buffer,timestamp} of new M.AudioBufferSink(a).buffers()){
   const i=buffer.getChannelData(0).findIndex(x=>Math.abs(x)>.04)
   if(i>=0&&timestamp>last+.5)sounds.push(last=timestamp+i/buffer.sampleRate)
  }
  const complete=ons.length===count&&sounds.length===count
  const delta=complete?ons.map((x,i)=>Math.round(1000*(x-sounds[i]))):[]
  const ok=complete&&delta.every(x=>Math.abs(x)<=34)
  const detail=complete?'컷별 차이 '+delta.join(' / ')+' ms':'감지된 화면 '+ons.length+'회, 신호음 '+sounds.length+'회'
  log(presets[selected][0]+' · '+rendered.blob.type+' · '+(ok?'통과':'확인 필요')+' · '+detail)
  input.dispose()
 }
 log('진단 완료')
}
async function diagnose(count){
 $('#extended').disabled=$('#run').disabled=true;$('#results').replaceChildren();selected=0
 log('테스트 영상을 처리하고 있어요.')
 try{await run(count)}catch(e){log('실패 · '+e.message)}
 finally{$('#extended').disabled=$('#run').disabled=false;resetMedia()}
}
$('#run').onclick=()=>diagnose(2)
$('#extended').onclick=()=>diagnose(8)
