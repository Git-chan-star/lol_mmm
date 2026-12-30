const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s)),main=$('main')
const btn=op=>'<button data-op="'+op+'"></button>',esc=s=>s||'',icon=()=>'',outLink=icon,outEntry=icon,clock=String,presets=[['IMPACT'],['FLOW']],art=icon
let user=null,cloud=null,objectURL='',file=null,rendered=null,selected=0,busy=false
function log(s){const p=document.createElement('p');p.textContent=s;$('#results').append(p)}
const toast=log
async function fixture(M){
 const out=new M.Output({format:new M.WebMOutputFormat(),target:new M.BufferTarget()})
 const c=canvas(640,360),g=c.getContext('2d')
 const video=new M.CanvasSource(c,{codec:'vp9',bitrate:500000})
 const audio=new M.AudioBufferSource({codec:'opus',bitrate:128000})
 out.addVideoTrack(video);out.addAudioTrack(audio)
 await out.start()
 for(let j=0;j<4;j++){
  const pcm=new AudioBuffer({length:48000,sampleRate:48000,numberOfChannels:1})
  if(j%2)for(let i=0;i<4800;i++)pcm.getChannelData(0)[i]=.6*Math.sin(i*Math.PI/30)
  for(let i=0;i<30;i++){
   g.fillStyle=j%2&&i<3?'white':'black';g.fillRect(0,0,640,360)
   await video.add(j+i/30,1/30)
  }
  await audio.add(pcm)
 }
 video.close();audio.close();await out.finalize()
 return new File([out.target.buffer],'갱플랭크.webm',{type:'video/webm'})
}
async function run(){
 const demo=await fixture(MovieCodecs)
 maker();await openMedia(demo)
 log('일러스트 · '+$('#artStatus').textContent+' '+(posterArt?'JPG '+(await jpeg()).size+' B':''))
 cuts=[[.2,1.6],[2.1,3.8]]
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
  const delta=ons.map((x,i)=>Math.round(1000*(x-sounds[i])))
  const ok=delta.length===2&&sounds.length===2&&delta.every(x=>Math.abs(x)<=34)
  log(presets[selected][0]+' · '+rendered.blob.type+' · '+(ok?'통과':'확인 필요')+' · 컷별 차이 '+delta.join(' / ')+' ms')
  input.dispose()
 }
 log('진단 완료')
}
$('#run').onclick=async()=>{
 $('#run').disabled=true;$('#results').replaceChildren();selected=0
 log('테스트 영상을 처리하고 있어요.')
 try{await run()}catch(e){log('실패 · '+e.message)}
 finally{$('#run').disabled=false;resetMedia()}
}
