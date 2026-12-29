let duration=0,cuts=[],sourceId='',stopped=false,posterArt=null,coverAt=0,exportUrl='',analysis=[],activeUpload=null
const wait=ms=>new Promise(r=>setTimeout(r,ms))
function maker(){
 main.innerHTML=`<section class="wrap page"><div class="eyebrow"><i></i> STUDIO</div><div class="sectionHead"><h1>매드무비 만들기</h1><button class="subtle" data-op="replace" hidden>다른 영상 선택</button></div>
 <input id="pick" type="file" accept="video/mp4,video/webm,.mp4,.webm" hidden>
 <div class="drop">${icon('CloudUpload',50)}<h2>플레이 영상을 여기에 놓으세요</h2><p>PC에 녹화한 롤 플레이 영상을 선택하세요.</p>${btn('pick','영상 선택하기','Upload','primary')}<div class="note">MP4 · WebM &nbsp; / &nbsp; 최대 8GB</div></div>
 <div class="rec-entry"><span>녹화한 영상이 아직 없나요?</span>${btn('recorder','Windows 녹화 앱 다운로드','Download','text')}</div>
 <div id="job" hidden><div class="sectionHead"><b id="status"></b>${btn('stop','취소','','text')}</div><progress max="100"></progress><p id="detail"></p></div><div id="result" hidden></div>
 <div class="editor" hidden></div>
 <p class="note" id="hint" style="margin-top:24px">${icon('Lock',16)} 보관함에 저장하기 전까지 영상은 브라우저에서만 처리돼요.</p></section>`
 $('#pick').onchange=e=>{if(e.target.files[0])openMedia(e.target.files[0]).catch(err=>toast(err.message));e.target.value=''}
 const drop=$('.drop')
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')};drop.ondragleave=()=>drop.classList.remove('drag')
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');if(e.dataTransfer.files[0])openMedia(e.dataTransfer.files[0]).catch(err=>toast(err.message))}
}
function resetMedia(){
 for(const v of $$('#source,#result video')){v.pause();v.removeAttribute('src');v.load()}
 if(objectURL.startsWith('blob:'))URL.revokeObjectURL(objectURL)
 if(exportUrl)URL.revokeObjectURL(exportUrl)
 objectURL=exportUrl=sourceId='';file=posterArt=rendered=null;cuts=[];analysis=[];coverAt=0
}
function job(s,n=0,d=''){
 busy=true;$('#job').hidden=false;$('#status').textContent=s;$('#detail').textContent=d;$('progress').value=n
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
 if(!posterArt)return
 draw(g,posterArt)
 const grad=g.createLinearGradient(0,100,1250,900);grad.addColorStop(0,'#04060a66');grad.addColorStop(.9,'#05060bd9');grad.addColorStop(1,'#05060b55')
 g.fillStyle=grad;g.fillRect(0,0,1920,1080)
 g.fillStyle='#c0ff39';g.fillRect(96,632,96,12);g.font='italic 900 49px Arial';g.fillText(presets[selected][0]+'  /  MAD MOVIE',96,724)
 g.fillStyle='white';g.font='900 124px "Malgun Gothic", sans-serif';g.fillText($('#headline').value.trim()||'나의 하이라이트',89,890,1710)
 g.font='bold 49px "Malgun Gothic", sans-serif';g.fillStyle='#e7e8ef';g.fillText([$('#champ').value.trim(),$('#nick').value.trim()].filter(Boolean).join('  /  '),96,990,1720)
}
function takeFrame(v){posterArt=canvas(1920,1080);draw(posterArt.getContext('2d'),v);mark()}
function jpeg(){return new Promise(ok=>$('#thumb').toBlob(ok,'image/jpeg',.91))}
function drawCuts(){
 $('#clips').innerHTML=cuts.map(([a,b],i)=>`<div class="cut"><button data-op="jump" data-i="${i}" class="jump">${icon('Play',14)} ${clock(a)}</button><input aria-label="시작 초" type="number" step=".1" min="0" max="${duration}" value="${+a.toFixed(1)}" data-j="0" data-i="${i}"> ~ <input aria-label="종료 초" type="number" step=".1" min="0" max="${duration}" value="${+b.toFixed(1)}" data-j="1" data-i="${i}">${btn('remove','','X','circle','data-i="'+i+'" aria-label="구간 제외"')}</div>`).join('')||'원하는 시점으로 이동해 장면을 추가하세요.'
 $('#total').textContent=cuts.length+'개 구간 · '+clock(cuts.reduce((n,[a,b])=>n+b-a,0))
 $$('#clips input').forEach(input=>input.onchange=()=>{let t=+input.value,c=cuts[+input.dataset.i],j=+input.dataset.j
 if(input.value!==''&&t>=0&&t<=duration+.05&&(j?t>c[0]:t<c[1]))c[j]=Math.min(t,duration)
 else toast('영상 안에서 시작과 종료 시간을 확인해 주세요.')
 drawCuts()})
}
function recommend(){
 let length=Number($('#length').value)
 if(duration<=length)cuts=[[0,duration]]
 else{
  const count=Math.ceil(length/12),span=length/count
  cuts=[]
  for(const [t] of analysis){
   const a=Math.max(0,Math.min(t-span*.58,duration-span))
   if(cuts.every(([x,y])=>x>=a+span||y<=a))cuts.push([a,a+span])
   if(cuts.length===count)break
  }
  if(cuts.length<count){
   // Fill shortfalls from uncovered parts instead of looping the same fight.
   let left=length-cuts.length*span
   const sorted=cuts.slice().sort((a,b)=>a[0]-b[0])
   let end=0
   for(const [a,b] of [...sorted,[duration,duration]]){
    const part=Math.min(left,a-end)
    if(part>=2){cuts.push([end,end+part]);left-=part}
    if(left<2)break
    end=b
   }
  }
  if(!cuts.length)cuts=[[0,length]]
  cuts.sort((a,b)=>a[0]-b[0])
 }
 drawCuts()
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
 <div class="sectionHead"><b id="total"></b>${btn('add','현재 장면 추가','Plus','outline')}</div><div id="clips"></div>
 <p>시작과 종료 시각은 초 단위로 수정할 수 있어요. 화면 변화가 큰 구간을 우선 추천합니다.</p>
 <hr><h2>썸네일</h2><canvas id="thumb" width="1920" height="1080"></canvas>
 <div class="row">${btn('frame','현재 화면 사용','Camera')}${btn('poster','JPG 다운로드','Download')}</div>
 <label class="option">스킨 이미지 변경<input id="coverPick" type="file" accept="image/png,image/jpeg,image/webp"></label></div>
 <div class="panel"><h2>편집 설정</h2><label>영상 제목<input id="title" maxlength="80" value="${esc((record?.title||blob?.name.replace(/\.[^.]+$/,'')||'매드무비').slice(0,80))}"></label>
 <div class="pair"><label>닉네임<input id="nick" maxlength="24" value="${esc(user?.name)}" placeholder="Riot ID"></label><label>챔피언<input id="champ" maxlength="45" value="${esc(record?.champ)}" placeholder="아칼리, 야스오"></label></div>
 <label>썸네일 문구<input id="headline" maxlength="40" placeholder="나의 하이라이트"></label>
 <div class="option"><div class="label">편집 스타일</div><div class="choices">${presets.map((p,i)=>`<button data-op="preset" data-i="${i}" class="mini ${i===selected?'active':''}" style="${art(i)}"><span class="art"></span><span class="shade"></span>${p[0]}</button>`).join('')}</div></div>
 ${cloud?'<label class="option">내보내기 설정<select id="bitrate"><option value="cloud">보관함용 · 50MB 이내 목표</option><option value="local">고화질 · PC 다운로드용</option></select></label>':''}
 <div class="pair"><label>목표 길이<select id="length"><option value="60">1분</option><option value="90" selected>1분 30초</option><option value="120">2분</option><option value="180">3분</option></select></label>
 <label>출력 해상도<select id="quality"><option value="1080">1080p</option><option value="720">720p</option></select></label></div>
 <label>배경음악 추가 (선택)<input type="file" accept="audio/*" id="music" class="bgm"></label>
 <div class="pair"><label>게임 소리<input type="range" id="volume" value="75" aria-label="게임 소리"></label><label>음악 볼륨<input type="range" id="musicVol" value="40" aria-label="음악 볼륨"></label></div>
 ${btn('export','매드무비 제작','WandSparkles','primary wide')}
 ${cloud?'<p class="option">보관함은 파일당 50MB까지 저장돼요. 더 큰 영상도 PC에서 편집하고 내려받을 수 있어요.</p>':''}
 ${blob&&(!cloud||blob.size<=cloud.limit)?btn('saveOriginal','원본만 보관함에 저장','Save','outline wide option'):''}
 <p>현재 탭에서 편집해요. 녹화본이 목표보다 짧으면 원본 길이만큼 사용해요.</p></div>`
 job('영상 확인 중')
 try{
  const v=$('#source'),ready=once(v,'loadeddata');if(cloud&&sourceId)v.crossOrigin='anonymous';v.src=objectURL;await ready
  if(!Number.isFinite(v.duration)){v.currentTime=1e10;await once(v,'seeked')}
  duration=v.duration
  if(!Number.isFinite(duration)||duration<.5||!v.videoWidth)throw Error('재생 가능한 영상 파일을 선택해 주세요.')
  const count=duration<=10?1:Math.min(160,Math.ceil(duration/4)),g=canvas(72,40).getContext('2d',{willReadFrequently:true})
  for(let i=0;i<count;i++){
   const t=duration*(i+.5)/count
   job('장면 분석 중 · '+Math.floor(i/count*100)+'%',i/count*100,'구간별 움직임과 색상 변화를 비교하고 있어요.')
   await seek(v,t);g.drawImage(v,0,0,72,40);let last=g.getImageData(0,0,72,40).data
   await seek(v,t+.38);g.drawImage(v,0,0,72,40);let now=g.getImageData(0,0,72,40).data
   let score=0
   for(let j=0;j<now.length;j+=4)score+=Math.abs(last[j]-now[j])+Math.abs(last[j+1]-now[j+1])+Math.abs(last[j+2]-now[j+2])
   analysis.push([t,score])
  }
  analysis.sort((a,b)=>b[1]-a[1]);recommend()
  coverAt=analysis[0][0];await seek(v,coverAt);takeFrame(v);editor.hidden=false
  $('#length').onchange=recommend
  for(const el of $$('#nick,#champ,#headline'))el.oninput=mark
  $('#coverPick').onchange=async e=>{if(e.target.files[0])try{posterArt=await createImageBitmap(e.target.files[0]);mark()}catch{toast('이미지 파일을 확인해 주세요.')}}
 }catch(e){resetMedia();maker();throw e}finally{idle()}
}
async function saveVideo(kind,el){
 if(!user){pending=()=>saveVideo(kind,el);return auth(true)}
 const orig=kind==='original',obj=orig?file:rendered.blob
 const title=$('#title').value.trim()
 if(!title)throw Error('영상 제목을 입력해 주세요.')
 const query=new URLSearchParams({kind,seconds:orig?duration:rendered.seconds,title,champ:$('#champ').value.trim(),style:orig?'':rendered.style})
 const jpg=await jpeg()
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
 case 'preset':$('.mini.active').classList.remove('active');b.classList.add('active');selected=i;mark();break
 case 'frame':takeFrame(v);break
 case 'poster':{let link=document.createElement('a');link.href=URL.createObjectURL(await jpeg());link.download='cover.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);break}
 case 'jump':v.currentTime=cuts[i][0];v.play();break
 case 'add':cuts.push([Math.max(0,v.currentTime-6),Math.min(duration,v.currentTime+5)]);cuts.sort((a,b)=>a[0]-b[0]);drawCuts();break
 case 'remove':cuts.splice(i,1);drawCuts();break
 case 'saveOriginal':await saveVideo('original',b);break
 case 'saveResult':await saveVideo('edit',b);break
 case 'stop':stopped=true;activeUpload?.abort();break
 case 'export':await renderMovie();break
 }
}
