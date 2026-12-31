globalThis.Beta=(()=>{
 const svc=globalThis.madCloud
 const ko=()=>document.documentElement.lang==='ko'
 const tr=(k,e)=>ko()?k:e
 let id
 function visitor(){
  if(id)return id
  id=crypto.randomUUID()
  try{
   const key='mmm-beta-browser',v=JSON.parse(localStorage.getItem(key))
   if(v?.until>Date.now())id=v.id
   else localStorage.setItem(key,JSON.stringify({id,until:Date.now()+7776000000}))
  }catch{}
  return id
 }
 function guestId(){
  // Keep rating limits independent of the optional visitor analytics identifier.
  try{
   let key=sessionStorage.getItem('beta-rating')
   if(!key){key=crypto.randomUUID();sessionStorage.setItem('beta-rating',key)}
   return key
  }catch{return crypto.randomUUID()}
 }
 function track(kind,seconds){
  if(!svc||navigator.globalPrivacyControl)return
  try{
   if(localStorage.getItem('mmm-no-stats'))return
   const host=document.referrer?new URL(document.referrer).hostname:''
   const src=['youtube','discord','naver','google','instagram','opgg'].find(x=>host.replace('op.gg','opgg').includes(x))||(host&&host!==location.hostname?'other':'direct')
   svc.beta('metric',{id:visitor(),kind,src,seconds}).catch(()=>{})
  }catch{}
 }
 if(!document.querySelector('#destination')&&location.hash!=='#admin')track('visit')
 function feedback(root,m){
  const el=document.createElement('form')
  el.className='betaBox rating'
  const topics=['장면 선정','편집 효과','음악','화질','제작 속도','기타']
  el.innerHTML='<h2>매드무비는 만족스러웠나요?</h2><div class="stars">'+[1,2,3,4,5].map(n=>'<label><input type="radio" required name="stars" value="'+n+'"><span>★ '+n+'</span></label>').join('')+'</div><select name="topic" aria-label="Feedback topic"><option value="">개선할 부분 (선택)</option>'+topics.map(t=>'<option value="'+t+'">'+t+'</option>').join('')+'</select><textarea name="note" maxlength="1500" rows="3" placeholder="의견을 자유롭게 남겨 주세요. 개인정보는 적지 마세요."></textarea><button class="outline">평가 보내기</button><output role="status"></output>'
  root.append(el)
  el.onsubmit=async e=>{
   e.preventDefault()
   const b=el.querySelector('button');b.disabled=true
   try{
    await svc.beta(m.owner?'feedback':'guest_rating',{...Object.fromEntries(new FormData(el)),id:m.job,visitor:m.owner?undefined:guestId()},m.owner)
    el.textContent=tr('소중한 의견 감사합니다.','Thanks for your feedback.')
   }catch(err){el.querySelector('output').textContent=err.message;b.disabled=false}
  }
 }
 function contact(kind,target){
  const uid=user?.id,support=kind==='support'
  if(!svc||!uid)return toast('로그인이 필요합니다.')
  dialog('<form class="pad betaBox" id="contact"><h2>'+(support?'문의 및 건의':'신고 사유')+'</h2><p>'+(support?'답변이 필요한 경우 가입 이메일로 연락드려요.':'신고 내용은 관리자만 확인해요.')+'</p><textarea name="note" required maxlength="1500" rows="6" placeholder="의견을 자유롭게 남겨 주세요. 개인정보는 적지 마세요."></textarea><button class="primary wide">보내기</button><output role="status"></output></form>')
  const f=$('#contact')
  f.onsubmit=async e=>{
   e.preventDefault()
   const note=f.elements.note.value.trim(),b=f.querySelector('button')
   if(!note)return
   b.disabled=true
   try{await svc.beta(kind,{note,id:target},uid);if(f.isConnected){closeDialog();toast('접수되었습니다.')}}
   catch(err){f.querySelector('output').textContent=err.message;b.disabled=false}
  }
 }
 function terms(full=false){
  const content='<div class="pad legal"><h2>이용약관 및 개인정보 안내</h2><p>2026.12.31 · Mad Movie Maker BETA</p><p>1차 체험 기간 · 2026.12.31 – 2027.01.27 (한국 시간)</p>'+
  '<h3>무료 베타</h3><p>비회원도 직접 영상을 선택해 제작하고 다운로드할 수 있어요. 회원은 계정당 제작 10회, 매드무비 보관 10개까지 무료입니다. 자동 결제는 없으며 베타 기간에 기능과 한도가 달라질 수 있습니다. 완성본은 별도로 백업하세요.</p>'+
  '<h3>콘텐츠와 커뮤니티</h3><p>본인이 사용할 권리가 있는 영상과 음악만 이용하세요. 게시 전 채팅, 음성, 닉네임 등 타인의 개인정보를 확인하세요. 게시한 영상과 닉네임, 댓글은 다른 회원에게 표시됩니다. 괴롭힘, 도배, 불법 복제, 개인정보 노출은 금지하며 위반 게시물과 댓글은 삭제될 수 있습니다.</p>'+
  '<p>게시 취소 시 댓글과 반응은 삭제되고 보관함 영상은 유지됩니다. 이미 발급된 영상 및 썸네일 링크는 각각 최대 5분, 10분간 유효할 수 있습니다. 권리 침해는 게시물 신고 또는 문의로 알려주세요.</p>'+
  '<h3>개인정보 처리</h3><p>영상 분석과 편집은 브라우저에서 실행됩니다. Outplayed 폴더 권한과 처리 경로는 이 브라우저에 저장하며 연결을 해제할 수 있습니다. 계정 인증과 보관함을 위해 Supabase에서 이메일, 닉네임과 인증 정보를 관리하며 직접 저장한 영상과 썸네일은 삭제할 때까지 보관합니다.</p>'+
  '<p>이메일 수신을 선택하면 완성본을 임시 업로드하고 Gmail로 24시간 링크를 보냅니다. 전송 기록과 파일은 26시간 이후 일일 정리 대상입니다. Riot Data Dragon에서 챔피언 정보를 불러오고 Wikimedia에서 선택한 공개 음원을 불러옵니다.</p>'+
  '<p>Vercel에서 접속 통계를 집계합니다. 별도 이용 통계에는 임의 브라우저 번호, 유입 분류, 작업 단계와 소요 시간만 기록합니다. 통계와 평가, 신고 및 문의는 90일 경과 후 정리 대상입니다. 문의 답변에 가입 이메일을 이용합니다. 계정 탈퇴, 열람, 정정 및 삭제 요청은 문의 및 건의에서 접수합니다.</p>'+
  '<label><input type="checkbox" id="optOut"> <span>이 브라우저의 제작·방문 통계 수집 거부</span></label><p><a href="https://www.riotgames.com/en/legal" target="_blank" rel="noopener">Riot Games</a> · <a href="https://commons.wikimedia.org/wiki/File:Frank_Nora_-_Trance_D_Base_Dance.ogg">Trance D Base Dance · CC0</a> · <a href="https://commons.wikimedia.org/wiki/File:Statusq_-_3_am_West_End.opus">3 am West End · CC0</a></p>'+btn('support','문의 및 건의')+'</div>'
  if(full)main.innerHTML='<section class="wrap page">'+content+'</section>'
  else dialog(content,'large')
  const input=$('#optOut')
  try{input.checked=!!localStorage.getItem('mmm-no-stats')||!!navigator.globalPrivacyControl;input.disabled=!!navigator.globalPrivacyControl
   input.onchange=()=>{if(input.checked){localStorage.setItem('mmm-no-stats','1');localStorage.removeItem('mmm-beta-browser');id=null}else localStorage.removeItem('mmm-no-stats')}
  }catch{input.disabled=true}
 }
 async function dashboard(){
  const uid=user?.id
  main.innerHTML='<section class="wrap page"><div id="ops" translate="no"></div></section>'
  const el=$('#ops')
  if(!svc||!uid){el.innerHTML=btn('login','로그인');return}
  let offset=0,days=28,closed=false,version=0
  const rate=(n,d)=>d?(100*(n||0)/d).toFixed(1)+'%':'—'
  async function refresh(){
   const request=++version
   el.textContent='관리자 권한 확인 중'
   try{
    const data=await svc.beta('stats',{days,closed,offset},uid)
    if(!el.isConnected||user?.id!==uid||version!==request)return
    const c=data.counts||{},inbox=data.inbox||[]
    const cards={'방문 브라우저':data.visits,'신규 인증 회원':data.users,'영상 첨부':c.file,'제작 시작':c.start,'제작 완료':c.finish,'완료율':rate(c.finish,c.start),'다운로드 클릭':c.download,'다운로드율':rate(c.download,c.finish),'평균 제작 시간':data.seconds==null?'—':data.seconds+'초','재방문율':rate(data.repeat,data.visits),'새 게시물':data.posts,'오류':c.error,'제작 취소':c.cancel,'만족도':(data.rating??'—')+' / 5 · '+data.ratings+'건','현재 저장량':(data.bytes/1e6).toFixed(1)+' MB'}
    el.innerHTML='<div class="eyebrow">BETA / ADMIN</div><div class="sectionHead"><h1>운영 현황</h1><select aria-label="집계 기간">'+[1,7,28,30].map(d=>'<option value="'+d+'" '+(days===d?'selected':'')+'>최근 '+d+'일</option>').join('')+'</select></div>'+
    '<div class="kpis">'+Object.entries(cards).map(([label,val])=>'<div><span>'+label+'</span><strong>'+esc(val??0)+'</strong></div>').join('')+'</div>'+
    '<p>한국 시간 기준 · 재방문은 기간 중 이틀 이상 방문한 브라우저 비율입니다. 다운로드는 결과 화면 클릭 기준이며 기간 경계에서 비율이 달라질 수 있습니다.</p>'+
    '<h2>유입 경로</h2><p>'+Object.entries(data.sources||{}).map(([k,v])=>esc(k)+' '+v).join('　·　')+'</p>'+
    '<div class="betaScroll"><table><thead><tr>'+['날짜','방문','첨부','시작','완료','다운로드','오류'].map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+(data.daily||[]).map(x=>'<tr>'+['d','visitors','files','starts','done','downloads','errors'].map(k=>'<td>'+esc(x[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
    '<p><a target="_blank" rel="noopener" href="https://supabase.com/dashboard/project/fctmimpvutcvzlnwzqtc">Supabase 사용량 ↗</a>　<a target="_blank" rel="noopener" href="https://vercel.com/chane5/lol_mmm/analytics">Vercel 트래픽 ↗</a></p><div><p id="mailConfig">발송 설정 확인 중</p><button class="outline" data-task="mail">내 계정으로 테스트 메일 보내기</button> <output role="status"></output></div>'+
    '<div class="sectionHead"><h2>문의 · 평가 · 신고</h2><button class="outline" data-task="toggle">'+(closed?'미처리 보기':'처리 완료 보기')+'</button></div><p>전체 기간 · '+(closed?'처리 완료':'미처리')+'</p>'+
    (inbox.map(i=>'<article class="betaBox"><b>'+esc(({post:'게시물 신고',comment:'댓글 신고',feedback:'회원 평가',guest_rating:'비회원 평가',support:'문의'})[i.kind])+' · '+new Date(i.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+'</b><p>'+esc(i.contact||'')+' '+esc(i.topic||'')+' '+(i.stars?'★ '+Number(i.stars):'')+'</p><p>'+esc(i.note)+'</p>'+(i.subject?'<blockquote>'+esc(i.subject)+'</blockquote>':'')+(closed?'':'<button class="outline" data-task="resolve" data-ticket="'+esc(i.id)+'">처리 완료</button> '+(i.subject?'<button class="outline" data-task="remove" data-ticket="'+esc(i.id)+'">신고 대상 삭제</button>':''))+'</article>').join('')||'<p>접수 내역이 없습니다.</p>')+
    '<button class="outline" data-task="prev" '+(!offset?'disabled':'')+'>이전</button> <button class="outline" data-task="next" '+(inbox.length<30?'disabled':'')+'>다음</button>'
    const config=el.querySelector('#mailConfig')
    svc.delivery('diagnose',{},uid).then(({missing})=>{
     config.textContent=missing.length?'설정 확인 필요 · '+missing.join(', '):'이메일 발송 설정 완료'
    }).catch(()=>{config.textContent='발송 설정 조회 실패'})
    el.querySelector('select').onchange=e=>{days=+e.target.value;refresh()}
   }catch{if(version===request)el.textContent='관리자 전용입니다. 계정과 연결 상태를 확인해 주세요.'}
  }
  el.onclick=async e=>{
   const b=e.target.closest('[data-task]');if(!b)return
   const action=b.dataset.task
   if(action==='mail'){
    b.disabled=true
    const out=b.nextElementSibling
    out.textContent='발송 중'
    try{await svc.delivery('test',{},uid);out.textContent='발송 요청을 Gmail에서 수락했습니다.'}
    catch(err){b.disabled=false;out.textContent=err.message}
    return
   }
   if(action==='toggle'){closed=!closed;offset=0}
   else if(action==='next')offset+=30
   else if(action==='prev')offset=Math.max(0,offset-30)
   else{
    if(action==='remove'&&!confirm('신고한 게시물 또는 댓글을 삭제할까요? 게시물을 삭제하면 댓글도 삭제됩니다. 보관함 영상은 유지됩니다.'))return
    b.disabled=true
    try{await svc.beta(action,{id:b.dataset.ticket},uid);offset=0}catch(err){toast(err.message);b.disabled=false;return}
   }
   refresh()
  }
  const off=svc.watchSession(current=>{
   if(!el.isConnected||current!==uid){version++;el.replaceChildren();off()}
  })
  window.addEventListener('hashchange',off,{once:true})
  await refresh()
 }
 return {dashboard,contact,feedback,terms,track}
})()
