const cloud=globalThis.madCloud||null
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],main=$('main'),modal=$('dialog')
const esc=v=>String(v??'').replace(/[&"<>']/g,k=>'&#'+k.charCodeAt(0)+';')
function icon(k,s=19){return '<svg aria-hidden="true" viewBox="0 0 24 24" width="'+s+'" height="'+s+'" fill="'+(k==='Play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+icons[k].map(([t,a])=>'<'+t+' '+Object.entries(a).map(([n,v])=>n+'="'+v+'"').join(' ')+'/>').join('')+'</svg>'}
const btn=(op,name,ic='',cls='outline',extra='')=>`<button class="${cls}" data-op="${op}" ${extra}>${ic?icon(ic):''}${name}</button>`
const closeBtn=btn('close','','X','circle close','aria-label="닫기"')
function plans(plan='basic'){
 const rows=[
  ["보관함 저장 한도","10개","30개"],
  ["제작 가능 횟수","10회","100회"],
  ["자동 편집",true,true],
  ["Outplayed 연동",true,true],
  ["요금제 변경 시 영상 유지",true,true],
  ["한도 도달 후 추가 저장",false,false],
  ["횟수 소진 후 재선택","—",true],
  ["자동 갱신",false,false],
  ["체험 중 실제 결제",false,false]
 ]
 const cell=value=>typeof value==='boolean'
  ?'<td class="'+(value?'yes':'no')+'">'+(value?'O':'X')+'</td>'
  :'<td>'+value+'</td>'
 return `<fieldset class="plans"><legend>요금제 선택</legend>
 ${['basic','pro'].map((p,i)=>`<label><input type="radio" name="plan" value="${p}" ${p===plan?'checked':''}><b>${i?'Pro · $2':'Basic · $0'}</b></label>`).join('')}
 </fieldset>
 <table class="plan-compare">
 <thead><tr><th scope="col">비교 항목</th><th scope="col">Basic</th><th scope="col">Pro</th></tr></thead>
 <tbody>${rows.map(([label,basic,pro])=>'<tr><th scope="row">'+label+'</th>'+cell(basic)+cell(pro)+'</tr>').join('')}</tbody>
 </table>`
}
let user=null,videos=[],file=null,objectURL='',page='home',rendered=null,pending=null,busy=false,tm
const clock=n=>[Math.floor(n/60),Math.floor(n%60)].map(x=>String(x).padStart(2,'0')).join(':')

function toast(msg){clearTimeout(tm);$('#toast').textContent=msg;$('#toast').classList.add('on');tm=setTimeout(()=>$('#toast').classList.remove('on'),3800)}
function dialog(content,cls=''){modal.className=cls;modal.innerHTML=closeBtn+content;if(!modal.open)modal.showModal()}
function closeDialog(){modal.close();modal.innerHTML=''}
modal.addEventListener('cancel',e=>{if(outplayed.isProcessing())return e.preventDefault();modal.innerHTML='';pending=null})
modal.addEventListener('click',e=>{if(e.target===modal&&!outplayed.isProcessing()){let b=modal.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom){closeDialog();pending=null}}})
async function api(path,method='GET',data){
 if(cloud)return cloud.api(path,method,data,user?.id)
 if(location.protocol==='file:')throw Error('계정과 보관함은 Start.cmd로 실행해 주세요.');const raw=data instanceof Blob
 const res=await fetch('/api/'+path,{method,headers:{'X-Studio':'1',...(raw?{}:{'Content-Type':'application/json'})},body:raw?data:JSON.stringify(data)})
 const out=await res.json()
 if(!res.ok){if(res.status===401&&user){user=null;account()};throw Error(out.error)}
 return out
}
function account(){
 outplayed.init().catch(()=>{})
 $('.account').innerHTML=user?btn('profile',esc(user.name),'User','profile'):btn('login','로그인','','login')+btn('signup','회원가입','','sign')
}
function auth(create=false){
 dialog(`<div class="auth"><img src="./logo.svg" width="44" alt=""><h2>${create?'회원가입':'로그인'}</h2><p>나만의 매드무비를 보관하고 감상하세요.</p>
 <form id="auth">${create?'<label>닉네임<input autocomplete="nickname" maxlength="24" name="name" placeholder="사용할 닉네임" required></label>':''}
 <label>이메일<input type="email" name="email" autocomplete="email" placeholder="name@example.com" required></label>
 <label>비밀번호<div class="password"><input type="password" name="password" autocomplete="${create?'new-password':'current-password'}" placeholder="8자 이상 입력" minlength="8" maxlength="128" required>${btn('eye','','Eye','eye','type="button" aria-label="비밀번호 표시"')}</div></label>
 ${create?plans():""}<div class="error"></div><button class="primary wide">${create?'회원가입':'로그인'}</button></form>
 <div class="switch">${create?'이미 계정이 있나요?':'처음 오셨나요?'} ${btn(create?'login':'signup',create?'로그인':'회원가입','','text')}</div></div>`)
 $('#auth').onsubmit=async e=>{
  e.preventDefault();let b=e.currentTarget.querySelector('.primary');b.disabled=true
  try{const signed=await api(create?'signup':'login','POST',Object.fromEntries(new FormData(e.target)))
   if(signed.verify){
    pending=null
    dialog('<div class="pad"><h2>이메일을 확인해 주세요</h2><p>받은 메일에서 가입을 확인한 뒤 로그인하세요. 이미 가입한 경우 바로 로그인할 수 있어요.</p>'+btn('login','로그인','','primary wide')+'</div>')
    return
   }
   user=signed;account();closeDialog();toast(create?'가입이 완료됐어요.':'로그인했어요.');let cb=pending;pending=null;if(cb)await cb();else if(page==='library')await library();else if(page==='posts')posts()}
  catch(err){if($('.error'))$('.error').textContent=err.message;else toast(err.message)}finally{b.disabled=false}
 }
}
const recorderFile='MadMovieRecorder-0_1_0-x64.zip'
function recorderInfo(){
 dialog(`<div class="pad rec-info">
 <div class="eyebrow"><i></i> WINDOWS 11 · x64</div>
 <h2>자동 녹화 앱 <small>베타 0.1</small></h2>
 <p>롤 게임 창이 열리면 녹화를 시작하고 창이 닫히면 MP4로 저장해요. 마이크와 바탕화면은 녹화하지 않아요.</p>
 <ol><li>압축을 풀고 <b>MadMovieRecorder.exe</b>를 실행하세요.</li>
 <li><b>3초 녹화 테스트</b>로 화면을 확인하고 <b>자동 녹화 켜기</b>를 선택하세요.</li>
 <li>게임 종료 후 <b>예</b>를 누르고 열린 폴더의 MP4를 편집기에 끌어다 놓으세요.</li></ol>
 <a class="primary wide" href="./${recorderFile}" download>${icon('Download')} Windows용 ZIP 다운로드</a>
 <p class="release-note">코드 서명 전인 테스트 버전이라 Windows에서 게시자 확인 경고가 뜰 수 있어요. 실제 게임 녹화는 검증 중이에요. 먼저 연습 모드에서 화면과 소리를 확인하세요.</p>
 <a class="subtle" href="https://github.com/Git-chan-star/lol_mmm/tree/main/recorder" rel="noopener noreferrer" target="_blank">소스 코드와 사용 안내 ${icon('ChevronRight',16)}</a></div>`,'recorder')
}
// Keep the local Akali background visible until the next still is ready.
if(globalThis.customElements)customElements.define('champion-gallery',class extends HTMLElement{
 connectedCallback(){
  this.motion=matchMedia('(prefers-reduced-motion: reduce)')
  this.motion.addEventListener('change',this.restart)
  document.addEventListener('visibilitychange',this.restart)
  this.restart()
 }
 disconnectedCallback(){
  clearInterval(this.timer)
  this.motion.removeEventListener('change',this.restart)
  document.removeEventListener('visibilitychange',this.restart)
 }
 restart=()=>{
  clearInterval(this.timer)
  if(document.hidden||this.motion.matches)return
  const order=['Zed','Irelia','Yone','Kayn',null]
  let index=(order.indexOf(this.firstElementChild?.dataset.champion)+1)%order.length
  const prepare=()=>{
   const id=order[index]
   if(!id)return null
   const img=new Image()
   img.alt=''
   img.dataset.champion=id
   img.fetchPriority='low'
   img.src='./art/'+id+'.webp'
   return img
  }
  let next=prepare()
  this.timer=setInterval(()=>{
   if(!next)this.replaceChildren()
   else if(next.complete&&next.naturalWidth)this.replaceChildren(next)
   index=(index+1)%order.length
   next=prepare()
  },8000)
 }
})

function home(){
 main.innerHTML=`<section class="hero"><champion-gallery aria-hidden="true"></champion-gallery><div class="wrap splash">
 <div class="eyebrow"><i></i> Mad Movie Maker</div>
 <h1>화려한 플레이,<br><em>나만의 매드무비</em></h1>
 <p>플레이 영상 하나로 명장면 선택부터 편집, 썸네일까지.</p>
 <div class="row actions">${btn('make','매드무비 제작','Upload','primary')}${outLink()}</div>
 <div class="out-hero">${outEntry()}</div>
 </div></section>
 <section class="wrap how"><h2>매드무비 만드는 법</h2><div class="steps">${[['FolderOpen','롤 녹화 폴더 연결','Outplayed를 연결하거나 영상을 직접 선택하세요.'],['WandSparkles','명장면 자동 편집','간편하게 나만의 화려한 플레이가 담긴 매드무비를 생성하세요.'],['Download','저장과 다운로드','완성된 영상과 썸네일을 보관하세요.']].map(([ic,t,d])=>'<div>'+icon(ic,27)+'<h3>'+t+'</h3><p>'+d+'</p></div>').join('')}</div></section>`
}
function guide(){
 main.innerHTML=`<section class="wrap page guide"><div class="eyebrow"><i></i> GUIDE</div><h1>이용 가이드</h1>
 
 ${[['어떤 파일을 불러올 수 있나요?','PC에서 녹화한 MP4 또는 WebM 중 브라우저에서 재생할 수 있는 영상을 선택하세요. 용량은 8GB까지 지원합니다. 롤 리플레이(.rofl)는 미리 동영상으로 녹화해야 합니다.'],
 ['롤을 자동으로 녹화하려면 어떻게 하나요?','Outplayed를 설치한 후 Settings → Games → League of Legends에서 Full Match를 켜세요. Outplayed와 이 탭을 열어 두고 롤 전용 녹화 폴더를 연결하세요. 지원되는 브라우저에서 폴더 연결을 기억하며 다시 접속하면 새 파일을 확인합니다.'],
 ['게임이 끝나면 어떻게 되나요?','새 영상의 크기와 수정 시간이 20초 이상 유지되고 영상 끝을 읽을 수 있으면 제작 여부를 물어봐요. 탭이 백그라운드에 있으면 늦어질 수 있어요. 예를 누르면 단일 킬을 포함해 중요도가 높은 교전 최대 10개를 골라 최대 90초 분량의 구간을 편집해요. 해당 장면이 없으면 직접 고를 수 있어요. 아니요, 원본 삭제를 누르면 선택된 PC 파일 한 개가 지워져요. Outplayed에서도 재생이 안 될 수 있고 복구는 보장되지 않아요. 닫거나 원본 보관을 누르면 유지돼요.'],
 ['녹화 폴더에 이미 있는 영상은요?','연결 전의 파일은 자동 질문이나 삭제 대상이 아니에요. 폴더 연결 창의 최근 녹화에서 직접 선택해 제작할 수 있어요. 롤 전용 폴더에서 MP4와 WebM을 확인하며 폴더를 연결 해제해도 원본은 유지됩니다.'],
 ['명장면은 어떻게 찾나요?','우측 상단의 본인 킬·데스·어시스트와 하단 체력 바가 보이는 16:9 플레이 영상을 권장해요. 연속 처치, 적 체력 변화, 인원 차이, 생존, 백도어 후보를 점수로 비교해요. 화면으로 추정한 값에는 오차가 있어요. 경기 타임라인 JSON을 추가하면 처치별 피해와 승리 기록을 활용해요. 챔피언과 스킨을 선택하면 Riot Data Dragon에서 일러스트를 불러와요.'],
 ['영상 편집과 음악은 어떻게 설정하나요?','한 가지 편집 스타일로 자동 제작해요. 길이와 해상도를 선택하세요. 음원을 추가하면 배경음악을 섞습니다. 사용 권한이 있는 파일을 선택해 주세요. 내보내기 중에는 이 탭을 화면에 유지하세요.'],
 ['영상을 어디에 저장하나요?',cloud?'파일을 열면 브라우저에서 편집합니다. 보관함에 저장을 누르면 영상과 썸네일을 Supabase 비공개 저장소에 전송합니다. 파일당 최대 50MB까지 저장할 수 있습니다. 큰 파일은 PC에 내려받으세요.':'파일을 열면 이 브라우저에서 편집합니다. 로그인 후 보관함 저장을 누른 영상만 이 PC의 서버에 전송됩니다. 원본과 완성본은 각각 저장할 수 있으며 직접 삭제할 때까지 유지됩니다.'],
 ['영상과 사진을 받으려면 가입해야 하나요?','회원가입 없이도 편집과 다운로드가 가능합니다. 계정은 영상 보관함을 이용할 때 필요합니다.']].map(([t,d],i)=>`<details ${!i?'open':''}><summary>${t}${icon('ChevronDown')}</summary><p>${d}</p></details>`).join('')}<div class="row wrapbtn">${btn('make','매드무비 제작','Upload','primary')}${outLink('outline')}${outEntry()}</div><div class="legacy-rec">${btn('recorder','자체 녹화 앱 베타 안내','','subtle')}</div></section>`
}
function empty(ic,t,d,buttons){return `<div class="empty">${icon(ic,42)}<h2>${t}</h2><p>${d}</p><div class="row">${buttons}</div></div>`}
async function library(){
 main.innerHTML=`<section class="wrap page"><div class="eyebrow"><i></i> MY LIBRARY</div><div class="sectionHead"><h1>내 보관함</h1>${user?btn('make','영상 추가','Plus','primary'):''}</div><div id="collection">불러오는 중…</div></section>`
 const body=$('#collection')
 if(!user){body.innerHTML=empty('Lock','내 영상을 한곳에','로그인하면 저장한 영상과 썸네일을 다시 볼 수 있어요.',btn('login','로그인','','primary')+btn('signup','회원가입'));return}
 let rows
 try{rows=await api('videos')}catch(e){if(body.isConnected)body.innerHTML=empty('Info','목록을 불러오지 못했어요',esc(e.message),btn('retry','다시 시도','RefreshCw','primary'));return}
 if(!body.isConnected)return
 videos=rows
 const usage=document.createElement('div')
 usage.className='usage row'
 usage.innerHTML='<b>'+ (user.plan==='pro'?'Pro':'Basic')+' · '+rows.filter(v=>v.kind==='edit').length+' / '+(user.plan==='pro'?30:10)+'</b>'+btn('plan','요금제 변경','','subtle')
 body.before(usage)
 if(!videos.length){body.innerHTML=empty('FolderOpen','아직 저장된 영상이 없어요','첫 플레이 영상을 불러와 매드무비를 만들어 보세요.',btn('make','영상 불러오기','Upload','primary'));return}
 body.innerHTML='<div class="sectionHead filters"><div class="row">'+['전체','매드무비','원본'].map((t,i)=>btn('filter',t,'',i?'pill':'pill active','data-i="'+i+'"')).join('')+'</div><input type="search" id="search" placeholder="제목, 챔피언 검색" aria-label="영상 검색"></div><div class="list"></div>'
 $('#search').oninput=drawList;drawList()
}
function drawList(){
 const s=$('#search').value.trim().toLowerCase(),kind=['','edit','original'][$('.filters .active').dataset.i]
 $('.list').innerHTML=videos.filter(v=>(!kind||v.kind===kind)&&(v.title+' '+v.champ).toLowerCase().includes(s)).map(v=>`<article><button class="poster" data-op="watch" data-id="${v.id}">${v.cover?'<img loading="lazy" src="'+esc(v.poster||('/api/videos/'+v.id+'/poster'))+'" alt="">':icon('Film',38)}<span>${clock(v.seconds)}</span></button><div class="sectionHead"><button class="filename" data-op="watch" data-id="${v.id}">${esc(v.title)}</button>${btn('watch','','Ellipsis','circle','aria-label="영상 관리" data-id="'+v.id+'"')}</div><p>${v.kind==='edit'?'매드무비':'원본'} · ${new Date(v.created).toLocaleDateString(document.documentElement.lang)} · ${(v.size/1048576).toFixed(1)} MB</p></article>`).join('')||'<p>조건에 맞는 영상이 없어요.</p>'
}
async function watch(id){
 const v=videos.find(v=>v.id===id),src=cloud?await cloud.url(v):'/api/videos/'+id,tag='data-id="'+id+'"'
 const [videoLink,posterLink]=cloud?await Promise.all([cloud.url(v,false,true),v.cover?cloud.url(v,true,true):'']):[src+'?download',src+'/poster']
 if(cloud&&(!user||user.id!==v.user_id||page!=='library'))return
 dialog(`<video controls autoplay playsinline src="${esc(src)}"></video><div class="pad"><h2 translate="no">${esc(v.title)}</h2><p>${esc(v.champ)} ${esc(v.style)} · ${clock(v.seconds)}</p>
 <div class="row wrapbtn"><a href="${esc(videoLink)}" download="${esc(v.title)}.${v.format}" class="primary">${icon('Download')} 영상</a>${v.cover?'<a href="'+esc(posterLink)+'" download="cover.jpg" class="outline">썸네일</a>':''}
 ${btn('reedit','편집','Scissors','outline',tag)}${btn('rename','','SquarePen','circle',tag+' aria-label="이름 변경"')}${btn('delete','','Trash2','circle danger',tag+' aria-label="삭제"')}</div></div>`,'large')
}
async function op(a,b){
 if(a.startsWith('out-'))return outplayed.handle(a,b)
 const i=Number(b.dataset.i),id=b.dataset.id
 switch(a){
 case 'close':closeDialog();pending=null;break
 case 'login':case 'signup':auth(a==='signup');break
 case 'eye':{let e=$('.password input');e.type=e.type==='text'?'password':'text';b.innerHTML=icon(e.type==='text'?'EyeOff':'Eye');break}
 case 'profile':{
 const left=await api('pack','POST',{}).catch(()=>null)
 dialog(`<div class="pad"><h2 translate="no">${esc(user.name)}</h2><p>${esc(user.email)}</p><p><b>${user.plan==='pro'?'Pro · 30':'Basic · 10'}</b> <span>보관함 저장 한도</span></p>${left==null?'':'<p><span>남은 제작 횟수</span> · '+left+' / '+(user.plan==='pro'?100:10)+'</p>'}${btn('plan','요금제 변경','','primary wide')}${btn('logout','로그아웃','LogOut','outline wide')}</div>`);break
 }
 case 'plan':
  dialog('<div class="pad"><h2>요금제 변경</h2>'+plans(user.plan)+btn('applyPlan','변경하기','','primary wide')+'</div>');break
 case 'applyPlan':{
  b.disabled=true
  try{
   user=await api('plan','POST',{plan:$('input[name=plan]:checked').value})
   if(user.plan==='pro')await api('pack','POST',{renew:true})
   account();closeDialog();toast('요금제를 변경했어요.')
   if(page==='library')await library()
  }finally{b.disabled=false}
  break
 }
 case 'logout':if(busy){toast('작업이 끝난 뒤 로그아웃하세요.');return}if(sourceId&&page==='make'){resetMedia();maker()} await api('logout','POST',{});closeDialog();user=null;videos=[];account();if(page==='library')library();if(page==='posts')posts();toast('로그아웃했어요.');break
 case 'make':location.hash='make';break
 case 'recorder':recorderInfo();break
 case 'privacy':if(cloud){dialog('<div class="pad"><h2>개인정보 안내</h2><p>Outplayed 폴더를 연결하면 이 브라우저에 폴더 접근 정보와 처리한 파일 경로를 기억합니다. 폴더 연결 화면에서 해제할 수 있어요. 원본 삭제를 명시적으로 선택할 때만 PC 파일을 지웁니다.</p><p>회원 인증과 닉네임 관리는 Supabase Auth를 사용합니다. 공용 PC에서는 사용 후 로그아웃해 주세요.</p><p>보관함에 저장하면 영상과 썸네일을 Supabase에 업로드해요. 이메일 전송을 선택하면 완성본을 임시로 업로드하고 Resend로 24시간 링크를 보내요. 보관함에서 삭제하면 클라우드 파일과 목록이 삭제됩니다. 다운로드한 파일은 유지됩니다.</p><p>챔피언 목록과 일러스트는 Riot Data Dragon에서 받습니다. 영상이나 닉네임은 Riot에 전송하지 않습니다.</p><p>Vercel Web Analytics로 방문자 수와 페이지 조회수를 집계합니다. 이메일, 닉네임, 영상 파일은 방문 통계에 포함하지 않습니다.</p></div>');break}dialog('<div class="pad"><h2>개인정보 안내</h2><p>이 PC의 서버에 이메일, 닉네임, 해시 처리한 비밀번호를 저장합니다. 로그인 쿠키의 유효기간은 7일입니다.</p><p>보관함에 저장한 영상은 로그인한 계정에서만 열 수 있습니다. 보관함에서 삭제하면 이 서버의 영상과 썸네일도 삭제됩니다. 별도로 다운로드한 파일은 유지됩니다.</p></div>');break
 case 'filter':$('.filters .active').classList.remove('active');b.classList.add('active');drawList();break
 case 'watch':await watch(id);break
 case 'retry':await library();break
 case 'delete':dialog('<div class="pad"><h2>영상을 삭제할까요?</h2><p>보관함의 영상과 썸네일을 복구할 수 없어요.</p><div class="row">'+btn('close','취소')+btn('erase','삭제','Trash2','red','data-id="'+id+'"')+'</div></div>');break
 case 'erase':await api('videos/'+id,'DELETE');closeDialog();await library();toast('영상이 삭제됐어요.');break
 case 'rename':dialog('<div class="pad"><h2>제목 변경</h2><input id="rename" maxlength="80" value="'+esc(videos.find(v=>v.id===id).title)+'">'+btn('change','저장','','primary wide','data-id="'+id+'"')+'</div>');break
 case 'change':await api('videos/'+id,'PATCH',{title:$('#rename').value});closeDialog();await library();break
 case 'reedit':{let v=videos.find(v=>v.id===id);closeDialog();location.hash='make';incoming=v;break}
 default:await editOp(a,b)
 }
}
let incoming=null
function route(){
 let next=location.hash.slice(1)||'home';if(!['home','make','guide','library','posts'].includes(next))next='home'
 if(busy||outplayed.isProcessing()&&modal.open){history.replaceState(null,'','#'+page);toast('작업을 먼저 완료하거나 취소해 주세요.');return}
 if(page==='make'&&file&&!confirm(studioText('편집 화면을 나가면 저장하지 않은 작업이 사라져요. 이동할까요?'))){history.replaceState(null,'','#make');return}
 if(page==='make'&&file)resetMedia()
 page=next;closeDialog();window.scrollTo(0,0)
 $$('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+page))
 if(page==='make'){maker();if(incoming){let v=incoming;incoming=null;openMedia(null,v).catch(e=>toast(e.message))}}
 else if(page==='guide')guide()
 else if(page==='posts')posts()
 else if(page==='library')library().catch(e=>toast(e.message))
 else home()
 outplayed.update()
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-op]');if(b&&!b.disabled)op(b.dataset.op,b).catch(err=>toast(err.message))})
window.onhashchange=route
window.onbeforeunload=e=>{if(busy){e.preventDefault();e.returnValue=''}}
if(cloud)window.addEventListener('storage',e=>{if(e.key?.startsWith('sb-')&&e.key.endsWith('-auth-token')&&!busy){api('me').then(u=>{if(u?.id===user?.id&&u?.plan!==user?.plan){user=u;account();if(page==='library')library()}else if(u?.id!==user?.id){user=u;videos=[];closeDialog();account();if(page==='library')library();if(page==='posts')posts();if(sourceId){resetMedia();maker()}}}).catch(()=>{})}})
if(location.protocol==='file:'){account();route();toast('계정과 보관함은 Start.cmd로 실행해 주세요.')}else api('me').then(u=>user=u).catch(()=>toast('서버 연결을 확인해 주세요.')).finally(()=>{account();route()})

// Sample a short pointer path. Paint only text backgrounds, never an overlay.
if(window.matchMedia){
 const motion=window.matchMedia('(prefers-reduced-motion:no-preference) and (forced-colors:none)')
 const ink=new Map()
 let frame=0
 function paintLetters(now){
  frame=0
  for(const [el,path] of ink){
   while(path.length&&now-path[0].time>=1000)path.shift()
   if(!motion.matches||!el.isConnected||!path.length){
    el.style.removeProperty('--ink-trail')
    ink.delete(el)
    continue
   }
   const bands=path.map(({x,y,time,dx,dy,r})=>{
    const t=Math.max(0,(now-time)/1000),fade=(1-t)**2
    const cx=Math.round(x+dx*t),cy=Math.round(y+dy*t+Math.sin(5*t)*r*.12)
    const size=Math.round(r*(1-.48*t))
    const alpha=Math.round(255*fade).toString(16).padStart(2,'0')
    return 'radial-gradient(ellipse '+size+'px '+Math.round(size*.76)+'px at '+cx+'px '+cy+'px,#faffff'+alpha+',#52edff'+alpha+' 15%,#255ada'+alpha+' 37%,#ff8360'+alpha+' 58%,#fff6dd'+alpha+' 66%,transparent 100%)'
   })
   el.style.setProperty('--ink-trail',bands.reverse().join(','))
  }
  if(ink.size)frame=requestAnimationFrame(paintLetters)
 }
 document.addEventListener('pointermove',e=>{
  if(!motion.matches||e.pointerType==='touch')return
  const el=e.target.closest('.splash h1 em,.splash h1,.page h1,.how h2,.steps h3,.guide h2,nav a,.logo span,.logo b')
  if(!el)return
  const rect=el.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top
  const time=performance.now(),path=ink.get(el)||[],last=path.at(-1)
  const r=Math.max(21,parseFloat(getComputedStyle(el).fontSize)*1.05)
  const linked=last&&time-last.time<95
  const dx=linked?x-last.x:0,dy=linked?y-last.y:0
  if(linked&&Math.hypot(dx,dy)<3)return
  const count=Math.min(6,Math.max(1,Math.ceil(Math.hypot(dx,dy)/(r*.44))))
  for(let i=count-1;i>=0;i--)path.push({x:x-dx*i/count,y:y-dy*i/count,time,dx:dx/count,dy:dy/count,r})
  ink.set(el,path.slice(-12))
  if(!frame)frame=requestAnimationFrame(paintLetters)
 },{passive:true})
}
