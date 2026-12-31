// The result window owns its object URLs. Once transferred it can outlive the editor.
let deliveryWindow=null, latestResult=null
function beginResult(){
 latestResult={state:'working',n:0}
 deliveryWindow=window.open('./result.html','_blank')
 if(!deliveryWindow){
  toast('팝업이 차단되어 이 탭에 결과를 표시해요.')
  const root=document.querySelector('#result')
  if(root){root.hidden=false;showResult(root,latestResult)}
 }
}
function updateResult(message){
 latestResult=message
 try{
  if(deliveryWindow&&!deliveryWindow.closed){
   if(!deliveryWindow.location.pathname.endsWith('/result.html'))return
   deliveryWindow.postMessage(message,location.origin)
   return
  }
 }catch{}
 const root=document.querySelector('#result')
 if(root){root.hidden=false;showResult(root,message)}
}
function progressResult(label,n){
 if(latestResult?.state==='working')updateResult({state:'working',label,n})
}
function failResult(reason){updateResult({state:'failed',reason})}
async function exportMovie(started=false){
 if(!started)beginResult()
 let start
 try{
  const owner=user?.id,job=owner?crypto.randomUUID():null
  const exhausted='무료 베타 제작 10회를 모두 사용했어요.'
  if(job&&await api('pack','POST',{})<1)throw Error(exhausted)
  if(owner!==user?.id)throw Error('로그인 상태가 변경됐어요. 새로고침 후 다시 시도해 주세요.')
  start=performance.now();globalThis.Beta?.track('start')
  const movie=await renderMovie()
  if(job){
   if(owner!==user?.id)throw Error('로그인 상태가 변경됐어요. 새로고침 후 다시 시도해 주세요.')
   const remaining=await api('pack','POST',{job}).catch(()=>api('pack','POST',{job}))
   if(remaining<0)throw Error(exhausted)
  }
  movie.job=job||crypto.randomUUID();globalThis.Beta?.track('finish',Math.round((performance.now()-start)/1000))
  updateResult({state:'ready',movie})
  const root=document.querySelector('#result')
  if(root.hidden){
   root.hidden=false
   root.innerHTML='<button type="button" class="outline">결과 다시 열기</button>'
   root.querySelector('button').onclick=()=>{
    const previous=movie
    beginResult();updateResult({state:'ready',movie:previous})
   }
  }
 }catch(err){if(start!=null)globalThis.Beta?.track(/취소|cancel/i.test(err.message)?'cancel':'error');failResult(err.message);throw err}
}
const destination=document.querySelector('#destination')
if(destination){
 const parentWindow=window.opener
 let pendingView=true
 const expired=()=>showResult(destination,{state:'failed',reason:'편집기에서 다시 제작해 주세요.'})
 addEventListener('message',event=>{
  if(!pendingView||event.origin!==location.origin||event.source!==parentWindow||!event.data?.state)return
  pendingView=event.data.state==='working'
  showResult(destination,event.data)
  if(event.data.state==='ready')parentWindow.postMessage('studio-received',location.origin)
 })
 if(!parentWindow)expired()
 else{
  showResult(destination,{state:'working',n:0})
  parentWindow.postMessage('studio-ready',location.origin)
  const timer=setInterval(()=>{
   if(!pendingView)clearInterval(timer)
   else if(parentWindow.closed){clearInterval(timer);expired()}
  },1200)
 }
}else{
 addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==deliveryWindow||!deliveryWindow)return
  if(event.data==='studio-received'&&latestResult?.state==='ready'&&page==='make'&&!busy&&!deliveryWindow.closed){
   resetMedia()
   history.replaceState(null,'','#home')
   route()
   return
  }
  if(event.data==='studio-ready'&&latestResult)updateResult(latestResult)
  if(event.data==='studio-cancel'&&latestResult?.state==='working')stopped=true
 })
}
async function localRequest(path,method='GET',body){
 const res=await fetch('/api/'+path,{method,headers:{'X-Studio':'1'},body})
 const data=await res.json()
 if(!res.ok)throw Error(data.error)
 return data
}
async function storeMovie(movie,profile,progress){
 const {blob,seconds,jpg,title,champ,style}=movie
 const params=new URLSearchParams({kind:'edit',seconds,title,champ,style})
 if(globalThis.madCloud)return madCloud.save(profile.id,params,blob,jpg,progress,new AbortController().signal)
 const {id}=await localRequest('videos?'+params,'POST',blob)
 await localRequest('videos/'+id+'/poster','PUT',jpg)
}
function showResult(root,msg){
 const q=s=>root.querySelector(s)
 if(msg.state==='working'){
  if(!q('progress')){
   root.innerHTML=`<section class="export-view"><div class="eyebrow"><i></i> STUDIO / EXPORT</div>
   <h1>매드무비 제작 중</h1><progress max="100"></progress>
   <b class="pct"></b><div class="rift"><small>RIFT TMI</small><p role="status"></p></div><p>제작이 끝날 때까지 편집기와 이 창을 열어 두세요.</p>
   <button class="outline">취소</button></section>`
   q('button').onclick=()=>{if(destination)window.opener?.postMessage('studio-cancel',location.origin);else stopped=true}
  }
  q('progress').value=msg.n||0;q('.pct').textContent=(msg.n||0)+'%'
  if(msg.label&&q('[role=status]').dataset.story!==msg.label){
   q('[role=status]').dataset.story=msg.label
   q('[role=status]').textContent=msg.label
  }
  return
 }
 if(msg.state==='failed'){
  root.innerHTML='<section class="export-view"><h1>제작을 중단했어요</h1><p role="alert"></p><button class="outline">편집기로 돌아가기</button></section>'
  q('p').textContent=msg.reason
  q('button').onclick=()=>{if(destination&&window.opener&&!window.opener.closed)window.close();else if(destination)location.href='./#make';else root.hidden=true}
  return
 }
 const m=msg.movie
 if(!m||root.movie===m&&q('video'))return
 root.release?.()
 root.movie=m
 const videoURL=URL.createObjectURL(m.blob),coverURL=URL.createObjectURL(m.jpg)
 root.release=()=>{URL.revokeObjectURL(videoURL);URL.revokeObjectURL(coverURL);root.movie=null}
 root.innerHTML=`<section class="export-view">
 <div class="eyebrow"><i></i> CLUTCH / FINAL CUT</div>
 <h1>매드무비가 완성됐어요</h1>
 <video controls playsinline></video><p class="meta" translate="no"></p>
 <div class="row"><a class="primary movie">영상 다운로드</a><a class="outline cover-file">JPG 다운로드</a>
 <button class="outline save">보관함에 저장</button></div>
 <p role="status" class="notice"></p>
 <div class="delivery" hidden><label><input type="checkbox" class="send"><span>다운로드 시 이메일로도 받기</span> <b translate="no"></b></label>
 <p>완성본을 비공개로 업로드하고 24시간 동안 유효한 링크를 보내요. 최대 50MB.</p>
 <div class="guest" hidden><input type="email" placeholder="name@example.com" aria-label="Email" maxlength="254">
 <button class="outline code">인증번호 받기</button>
 <input type="text" inputmode="numeric" maxlength="6" placeholder="인증번호 6자리" autocomplete="one-time-code" hidden></div>
 <button type="button" disabled class="outline emailOnly">이메일로 보내기</button><p class="mail-status notice" role="status"></p></div></section>`
 q('video').poster=coverURL;q('video').src=videoURL
 q('.meta').textContent=[m.title,m.skin,m.ext.toUpperCase(),m.seconds.toFixed(1)+'s',(m.blob.size/1e6).toFixed(1)+' MB'].filter(Boolean).join('   /   ')
 q('.movie').href=videoURL;q('.movie').download='mad-movie.'+m.ext
 q('.cover-file').href=coverURL;q('.cover-file').download='cover.jpg'
 const cloud=globalThis.madCloud
 if(cloud&&m.job)Beta.feedback(root.querySelector('.export-view'),m)
 q('.movie').addEventListener('click',()=>globalThis.Beta?.track('download'),{once:true})
 const profile=()=>cloud?cloud.api('me'):localRequest('me')
 const save=q('.save'),info=q('.notice')
 save.onclick=async()=>{
  save.disabled=true
  try{
   const u=await profile()
   if(!u){info.textContent='편집기에서 로그인한 뒤 다시 눌러 주세요.';save.disabled=false;return}
   if(m.owner&&u.id!==m.owner)throw Error('계정이 변경됐어요. 원래 계정으로 로그인하세요.')
   info.textContent='보관함에 저장 중'
   await storeMovie(m,u,n=>info.textContent=Math.floor(n)+'%')
   info.textContent='내 보관함에 저장했어요.'
  }catch(err){info.textContent=err.message;save.disabled=false}
 }
 if(cloud&&m.blob.size>cloud.limit){save.disabled=true;info.textContent='50MB 초과 · PC 다운로드만 가능해요.'}
 const send=q('.send'),guest=q('.guest'),mail=q('.mail-status'),address=q('[type=email]'),otp=q('[type=text]'),code=q('.code')
 const delivery=q('.delivery'),download=q('.movie'),recipient=q('.delivery b')
 const emailOnly=q('.emailOnly')
 let account=null,sending=false,done=false,challenge,retryTicket
 if(cloud&&m.blob.size<=cloud.limit){
  delivery.hidden=false
  send.disabled=true;guest.hidden=!!m.owner;address.disabled=true;code.disabled=true
  mail.textContent='이메일 전송 설정 확인 중'
  Promise.all([profile(),fetch('/api/delivery',{signal:AbortSignal.timeout(6000)}).then(r=>r.json())]).then(([u,config])=>{
   if(!config.enabled)throw Error()
   if(m.owner&&u?.id!==m.owner){mail.textContent='계정이 변경됐어요. 원래 계정으로 로그인하세요.';return}
   if(u&&u.id===m.owner)account=u
   emailOnly.disabled=false
   recipient.textContent=account?.email||''
   address.disabled=false;code.disabled=false;send.disabled=false;send.checked=false;guest.hidden=!!account;mail.textContent=''
  }).catch(()=>{mail.textContent='이메일 발송 서비스가 아직 연결되지 않았어요.'})
 }
 address.oninput=()=>{retryTicket=null;challenge=null;otp.value='';otp.hidden=true;send.checked=!!address.value}
 code.onclick=async()=>{
  address.required=true
  if(!address.reportValidity())return
  code.disabled=true;address.disabled=true;retryTicket=null;challenge=null;otp.value='';emailOnly.disabled=true
  try{
   challenge=await cloud.delivery('code',{email:address.value.trim()})
   otp.hidden=false;send.checked=true;otp.focus()
   mail.textContent='메일에서 받은 인증번호를 입력한 뒤 이메일로 보내기를 누르세요.'
  }catch(e){mail.textContent=e.message}finally{emailOnly.disabled=false;code.disabled=false;address.disabled=false}
 }
 download.onclick=()=>{if(send.checked)sendLink()}
 emailOnly.onclick=sendLink
 async function sendLink(){
  if(send.disabled||sending||done||emailOnly.disabled)return
  if(!account&&(!challenge||!/^\d{6}$/.test(otp.value))){mail.textContent='이메일을 인증하고 다시 눌러 주세요. PC 다운로드는 계속돼요.';return}
  sending=true;send.disabled=emailOnly.disabled=address.disabled=code.disabled=otp.disabled=true;mail.textContent='이메일 전송 중 · 창을 열어 두세요.'
  try{
   if(retryTicket)await cloud.delivery('send',{id:retryTicket})
   else await cloud.sendMovie(m.blob,account?.id,{email:address.value.trim(),code:otp.value,id:challenge?.id})
   done=true;mail.textContent='다운로드 링크를 메일로 보냈어요.'
  }catch(err){retryTicket=err.retryTicket||retryTicket;mail.textContent=err.message}
  finally{sending=false;send.disabled=emailOnly.disabled=address.disabled=code.disabled=otp.disabled=done}
 }
 if(!destination)root.scrollIntoView({block:'start'})
}
