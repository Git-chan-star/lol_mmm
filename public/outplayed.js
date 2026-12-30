// Outplayed owns capture. We only read a folder chosen by the user.
const outplayedInstaller='https://download.overwolf.com/install/Download?Channel=website&ExtensionId=cghphpbjeabdkomiphingnegihoigeggcfphdofo&PartnerId=4368'
const outplayedSite='https://outplayed.tv/download'
// The self-test uses only the origin's sandbox, never a user's folder.
const watchTest=typeof location!=='undefined'&&location.search==='?watchTest=1'
const quietTime=20000, maxMovieBytes=8*1024**3
const lolName=/league[ _-]*of[ _-]*legends|리그[ _-]*오브[ _-]*레전드|(?:^|[^a-z])lol(?:$|[^a-z])/i

function outLink(cls='glass'){
 return `<a class="${cls} out-download" href="${esc(outplayedInstaller)}" target="_blank" rel="noopener noreferrer" data-op="out-download">${icon('Download')}Outplayed 다운로드</a>`
}
function outEntry(){
 return `<button class="out-entry" data-op="out-settings">${icon('FolderOpen',18)}<span data-out-status>Outplayed 녹화 폴더 연결</span>${icon('ChevronRight',16)}</button>`
}

async function outFiles(root){
 const items=[]
 // A selected LoL directory may contain arbitrary clip names. In a shared
 // Outplayed library, require a LoL marker in a parent or the filename.
 async function walk(dir,prefix,depth,game,shared){
  for await(const [name,entry] of dir.entries()){
   if(name.startsWith('.')||/^(?:temp|tmp|cache|thumbnails?|recently deleted|trash|exports?)$/i.test(name))continue
   const isGame=game||lolName.test(name)
   try{
    if(entry.kind==='directory'){
     if(depth<8)await walk(entry,prefix+name+'/',depth+1,isGame,shared||/^outplayed$/i.test(name))
     continue
    }
    if(shared&&!isGame)continue
    if(!/\.(mp4|webm)$/i.test(name)||/\.(?:part|tmp|temp)\./i.test(name))continue
    const f=await entry.getFile()
    items.push({dir,entry,path:prefix+name,name,size:f.size,mtime:f.lastModified})
   }catch(err){
    // Outplayed can rename a temporary folder or lock one recording mid-scan.
    if(err.name!=='NotFoundError')items.incomplete=true
   }
  }
 }
 await walk(root,'',0,lolName.test(root.name),/^(?:outplayed|videos|동영상)$/i.test(root.name))
 return items.sort((a,b)=>b.mtime-a.mtime)
}
const stamp=item=>item.size+'-'+item.mtime
function handled(item,link){
 return link.seen.includes(item.path)&&(!link.versions?.[item.path]||link.versions[item.path]===stamp(item))
}
function baseline(root,items,now){
 // Offer the latest recent recording once when a game finished before linking.
 // Never offer deletion for a file that existed at connection time.
 const recent=items.find(f=>f.size&&now-f.mtime<=12*3600000)
 const initial=items.filter(f=>f!==recent&&f.size)
 return {root,id:crypto.randomUUID(),since:now,seen:initial.map(f=>f.path),
  versions:Object.fromEntries(initial.map(f=>[f.path,stamp(f)])),recovered:recent?.path}
}
function observeMovies(items,link,pending,now){
 const current=new Set(items.map(i=>i.path))
 for(const path of pending.keys())if(!current.has(path))pending.delete(path)
 for(const item of items){
  item.stable=false
  if(handled(item,link)||!item.size){pending.delete(item.path);continue}
  const prev=pending.get(item.path)
  if(!prev||prev.key!==stamp(item)){
   pending.set(item.path,{key:stamp(item),since:now})
   continue
  }
  if(now-prev.since>=quietTime)item.stable=true
 }
 return items.filter(item=>item.stable)
}
async function currentMovie(item){
 const handle=await item.dir.getFileHandle(item.name)
 if(!await item.entry.isSameEntry(handle))throw Error('다른 파일로 바뀌었어요. 다시 확인해 주세요.')
 const f=await handle.getFile()
 if(f.size!==item.size||f.lastModified!==item.mtime)throw Error('영상이 변경되었어요. 저장이 끝나면 다시 확인해 주세요.')
 return f
}
// Metadata alone may be available while the capture is still growing.
// Require a finite duration and a decodable frame near the end.
async function probeMovie(blob){
 // Use the same decoder as the editor. A background tab can suspend HTML
 // video preloading, even with a complete MP4 on disk.
 const M=globalThis.MovieCodecs
 if(M){
  let input
  try{
   input=new M.Input({formats:M.ALL_FORMATS,source:new M.BlobSource(blob)})
   const video=await input.getPrimaryVideoTrack()
   if(!video||!await video.canDecode())return 0
   const duration=await input.computeDuration()
   if(Number.isFinite(duration)&&duration>=.5){
    const sink=new M.CanvasSink(video,{width:160,height:90,fit:'contain',poolSize:1})
    for await(const frame of sink.canvasesAtTimestamps([duration-.25])){
     if(frame?.canvas)return duration
    }
   }
  }catch{}finally{input?.dispose()}
 }

 const v=document.createElement('video'),src=URL.createObjectURL(blob)
 v.preload='auto';v.muted=true;v.playsInline=true
 try{
  const ready=once(v,'loadedmetadata',9000)
  v.src=src;await ready
  if(!v.videoWidth || !Number.isFinite(v.duration) || v.duration<.5)return 0
  const end=once(v,'seeked',9000)
  v.currentTime=Math.max(.1,v.duration-.25)
  await end
  return v.readyState>=2?v.duration:0
 }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(src)}
}
async function sampleMovie(f){
 // Lightweight check against replacing a recording with a same-size, same-date file.
 const bytes=await new Blob([f.slice(0,32768),f.slice(-32768)]).arrayBuffer()
 return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).join('.')
}
async function removeMovie(item,permission,valid){
 if(!item.auto||item.protected||!item.signature||!item.stable)throw Error('새로 감지한 녹화본만 삭제할 수 있어요.')
 if(await permission!=='granted')throw Error('삭제 권한이 없어 원본을 그대로 뒀어요.')
 const f=await currentMovie(item)
 if(await sampleMovie(f)!==item.signature)throw Error('영상 내용이 달라져 삭제하지 않았어요.')
 await valid()
 await currentMovie(item)
 // No recursive removal and no path supplied by the page.
 await item.dir.removeEntry(item.name,{recursive:false})
}
async function outStorage(action='read',value){
 if(!user)throw Error('Sign in required')
 const key=(watchTest?'test:':'lol:')+user.id
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('mad-outplayed',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('preferences')
  req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result)
 })
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('preferences',action==='read'?'readonly':'readwrite')
   const store=tx.objectStore('preferences')
   const req=action==='read'?store.get(key):action==='clear'?store.delete(key):store.put(value,key)
   tx.oncomplete=()=>resolve(req.result)
   tx.onabort=()=>reject(tx.error)
  })
 }finally{db.close()}
}
function createOutplayed(){
 let preview='',lastCheck=0,restoreBusy=false
 function releasePreview(){
  if(preview)URL.revokeObjectURL(preview)
  preview=''
 }
 function restoreState(saved){
  link=saved;paused=false;pending.clear();files=[];queue=[];warning=''
 }

 let link=null,files=[],pending=new Map(),queue=[],paused=false,scanning=false,processing=false
 let active=null,warning='',loading=false,persistent=true,notified='',timer,notice
 const supported=()=>typeof window.showDirectoryPicker==='function' && window.isSecureContext
 const status=()=>!user?'로그인 후 Outplayed 연결':!link?'Outplayed 녹화 폴더 연결':paused?'폴더 접근 다시 허용':queue.length?'새 녹화 '+queue.length+'개 확인':warning?'녹화 폴더 확인 필요':pending.size?'새 녹화 확인 중':'Outplayed 연결됨 · '+link.root.name
 const fail=err=>({NotAllowedError:'폴더 권한을 확인해 주세요.',NotFoundError:'녹화 파일이나 폴더를 찾을 수 없어요.',NoModificationAllowedError:'파일을 사용 중이에요. Outplayed에서 재생을 멈춘 뒤 다시 시도하세요.',SecurityError:'PC용 Chrome 또는 Edge에서 직접 열어 주세요.'})[err.name]||err.message
 function update(){
  for(const el of $$('[data-out-status]')){
   el.textContent=status()
   el.parentElement.classList.toggle('connected',!!link&&!paused)
  }
  if(modal.open && modal.className==='recorder out-setup')panel()
 }
 function panel(){
  const area=$('#out-config')
  if(!area)return
  const rows=files.filter(x=>x.size).slice(0,10)
  area.innerHTML=`<div class="out-panel">
   <div class="sectionHead"><b>${link?esc(link.root.name):'롤 녹화 폴더'}</b>
   ${link?btn('out-clear','연결 해제','','subtle'):''}</div>
   ${!supported()?'<p>폴더 연결은 PC용 Chrome 또는 Edge에서 지원해요. 다른 브라우저에서는 MP4를 직접 선택하세요.</p>':
    loading?'<p role="status">녹화 폴더 확인 중…</p>':
    !link?btn('out-connect','녹화 폴더 연결','FolderOpen','primary wide'):
    paused?btn('out-resume','폴더 접근 다시 허용','Lock','primary wide')+btn('out-connect','폴더 변경','FolderOpen','subtle'):
    `<div class="out-badge"><i></i>${pending.size?'새 녹화 확인 중':'새 녹화 대기 중'}</div>
     <p class="out-scan"><span>마지막 확인</span> · ${lastCheck?new Date(lastCheck).toLocaleTimeString():'—'} · <span>녹화 파일</span> ${files.length}</p>
     ${lastCheck&&!files.length?'<p>영상이 보이지 않으면 Outplayed에서 Open Folder를 누르고 롤 영상이 있는 폴더를 선택하세요.</p>':''}
     ${pending.size?'<p>파일 크기가 20초간 그대로이면 재생을 확인하고 자동으로 첨부해요.</p>':''}
     <div class="row wrapbtn">${btn('out-refresh','다시 확인','RefreshCw','subtle')}${btn('out-connect','폴더 변경','FolderOpen','subtle')}
     ${'Notification' in window&&Notification.permission==='default'?btn('out-notify','PC 알림 켜기','','subtle'):''}</div>`}
   ${warning?`<p class="out-warning" role="alert">${esc(warning)}</p>`:''}
   ${!persistent?'<p>이 브라우저에서는 탭을 닫으면 다시 연결해야 해요.</p>':''}
   ${link&&!paused&&!loading?`<div class="out-recent"><strong>최근 녹화</strong>${rows.length?rows.map(item=>`<button data-op="out-recent" data-i="${files.indexOf(item)}" title="${esc(item.path)}" ${pending.has(item.path)&&!item.stable?'disabled':''}>${icon('FileVideo',17)}<span>${esc(item.name)}</span><small>${pending.has(item.path)&&!item.stable?'확인 중':item.size>maxMovieBytes?'8GB 초과':item.auto?'제작 여부 선택':'제작하기'}</small></button>`).join(''):'<p>아직 영상이 없어요. 첫 경기를 마치면 여기에 표시돼요.</p>'}</div>`:''}
   </div>`
 }
 function setup(){
  dialog(`<div class="pad rec-info">
   <div class="eyebrow"><i></i> OUTPLAYED · WINDOWS</div>
   <h2>롤 자동 녹화 연결</h2>
   <p>처음 한 번만 설정하세요. 게임이 끝나면 새 녹화본으로 매드무비를 만들지 물어봐요.</p>
   <ol><li>${outLink('text')} 후 Overwolf에서 실행하세요. <a class="subtle" href="${outplayedSite}" target="_blank" rel="noopener noreferrer">공식 안내 ↗</a></li>
   <li>Outplayed의 <b>Settings → Games → League of Legends</b>에서 <b>Full Match</b>를 선택하세요.</li>
   <li>아래에서 롤 영상만 저장하는 폴더를 선택하세요. Outplayed에서 <b>Open Folder</b>로 위치를 확인할 수 있어요.</li></ol>
   <div id="out-config"></div>
   ${watchTest?'':'<a class="subtle" href="./?watchTest=1#make" target="_blank" rel="noopener">샘플로 자동 첨부 진단</a>'}
   <div class="out-try">${btn('out-manual','영상 한 개로 자동 제작해 보기','WandSparkles','subtle')}<input type="file" id="out-manual" accept="video/mp4,video/webm,.mp4,.webm" hidden></div>
   <p class="release-note">게임 중에는 Outplayed를 실행하고 이 탭을 열어 두세요. 저장이 끝난 새 파일을 확인해요. 폴더 정보는 이 브라우저에만 저장되며, 원본 삭제를 선택할 때만 쓰기 권한을 요청해요.</p>
   </div>`,'recorder out-setup')
  panel()
  if(link)scan()
  $('#out-manual').onchange=e=>{
   const f=e.target.files[0]
   if(!f||processing||active)return
   if(!/\.(mp4|webm)$/i.test(f.name)||!f.size||f.size>maxMovieBytes){
    warning='8GB 이하의 MP4 또는 WebM 파일을 선택하세요.';panel();return
   }
   promptMovie({path:f.name,size:f.size,mtime:f.lastModified,manual:f})
  }
 }

 async function save(){
  if(!persistent)return
  try{
   await outStorage('write',link)
   try{localStorage.setItem('mad-out-change',crypto.randomUUID())}catch{}
  }catch{persistent=false}
 }
 async function assertCurrent(item){
  if(!link||item.session!==link.id||!link.root)throw Error('연결이 변경됐어요. 다시 선택해 주세요.')
  if(persistent){
   const data=await outStorage()
   if(data?.id!==link.id)throw Error('폴더 연결이 변경됐어요. 새로고침해 주세요.')
   if(item.auto&&handled(item,data))throw Error('이미 처리한 녹화본이에요.')
   link.seen=data.seen;link.versions=data.versions
  }
 }
 async function remember(item){
  if(!link||link.id!==item.session)return
  if(!link.seen.includes(item.path))link.seen.push(item.path)
  link.versions={...link.versions,[item.path]:stamp(item)}
  pending.delete(item.path);queue=queue.filter(x=>x.path!==item.path)
  item.auto=false
  item.clip=null
  if(notified===item.path){notice?.close();notified=''}
  await save()
  update()
 }
 function promptMovie(item){
  releasePreview()
  active=item
  const canDelete=!watchTest&&item.auto&&item.signature&&!item.protected
  if(item.clip)preview=URL.createObjectURL(item.clip)
  const bytes=(item.size/1e6).toLocaleString(document.documentElement?.lang,{maximumFractionDigits:1})
  dialog(`<div class="pad rec-info out-decision">
   <div class="eyebrow"><i></i> OUTPLAYED</div>
   <h2>매드무비를 만들까요?</h2>
   ${preview?(item.selected?'':'<p class="out-attached">녹화 영상 자동 첨부 완료</p>')+'<video controls muted playsinline preload="metadata" src="'+preview+'"></video>':''}
   ${file?'<p class="out-warning">새 녹화를 열면 현재 편집 중인 영상을 교체합니다.</p>':''}
   <div class="out-file">${icon('FileVideo',26)}<div><b>${esc(item.path)}</b>
   <small>${new Date(item.mtime).toLocaleString(document.documentElement?.lang)} · ${bytes} MB${item.seconds?' · '+clock(item.seconds):''}</small></div></div>
   <p>${item.size>maxMovieBytes?'이 파일은 8GB를 초과해 자동 제작할 수 없어요. Outplayed에서 짧게 잘라서 불러오세요.':'교전을 최대 10개 골라 편집해요. 스킨을 지정하려면 편집기에서 먼저 확인하세요.'}</p>
   ${item.size<=maxMovieBytes?btn('out-make','예, 자동 제작','WandSparkles','primary wide'):''}
   ${item.size<=maxMovieBytes?btn('out-review','편집기에서 먼저 확인','Scissors','outline wide'):''}
   <div class="row">${btn('out-keep','원본 보관','','outline')}${canDelete?btn('out-delete','아니요, 원본 삭제','Trash2','outline danger'):''}</div>
   ${canDelete?'<p class="release-note">삭제하면 표시된 PC 원본 한 개가 지워집니다. Outplayed에서도 재생할 수 없고 복구되지 않을 수 있어요. 닫으면 보관합니다.</p>':''}
   <div id="out-error" role="alert"></div></div>`,'recorder out-prompt')
 }
 function checkPrompt(){
  if(!user)return
  if(!link||paused||active||processing||busy||loading||!queue.length)return
  if(document.hidden||document.hasFocus?.()===false){
   if('Notification' in window&&Notification.permission==='granted'&&notified!==queue[0].path){
    try{
     notice=new Notification(studioText('새 롤 녹화가 도착했어요'),{body:studioText('매드무비를 만들지 선택해 주세요.'),tag:'mad-outplayed'})
     notice.onclick=()=>{window.focus();notice.close()}
     notified=queue[0].path
    }catch{}
   }
   if(document.hidden)return
  }
  if(!modal.open||modal.className==='recorder out-setup'){
   if(document.hasFocus?.()!==false)notice?.close()
   promptMovie(queue[0])
  }
 }
 function clearState(){
  releasePreview();lastCheck=0
  link=null;paused=false;files=[];queue=[];pending.clear();warning=''
  notice?.close();notified=''
 }
 async function scan(){
  if(!user)return
  if(!link||scanning||loading||processing||active||busy)return
  scanning=true
  const target=link
  try{
   if(persistent){
    const data=await outStorage()
    if(target!==link)return
    if(data?.id!==target.id){
     clearState()
     if(data?.root)restoreState(data)
     return
    }
    target.seen=data.seen;target.versions=data.versions
   }
   if(await target.root.queryPermission({mode:'read'})!=='granted'){
    if(link===target)paused=true
    return
   }
   if(target!==link)return
   paused=false
   const found=await outFiles(target.root)
   if(link!==target||loading||active||processing)return
   if(!target.versions){
    // Upgrade path-only history without replaying the entire library.
    target.versions=Object.fromEntries(found.filter(f=>target.seen.includes(f.path)).map(f=>[f.path,stamp(f)]))
    await save()
    if(link!==target)return
   }
   lastCheck=Date.now()
   const candidates=observeMovies(found,target,pending,Date.now())
   const ready=[]
   warning=found.incomplete?'일부 파일이 잠겨 있어 다시 확인할게요.':''
   for(const item of candidates){
    item.protected=target.recovered===item.path||item.mtime<target.since||target.seen.includes(item.path)
    if(link!==target||active||processing||loading)return
    try{
     const cached=queue.find(x=>x.path===item.path&&stamp(x)===stamp(item))
     if(cached&&await cached.entry.isSameEntry(item.entry)){
      Object.assign(item,{seconds:cached.seconds,signature:cached.signature,clip:cached.clip,auto:true})
      ready.push(item)
      continue
     }
     const f=await currentMovie(item)
     const seconds=await probeMovie(f)
     if(!seconds){warning='완전히 저장된 영상을 기다리고 있어요.';continue}
     const signature=await sampleMovie(f)
     await currentMovie(item)
     Object.assign(item,{seconds,signature,clip:f,auto:true})
     ready.push(item)
    }catch{warning='저장 중이거나 재생할 수 없는 파일이 있어요. 잠시 후 다시 확인해요.'}
   }
   if(link!==target||loading||active||processing)return
   for(const item of found)item.session=target.id
   queue=ready;files=found
   checkPrompt()
  }catch(err){
   if(link===target){
    paused=err.name==='NotAllowedError'||err.name==='NotFoundError'
    warning=fail(err)
   }
  }finally{scanning=false;update()}
 }
 async function connect(resume){
  const owner=user.id
  if(loading||processing)return
  loading=true;warning='';panel()
  try{
   if(watchTest){throw Error('Use the sample test button.')}
   if(resume){
    const root=link.root
    if(await root.requestPermission({mode:'read'})!=='granted')throw Error('폴더 읽기 권한이 필요해요.')
    paused=false
   }else{
    const root=await window.showDirectoryPicker({id:'outplayed-lol',mode:'read',startIn:'videos'})
    const initial=await outFiles(root)
    const same=await link?.root.isSameEntry?.(root)
    if(user?.id!==owner)return
    const previous=same?link:null
    clearState()
    link=previous?{...previous,root}:baseline(root,initial,Date.now())
    files=initial
    for(const f of files)f.session=link.id
    persistent=true
    await save()
   }
   if(modal.className==='recorder out-setup')closeDialog()
   toast(persistent?'연결했어요. 게임 중 이 탭을 열어 두세요.':'이 브라우저에서는 탭을 닫으면 다시 연결해야 해요.')
  }catch(err){if(err.name!=='AbortError')warning=fail(err)}
  finally{loading=false;update()}
  await scan()
 }
 async function decide(action){
  if(!active||processing)return
  const review=action==='out-review'
  if(review)action='out-make'
  const item=active
  processing=true
  const errorBox=$('#out-error')
  let success=false
  try{
   for(const b of $$('dialog button'))b.disabled=true
   if(action==='out-delete'&&watchTest)throw Error('Test recording')
   if(action==='out-make'){
    if(file&&!confirm(studioText('편집 화면을 나가면 저장하지 않은 작업이 사라져요. 이동할까요?'))){processing=false;for(const b of $$('dialog button'))b.disabled=false;return}
    if(busy||item.size>maxMovieBytes)throw Error('현재 편집 작업을 마친 후 새 영상을 선택해 주세요.')
   }
   if(action==='out-make'&&!review)beginResult()
   const permission=action==='out-delete'&&item.auto?await item.dir.requestPermission({mode:'readwrite'}):null
   async function commit(){
    if(action==='out-delete'){
     await removeMovie(item,permission,()=>assertCurrent(item))
     files=files.filter(f=>f.path!==item.path)
    }else if(!item.manual)await assertCurrent(item)
    if(action==='out-make'){
     const movie=item.manual||await currentMovie(item)
     if(item.signature&&await sampleMovie(movie)!==item.signature)throw Error('영상이 달라졌어요. 다시 확인해 주세요.')
     if(busy)throw Error('진행 중인 편집을 먼저 마쳐 주세요.')
     active=null;releasePreview();closeDialog()
     if(page!=='make'){history.pushState(null,'','#make');route()}
     await openMedia(movie)
     if(watchTest&&!item.manual&&!cuts.length){
      // Test footage contains timing markers instead of a game HUD.
      cuts=[[0,1.8],[2,3.7],[4,5.7]]
      cuts.forEach((c,i)=>c.hit=i*2+1)
      drawCuts()
     }
    }
    if(!item.manual)await remember(item)
   }
   if(navigator.locks)await navigator.locks.request('mad-outplayed-decision',commit)
   else await commit()
   active=null;releasePreview();success=true
   if(modal.className==='recorder out-prompt')closeDialog()
   if(action==='out-make'){
    if(review)return
    if(cuts.length)await exportMovie(true)
    else throw Error('기준에 맞는 교전을 찾지 못해 자동 제작을 멈췄어요. 원본은 유지됩니다.')
   }
   else toast(action==='out-delete'?'이번 녹화 원본을 삭제했어요.':'PC에 원본을 보관했어요.')
  }catch(err){
   if(action==='out-make'&&!review)failResult(fail(err))
   if(errorBox?.isConnected)errorBox.textContent=fail(err)
   else toast(fail(err))
  }finally{
   processing=false
   if(!success&&modal.className==='recorder out-prompt')
    for(const b of $$('dialog button'))b.disabled=false
   if(!active)await scan()
  }
 }
 async function selfTest(){
  if(!watchTest||busy||processing||loading||active||file)return
  const owner=user.id
  loading=true
  try{
   const sample=await fixture(MovieCodecs,3)
   const storage=await navigator.storage.getDirectory()
   const root=await storage.getDirectoryHandle('outplayed-watch-test',{create:true})
   const dir=await root.getDirectoryHandle('League of Legends',{create:true})
   const entry=await dir.getFileHandle('test.'+sample.name.split('.').pop(),{create:true})
   if(owner!==user?.id)return
   clearState()
   link=baseline(root,[],Date.now())
   persistent=true
   await save()
   if(owner!==user?.id||!link)return
   const writer=await entry.createWritable()
   await writer.write(sample);await writer.close()
   toast('샘플을 저장했어요. 잠시 후 제작 여부를 물어봐요.')
  }finally{loading=false}
  await scan()
 }
 async function handle(action,b){
  if(!user){
   if(action==='out-download')return
   pendingLoginOut()
   return
  }
  if(action==='out-test')return selfTest()
  if(action==='out-download'){
   if(!modal.open)setup()
  }else if(action==='out-settings')setup()
  else if(action==='out-connect'||action==='out-resume')await connect(action==='out-resume')
  else if(action==='out-notify'){
   const result=await Notification.requestPermission()
   warning=result==='granted'?'PC 알림을 켰어요.':'알림 권한 없이도 이 탭에서 확인할 수 있어요.'
   panel()
  }else if(action==='out-refresh')await scan()
  else if(action==='out-manual')$('#out-manual').click()
  else if(action==='out-clear'&&!loading&&!processing){
   clearState();update()
   try{await outStorage('clear');try{localStorage.setItem('mad-out-change',crypto.randomUUID())}catch{}}catch{warning='저장된 연결을 지우지 못했어요. 사이트 데이터를 확인해 주세요.'}
   panel()
  }else if(action==='out-recent'){
   const item=files[Number(b.dataset.i)]
   if(item&&!active&&!processing){
    try{
     const clip=await currentMovie(item)
     if(!active&&link?.id===item.session&&!processing)promptMovie({...item,clip,selected:true})
    }catch(err){warning=fail(err);panel()}
   }
  }else if(['out-keep','out-make','out-review','out-delete'].includes(action))await decide(action)
 }
 async function wake(){
  if(!user||loading||processing||restoreBusy)return
  if(!link&&persistent&&supported()&&!watchTest){
   const uid=user.id
   restoreBusy=true
   try{
    const data=await outStorage()
    if(data?.root&&!link&&!loading&&uid===user?.id)restoreState(data)
   }catch{persistent=false}
   finally{restoreBusy=false}
  }
  if(active?.auto&&persistent&&!processing&&link){
   const item=active
   try{
    const data=await outStorage()
    if(active===item&&!processing&&(data?.id!==item.session||handled(item,data))){
     active=null;releasePreview()
     if(modal.className==='recorder out-prompt')closeDialog()
    }
   }catch{}
  }
  await scan()
 }
 let owner,attached=false
 async function init(){
  if(owner===user?.id){update();return}
  owner=user?.id
  const current=owner
  clearInterval(timer);clearState();active=null;persistent=true;update()
  if(!owner)return
  if(!attached){
   attached=true
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()})
   window.addEventListener('focus',wake)
   window.addEventListener('pageshow',wake)
   window.addEventListener('storage',e=>{if(e.key==='mad-out-change')wake()})
  modal.addEventListener('close',()=>{
   if(active&&!processing&&!modal.open){
    const item=active;active=null;releasePreview()
    if(item.auto&&link?.id===item.session){
     const keep=async()=>{await assertCurrent(item);await remember(item)}
     const done=navigator.locks?navigator.locks.request('mad-outplayed-decision',keep):keep()
     done.catch(()=>{})
    }
   }
  })
  }
  if(!supported()||location.protocol==='file:')return
  if(owner===current)timer=setInterval(scan,5000)
  if(!watchTest)await wake()
 }
 return {init,handle,update,setup,isProcessing:()=>processing,status}
}
function pendingLoginOut(){pending=()=>outplayed.setup();auth(false)}
const outplayed=createOutplayed()
