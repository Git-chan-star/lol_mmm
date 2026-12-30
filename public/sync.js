const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s)),main=$('main')
const btn=op=>'<button data-op="'+op+'"></button>',esc=s=>s||'',icon=()=>'',outLink=icon,outEntry=icon,clock=String
let user=null,cloud=null,objectURL='',file=null,rendered=null,busy=false
function log(s){const p=document.createElement('p');p.textContent=s;$('#results').append(p)}
const toast=log
async function run(count){
 const demo=await fixture(MovieCodecs,count)
 log('원본 · '+demo.type+' · '+count+'개 구간')
 maker();await openMedia(demo)
 if($('#skin').options.length>1){
  const basic=await jpeg()
  $('#skin').selectedIndex=1;await $('#skin').onchange()
  const other=await jpeg()
  if(basic.size===other.size)throw Error('Skin JPG did not change')
 }else if(!posterArt){$('#champ').value='';await $('#champ').oninput()}
 log('일러스트 · '+$('#artStatus').textContent+' '+(posterArt?'JPG '+(await jpeg()).size+' B':''))
 cuts=Array.from({length:count},(_,i)=>[i*2+(i%2?.1:.2),i*2+(i%2?1.8:1.6)])
 for(const [i,c] of cuts.entries())c.scene={hits:[i*2+1]}
 $('#track').value='off'
 $('#quality').value='720'
 {
  await renderMovie({forceWebM:count===2})
  const M=MovieCodecs
  const input=new M.Input({formats:M.ALL_FORMATS,source:new M.BlobSource(rendered.blob)})
  const v=await input.getPrimaryVideoTrack(),a=await input.getPrimaryAudioTrack()
  let introFrames=0,first,changed=0
  let ons=[],sounds=[],last=-1
  for await (const {canvas,timestamp} of new M.CanvasSink(v,{width:32,height:18,fit:'fill',poolSize:1}).canvases()){
   if(timestamp<.999){
    introFrames++
    const pixels=canvas.getContext('2d').getImageData(0,0,32,18).data
    if(!first)first=pixels
    else if(pixels.some((v,i)=>Math.abs(first[i]-v)>18))changed++
   }
   if(timestamp>=.999&&timestamp<rendered.seconds-1.501&&canvas.getContext('2d').getImageData(10,7,1,1).data[1]>125&&timestamp>last+.5)ons.push(last=timestamp)
  }
  last=-1
  for await(const {buffer,timestamp} of new M.AudioBufferSink(a).buffers()){
   const i=buffer.getChannelData(0).findIndex(x=>Math.abs(x)>.04)
   if(i>=0&&timestamp>last+.5)sounds.push(last=timestamp+i/buffer.sampleRate)
  }
  if(introFrames!==30||changed<15)throw Error('Intro frames: '+introFrames+' / motion: '+changed)
  const complete=ons.length===count&&sounds.length===count
  const delta=complete?ons.map((x,i)=>Math.round(1000*(x-sounds[i]))):[]
  const ok=complete&&delta.every(x=>Math.abs(x)<=34)
  const detail=complete?'컷별 차이 '+delta.join(' / ')+' ms':'감지된 화면 '+ons.length+'회, 신호음 '+sounds.length+'회'
  const tags=await input.getMetadataTags()
  const cover=tags.images?.[0]?.data,expected=new Uint8Array(await rendered.jpg.arrayBuffer())
  if(!cover||cover.length!==expected.length||!cover.every((x,i)=>x===expected[i]))throw Error('Cover mismatch')
  log('CLUTCH · '+introFrames+' frames + JPG'+' · '+rendered.blob.type+' · '+(ok?'통과':'확인 필요')+' · '+detail)
  input.dispose()
 }
 log('진단 완료')
}
async function diagnose(count){
 $('#extended').disabled=$('#run').disabled=true;$('#results').replaceChildren()
 log('테스트 영상을 처리하고 있어요.')
 try{await run(count)}catch(e){log('실패 · '+e.message)}
 finally{$('#extended').disabled=$('#run').disabled=false;resetMedia()}
}
$('#run').onclick=()=>diagnose(2)
$('#extended').onclick=()=>diagnose(8)
