let duration=0,cuts=[],sourceId='',stopped=false,posterArt=null,framesRead=[],analysis=[],activeUpload=null,readCount=0,sampleCount=0
const wait=ms=>new Promise(r=>setTimeout(r,ms))
function maker(){
 main.innerHTML=`<section class="wrap page"><div class="eyebrow"><i></i> STUDIO</div><div class="sectionHead"><h1>매드무비 만들기</h1><button class="subtle" data-op="replace" hidden>다른 영상 선택</button></div>
 <input id="pick" type="file" accept="video/mp4,video/webm,.mp4,.webm" hidden>
 <div class="drop">${icon('CloudUpload',50)}<h2>플레이 영상을 여기에 놓으세요</h2><p>PC에 녹화한 롤 플레이 영상을 선택하세요.</p>${btn('pick','영상 선택하기','Upload','primary')}<div class="note">MP4 · WebM &nbsp; / &nbsp; 최대 8GB</div></div>
 <div class="rec-entry">${outEntry()}<span>·</span>${outLink('subtle')}</div>
 <div id="job" hidden><div class="sectionHead"><b id="status"></b>${btn('stop','취소','','text')}</div><progress max="100"></progress><p id="detail"></p></div><div id="result" hidden></div>
 <div class="editor" hidden></div>
 <p class="note" id="hint" style="margin-top:24px">${icon('Lock',16)} 보관함 저장이나 이메일 전송을 선택할 때만 영상을 업로드해요.</p></section>`
 $('#pick').onchange=e=>{if(e.target.files[0])openMedia(e.target.files[0]).catch(err=>toast(err.message));e.target.value=''}
 const drop=$('.drop')
 if(location.search&&new URLSearchParams(location.search).get('sample')==='1'){
  const demo=document.createElement('button')
  demo.className='outline';demo.textContent='Test export · 4 s';drop.append(demo)
  demo.onclick=async()=>{
   demo.disabled=true
   try{
    const sample=await fixture(MovieCodecs,2)
    if(!demo.isConnected||file)return
    await openMedia(sample)
    cuts=[[0,1.8],[2,3.7]];cuts[0].hit=1;cuts[1].hit=3;drawCuts()
   }catch(err){toast(err.message)}finally{demo.disabled=false}
  }
 }
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')};drop.ondragleave=()=>drop.classList.remove('drag')
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');if(e.dataTransfer.files[0])openMedia(e.dataTransfer.files[0]).catch(err=>toast(err.message))}
}
function resetMedia(){
 $('#result')?.release?.()
 if(typeof latestResult!=='undefined'&&latestResult?.state!=='working'){latestResult=null;deliveryWindow=null}
 for(const v of $$('#source,#result video')){v.pause();v.removeAttribute('src');v.load()}
 if(objectURL.startsWith('blob:'))URL.revokeObjectURL(objectURL)
 objectURL=sourceId='';Artwork.reset();file=rendered=null;cuts=[];analysis=[];framesRead=[]
}
function job(s,n=0,d=''){
 globalThis.progressResult?.(s,n);busy=true;$('#job').hidden=false;$('#status').textContent=s;$('#detail').textContent=d;$('progress').value=n
 $('.editor').inert=true;$('#result').inert=true;$('[data-op=replace]').disabled=true
}
function idle(){busy=false;$('#job').hidden=true;$('.editor').inert=false;$('#result').inert=false;$('[data-op=replace]').disabled=false;stopped=false}
function ensure(){if(stopped)throw Error('작업을 취소했어요.')}
function once(el,event,delay=16000){
 return new Promise((ok,no)=>{
  let done=err=>{clearTimeout(timeout);el.removeEventListener(event,yes);el.removeEventListener('error',fail);err?no(Error('파일을 읽을 수 없어요. 코덱이나 영상 길이를 확인해 주세요.')):ok()}
  const yes=()=>done(false),fail=()=>done(true),timeout=setTimeout(fail,delay)
  el.addEventListener(event,yes);el.addEventListener('error',fail)
 })
}
async function seek(v,t){
 ensure()
 t=Math.max(0,Math.min(duration-.04,t))
 if(Math.abs(v.currentTime-t)<.012&&v.readyState>=2&&!v.seeking)return
 let done=once(v,'seeked');v.currentTime=t;await done
}
function canvas(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
function draw(ctx,image,z=1){
 const {width:w,height:h}=ctx.canvas,iw=image.videoWidth||image.width,ih=image.videoHeight||image.height
 const scale=(image.videoWidth?Math.min(w/iw,h/ih):Math.max(w/iw,h/ih))*z
 ctx.fillStyle='#08090a';ctx.fillRect(0,0,w,h);ctx.drawImage(image,(w-iw*scale)/2,(h-ih*scale)/2,iw*scale,ih*scale)
}
function mark(){
 const c=$('#thumb'),g=c.getContext('2d')
 const best=cuts.map(c=>c.scene).filter(Boolean).sort((a,b)=>b.score-a.score)[0]
 g.shadowColor="#040509";g.shadowBlur=0
 if(!posterArt){
  const bg=g.createRadialGradient(1430,240,12,1270,400,1470)
  bg.addColorStop(0,'#99d93b');bg.addColorStop(.24,'#315758');bg.addColorStop(1,'#060812')
  g.fillStyle=bg;g.fillRect(0,0,1920,1080)
  g.save();g.transform(1,0,-.53,1,0,0)
  for(let x=840;x<2500;x+=84){g.fillStyle=x===1596?'#ccff55':'#02081455';g.fillRect(x,0,x===1596?16:62,1080)}
  g.restore()
 }else draw(g,posterArt)
 const grad=g.createLinearGradient(220,1000,960,130);grad.addColorStop(0,'#04060aea');grad.addColorStop(.56,'#05060b66');grad.addColorStop(1,'#05060b08')
 g.fillStyle=grad;g.fillRect(0,0,1920,1080)
 g.shadowBlur=16;g.fillStyle='#c0ff39';g.fillRect(96,478,96,12);g.font='italic 900 49px Arial';g.fillText('CLUTCH'+'  /  MAD MOVIE',96,566)
 g.fillStyle='white';g.font='900 124px "Malgun Gothic", sans-serif';g.fillText($('#headline').value.trim()||(globalThis.studioText||String)(best?.title||'나의 하이라이트'),89,722,1710)
 g.font='bold 49px "Malgun Gothic", sans-serif';g.fillStyle='#e7e8ef';g.fillText([Artwork.caption()||$('#champ').value.trim(),$('#nick').value.trim()].filter(Boolean).join('  /  '),96,818,1720)
}
async function jpeg(){
 await Artwork.ready()
 mark()
 return new Promise((ok,no)=>$('#thumb').toBlob(b=>b?ok(b):no(Error('JPG export failed')),'image/jpeg',.94))
}
function drawCuts(){
 if($('#thumb')?.getContext)mark()
 $('#clips').innerHTML=cuts.map(([a,b],i)=>`<div class="scene"><div class="why"><strong>${esc(cuts[i].scene?(analysis.indexOf(cuts[i].scene)+1)+"위 · "+cuts[i].scene.title:"직접 지정")}</strong> ${cuts[i].scene?clock(cuts[i].scene.peak)+" · "+esc(cuts[i].scene.reason):""}</div><div class="cut"><button data-op="jump" data-i="${i}" class="jump">${icon('Play',14)} ${clock(a)}</button><input aria-label="시작 초" type="number" step=".01" min="0" max="${duration}" value="${+a.toFixed(2)}" data-j="0" data-i="${i}"> ~ <input aria-label="종료 초" type="number" step=".1" min="0" max="${duration}" value="${+b.toFixed(2)}" data-j="1" data-i="${i}">${btn('remove','','X','circle','data-i="'+i+'" aria-label="구간 제외"')}</div></div>`).join('')||'원하는 시점으로 이동해 장면을 추가하세요.'
 $('[data-op=export]').disabled=!cuts.length
 $('#total').textContent=cuts.length+'개 구간 · '+clock(cuts.reduce((n,[a,b])=>n+b-a,0))
 $$('#clips input').forEach(input=>input.onchange=()=>{let t=+input.value,c=cuts[+input.dataset.i],j=+input.dataset.j
 if(input.value!==''&&t>=0&&t<=duration+.05&&(j?t>c[0]:t<c[1])){c.pinned=true;c[j]=Math.min(t,duration);if(c.scene&&(c.scene.peak<c[0]||c.scene.peak>c[1]))delete c.scene}
 else toast('영상 안에서 시작과 종료 시간을 확인해 주세요.')
 drawCuts()})
}
function recommend(){
 cuts=Highlights.choose(analysis,+$('#length').value,duration,cuts.filter(c=>c.pinned))
 const hint=$('#evidence')
 hint.textContent='교전 후보 '+analysis.length+'개 중 '+cuts.length+'개 선택 · 중요도순으로 고르고 시간순으로 재생해요.'
 if(!cuts.length)hint.textContent+=' 직접 장면을 추가하세요.'
 if(readCount<sampleCount*.6)hint.textContent+=' 우측 상단 K/D/A가 가려져 일부 교전을 놓쳤을 수 있어요.'
 drawCuts()
}
function records(){
 const upload=$('#events')
 async function apply(){
  try{
   const json=upload.files[0]
   if(json?.size>32000000)throw Error('32MB 이하의 타임라인을 선택하세요.')
   const ids=$('#players').value.split(',').map(Number)
   const events=json?Highlights.matchEvents(JSON.parse(await json.text()),ids,+$('#offset').value):[]
   if($('#events')!==upload)return
   const usable=events.filter(e=>e.t>=0&&e.t<duration)
   $('#recordsStatus').textContent=json?'영상 범위와 일치한 기록 '+usable.length+'개 · 게임 시계와 영상의 시차를 확인하세요.':'영상 분석만 사용 중'
   analysis=Highlights.detect(framesRead,duration,usable)
   recommend()
  }catch(e){toast(e.message)}
 }
 for(const input of [upload,$('#players'),$('#offset')])input.onchange=apply
}
function frameReader(v){
 const field=canvas(960,540).getContext("2d",{willReadFrequently:true})
 const board=canvas(384,44).getContext('2d',{willReadFrequently:true})
 const life=canvas(640,76).getContext('2d',{willReadFrequently:true})
 const gray=new Uint8Array(384*44)
 const scale=v.videoHeight/1080
 const scales=[...new Set([scale,1,v.videoWidth/1920])].filter(s=>384*s<=v.videoWidth)
 let preferred
 return async t=>{
  await seek(v,t)
  let score
  for(const s of preferred?[preferred]:scales){
   board.drawImage(v,v.videoWidth-384*s,0,384*s,44*s,0,0,384,44)
   const colors=board.getImageData(0,0,384,44).data
   for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=(colors[j]*3+colors[j+1]*6+colors[j+2])/10
   score=Highlights.readScore(gray)
   if(score){preferred=s;break}
  }
  life.drawImage(v,v.videoWidth/2-320*scale,v.videoHeight-76*scale,640*scale,76*scale,0,0,640,76)
  field.drawImage(v,0,0,960,540)
  const hp=life.getImageData(0,0,640,76).data
  return {...score,life:Highlights.readLife(hp),level:Highlights.readLevel(hp),...Highlights.readField(field.getImageData(0,0,960,540).data)}
 }
}
async function openMedia(blob,record=null){
 if(blob&&(!/\.(mp4|webm)$/i.test(blob.name)||!blob.size||blob.size>8*1024**3))throw Error('8GB 이하의 MP4 또는 WebM 녹화 영상을 선택해 주세요.')
 resetMedia();file=blob||record;sourceId=record?.id||''
 objectURL=blob?URL.createObjectURL(blob):cloud?await cloud.url(record):'/api/videos/'+sourceId
 $('.drop').hidden=true;$('#hint').hidden=true;$('#result').hidden=true;$('#result').innerHTML=''
 $('[data-op=replace]').hidden=false
 const editor=$('.editor')
 editor.innerHTML=`<div class="panel">
 <video id="source" controls playsinline preload="auto"></video>
 <div><p id="evidence" role="status"></p></div>
 <div class="sectionHead"><b id="total"></b></div>
 <div class="pair"><label>시작 (초)<input type="number" min="0" step=".01" value="0" id="markIn">${btn('markIn','현재 위치로 시작')}</label>
 <label>종료 (초)<input type="number" min="0" step=".01" id="markOut">${btn('markOut','현재 위치로 종료')}</label></div>
 <div>${btn('add','지정 구간 추가','Plus','outline wide')}</div><div id="clips"></div>
 <p>자동으로 최대 10개를 고르고 짧은 영상은 최대 5개를 골라요. 직접 지정한 구간은 우선 포함해요.</p>
 <details class="method"><summary>분석 기준과 경기 기록 추가</summary>
 <p>연속 처치, 레벨과 주변 적 체력 변화, 저체력 생존, 수적 열세 승리, 백도어 후보를 평가해요. 아군 3명 이하가 적 4명 이상을 상대한 교전을 우선하고 1대2·1대3 승리도 찾아요. 저체력에서 추격이 보이면 이탈 후 8초간 생존을 확인하되 대기 시간은 잘라내요.</p>
 <p>표준 16:9 화면 기준으로 가려진 체력바, 화면 밖 인원, 색약 모드나 배율에 따라 오차가 있어요. 영상만으로는 개인 피해량이나 승리 원인을 확정할 수 없어요.</p>
 <label>Riot Match-V5 타임라인 JSON (선택)<input id="events" type="file" accept=".json,application/json"></label>
 <div class="pair"><label>본인 번호 · 최대 2인<input id="players" value="1" placeholder="예) 3,7"></label>
 <label>영상 시작 시 게임 시각(초)<input type="number" id="offset" value="0" step="0.1"></label></div>
 <p>참가자 번호(1~10)와 게임 시각을 입력하세요. 게임 시작 30초 전부터 녹화했다면 -30이에요. 중간이 잘린 영상은 시간이 맞지 않을 수 있어요. 기록을 바꾸면 추천을 다시 계산해요.</p><p id="recordsStatus"></p></details>
 <hr><h2>썸네일 및 1초 인트로</h2>
 <p>게임에서 사용한 스킨을 직접 선택하세요. 미리보기와 같은 이미지가 JPG와 영상에 들어가요.</p><div class="pair"><label>챔피언<input id="champ" list="champions" maxlength="45" value="${esc(record?.champ)}" placeholder="예) 갱플랭크"></label><datalist id="champions"></datalist><label>스킨<select id="skin"></select></label></div>
 <p id="artStatus" role="status">챔피언 목록을 불러오고 있어요.</p>
 <canvas id="thumb" width="1920" height="1080"></canvas>
 <div class="row">${btn('poster','JPG 다운로드','Download')}</div>
 <label class="option">직접 일러스트 올리기<input id="coverPick" type="file" accept="image/png,image/jpeg,image/webp"></label></div>
 <div class="panel"><h2>편집 설정</h2><label>영상 제목<input id="title" maxlength="80" value="${esc((record?.title||blob?.name.replace(/\.[^.]+$/,'')||'매드무비').slice(0,80))}"></label>
 <div class="pair"><label>닉네임<input id="nick" maxlength="24" value="${esc(user?.name)}" placeholder="Riot ID"></label></div>
 <label>썸네일 문구<input id="headline" maxlength="40" placeholder="나의 하이라이트"></label>
 <p class="signature">CLUTCH · 1s intro / Dynamic focus / Slow motion</p>
 ${cloud?'<label class="option">내보내기 설정<select id="bitrate"><option value="cloud">보관함용 · 50MB 이내 목표</option><option value="local">고화질 · PC 다운로드용</option></select></label>':''}
 <div class="pair"><label>최대 길이<select id="length"><option value="60">1분</option><option value="90" selected>1분 30초</option><option value="120">2분</option><option value="180">3분</option></select></label>
 <label>출력 해상도<select id="quality"><option value="1080">1080p</option><option value="720">720p</option></select></label></div>
 <label>배경음악<select id="track"><option value="auto">자동 선택</option><option value="pulse">Pulse · 144 BPM</option><option value="drift">Drift · 112 BPM</option><option value="file">내 음악</option><option value="off">음악 끄기</option></select></label>
 <label>배경음악 추가 (선택)<input type="file" accept="audio/*" id="music" class="bgm"></label>
 <div class="pair"><label>게임 소리<input type="range" id="volume" value="75" aria-label="게임 소리"></label><label>음악 볼륨<input type="range" id="musicVol" value="40" aria-label="음악 볼륨"></label></div>
 ${btn('export','매드무비 제작','WandSparkles','primary wide')}
 ${cloud?'<p class="option">보관함은 파일당 50MB까지 저장돼요. 더 큰 영상도 PC에서 편집하고 내려받을 수 있어요.</p>':''}
 ${blob&&(!cloud||blob.size<=cloud.limit)?btn('saveOriginal','원본만 보관함에 저장','Save','outline wide option'):''}
 <p>결과 창이 열리면 제작이 끝날 때까지 두 탭을 열어 두세요. <a href="./sync.html" target="_blank" rel="noopener">영상과 소리 싱크 진단</a> · 추천 구간의 길이 합계를 기준으로 하며 슬로모션 적용 시 길어질 수 있어요.</p></div>`
 job('영상 확인 중')
 try{
  const v=$('#source'),ready=once(v,'loadeddata');if(cloud&&sourceId)v.crossOrigin='anonymous';v.src=objectURL;await ready
  if(!Number.isFinite(v.duration)){v.currentTime=1e10;await once(v,'seeked')}
  duration=v.duration
  if(!Number.isFinite(duration)||duration<.5||!v.videoWidth)throw Error('재생 가능한 영상 파일을 선택해 주세요.')
  const result=await Highlights.scan(duration,frameReader(v),(n,msg)=>{
   ensure()
   job('교전 분석 중 · '+Math.floor(n*100)+'%',n*100,msg)
  })
  $('#markOut').value=Math.min(10,duration)
  $('#music').onchange=()=>{$('#track').value=$('#music').files.length?'file':'auto'}
  framesRead=result.frames;analysis=result.scenes;readCount=result.readings;sampleCount=result.samples
  recommend()
  editor.hidden=false
  if(cuts.length)await seek(v,cuts[0][0])
  for(const input of $$('#length'))input.onchange=()=>{if(!busy){v.pause();recommend()}}
  for(const el of $$('#nick,#headline'))el.oninput=mark
  records();await Artwork.init()
 }catch(e){resetMedia();maker();throw e}finally{idle()}
}
async function saveVideo(kind,el){
 if(!user){pending=()=>saveVideo(kind,el);return auth(true)}
 const orig=kind==='original',obj=orig?file:rendered.blob
 const title=$('#title').value.trim()
 if(!title)throw Error('영상 제목을 입력해 주세요.')
 const query=new URLSearchParams({kind,seconds:orig?duration:rendered.seconds,title,champ:$('#champ').value.trim(),style:orig?'':rendered.style})
 const jpg=orig?await jpeg():rendered.jpg
 job('보관함에 저장 중');$('#job').scrollIntoView({block:'center'})
 try{
  if(cloud){
   const controller=activeUpload=new AbortController()
   await cloud.save(user.id,query,obj,jpg,n=>job('클라우드에 저장 중',n),controller.signal)
   el.disabled=true;el.textContent='보관함에 저장됨';toast('내 보관함에 저장했어요.');return
  }
  const id=await new Promise((resolve,reject)=>{
   let x=activeUpload=new XMLHttpRequest()
   x.open('POST','/api/videos?'+query);x.setRequestHeader('X-Studio','1');x.responseType='json'
   x.upload.onprogress=e=>job('보관함에 저장 중',100*e.loaded/obj.size)
   x.onload=()=>x.status===201?resolve(x.response.id):reject(Error(x.response?.error||'저장하지 못했어요.'))
   x.onabort=x.onerror=()=>reject(Error('영상 저장이 중단됐어요.'));x.send(obj)
  })
  el.disabled=true;el.textContent='보관함에 저장됨'
  await api('videos/'+id+'/poster','PUT',jpg)
  toast('내 보관함에 저장했어요.')
 }finally{activeUpload=null;idle()}
}
async function editOp(a,b){
 const v=$('#source'),i=Number(b.dataset.i)
 switch(a){
 case 'pick':case 'replace':$('#pick').click();break

 case 'poster':{let link=document.createElement('a');link.href=URL.createObjectURL(await jpeg());link.download='cover.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);break}
 case 'jump':{
  const [a,b]=cuts[i]
  v.ontimeupdate=()=>{if(v.currentTime>=b||v.currentTime<a-.2){v.ontimeupdate=null;v.pause()}}
  v.onpause=()=>{v.ontimeupdate=null}
  v.currentTime=a;await v.play();break
 }
 case 'markIn':case 'markOut':$('#'+a).value=+v.currentTime.toFixed(2);break
 case 'add':{
  const start=$('#markIn').valueAsNumber,end=$('#markOut').valueAsNumber
  if(!(start>=0&&end>start&&end<=duration+.005))throw Error('영상 안에서 시작과 종료 시간을 확인해 주세요.')
  const pins=cuts.filter(c=>c.pinned)
  if(pins.reduce((n,[a,b])=>n+b-a,end-start)>180.01)throw Error('구간의 합계를 3분 이내로 줄여 주세요.')
  // Preserve exclusions and merge overlapping manual ranges.
  const overlapping=pins.filter(([a,b])=>a<end&&b>start)
  const pin=Object.assign([Math.min(start,...overlapping.map(c=>c[0])),Math.min(duration,Math.max(end,...overlapping.map(c=>c[1])))],{pinned:true})
  const scenes=cuts.filter(c=>!c.pinned&&c.scene).map(c=>c.scene)
  cuts=[...pins.filter(c=>!overlapping.includes(c)),pin]
  if(scenes.length)cuts=Highlights.choose(scenes,+$('#length').value,duration,cuts)
  drawCuts();break
 }
 case 'remove':cuts.splice(i,1);drawCuts();break
 case 'saveOriginal':await saveVideo('original',b);break
 case 'stop':stopped=true;activeUpload?.abort();break
 case 'export':await exportMovie();break
 }
}
