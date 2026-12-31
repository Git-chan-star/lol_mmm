function posts(){
 main.innerHTML=`<section class="wrap page board"><div class="eyebrow"><i></i> COMMUNITY</div><div class="sectionHead"><h1>게시물</h1></div><div id="feed"></div></section>`
 const root=$('#feed'),uid=user?.id
 if(!uid){
  root.innerHTML=empty('Lock','회원 전용 게시물','로그인하고 다른 회원의 매드무비를 감상하세요.',btn('login','로그인','','primary')+btn('signup','회원가입'))
  return
 }
 if(!cloud){root.textContent='게시물은 온라인 서비스에서 이용할 수 있어요.';return}
 const active=()=>root.isConnected&&user?.id===uid
 const call=(action,args)=>cloud.board(uid,action,args)
 const fail=e=>{if(active())toast(e.message)}
 root.innerHTML=`<div class="sectionHead"><select aria-label="게시물 정렬"><option value="new">최신순</option><option value="likes">좋아요순</option><option value="views">조회수순</option></select><button class="primary">${icon('Plus')} 게시물 작성</button></div><div class="list"></div><div class="row pager"><button class="outline">이전</button><button class="outline">다음</button></div>`
 const sort=$('#feed select'),list=$('#feed .list'),[prev,next]=$$('#feed .pager button')
 let pageIndex=0,request=0
 const date=t=>new Date(t).toLocaleDateString(document.documentElement.lang)
 const stats=p=>`<span>조회수</span> ${p.views} · <span>좋아요</span> ${p.likes} · <span>댓글</span> ${p.replies}`
 async function load(index=0){
  const seq=++request
  prev.disabled=next.disabled=true
  try{
   const rows=await call('feed',{ordering:sort.value,skip_rows:index*24})
   if(!active()||seq!==request)return
   if(!rows.length&&index)return load(index-1)
   pageIndex=index
   prev.hidden=!index;next.hidden=rows.length<24
   list.innerHTML=rows.length?'':'<p>아직 게시물이 없어요.</p>'
   for(const p of rows){
    const card=document.createElement('article')
    card.innerHTML=`<button class="poster" aria-label="영상 보기">${p.poster?'<img loading="lazy" src="'+esc(p.poster)+'" alt="">':icon('Film',38)}<span>${clock(p.seconds)}</span></button>
    <button class="filename" translate="no">${esc(p.title)}</button>
    <p translate="no">${esc(p.author)} · ${date(p.created)}</p><p class="postStats">${stats(p)}</p>`
    for(const b of card.querySelectorAll('button'))b.onclick=()=>openPost(p,card).catch(fail)
    list.append(card)
   }
   return rows
  }catch(e){fail(e)}finally{if(seq===request)prev.disabled=next.disabled=false}
 }
 sort.onchange=()=>load()
 prev.onclick=()=>load(pageIndex-1);next.onclick=()=>load(pageIndex+1)
 $('#feed .primary').onclick=async()=>{
  try{
   const movies=(await api('videos')).filter(v=>v.kind==='edit')
   if(!active()||modal.open)return
   if(!movies.length){toast('먼저 매드무비를 보관함에 저장하세요.');return}
   dialog(`<form class="pad publish"><h2>게시물 작성</h2>
    <label>보관함 매드무비<select required name="video"><option value="">영상 선택</option>${movies.map(v=>'<option translate="no" value="'+esc(v.id)+'">'+esc(v.title)+' · '+clock(v.seconds)+' · '+date(v.created)+'</option>').join('')}</select></label>
    <label>제목<input required maxlength="80" name="heading"></label>
    <label>내용 (선택)<textarea name="body" rows="3"></textarea></label><output>0 / 100</output>
    <p>게시하면 로그인한 회원이 볼 수 있어요.</p><label><input type="checkbox" required> <span>영상과 음악을 공유할 권리가 있으며 타인의 개인정보를 확인했습니다.</span></label><button class="primary wide">게시하기</button></form>`)
   const form=$('.publish'),body=form.elements.body
   body.oninput=()=>{body.value=[...body.value].slice(0,100).join('');form.querySelector('output').textContent=[...body.value].length+' / 100'}
   form.onsubmit=async e=>{
    e.preventDefault()
    const heading=form.elements.heading.value.trim(),b=form.querySelector('button')
    if(!heading)return toast('제목을 입력하세요.')
    b.disabled=true
    try{
     await call('publish',{item:form.elements.video.value,heading,message:body.value.trim()})
     if(form.isConnected)closeDialog()
     if(active()){sort.value='new';load()}
    }catch(err){fail(err)}finally{b.disabled=false}
   }
  }catch(e){fail(e)}
 }
 async function openPost(p,card){
  const src=await cloud.sharedURL(uid,p)
  if(!active()||modal.open||!card.isConnected)return
  dialog(`<div class="pad postDetail"><h2 translate="no">${esc(p.title)}</h2>
   <p translate="no">${esc(p.author)} · ${date(p.created)}</p>
   <video controls playsinline preload="metadata" src="${esc(src)}"></video>
   <div class="copy" translate="no">${esc(p.body)}</div>
   <div class="sectionHead"><div class="postStats"></div><button class="outline react"></button></div>
   <button class="text flag">게시물 신고</button><form class="row"><input maxlength="500" required placeholder="댓글을 입력하세요" aria-label="댓글"><button class="primary">등록</button></form>
   <div class="replies" aria-live="polite"></div></div>`,'large')
  const panel=$('.postDetail'),react=$('.react'),item=p.id,form=panel.querySelector('form')
  panel.querySelector('.flag').onclick=()=>Beta.contact('post',item)
  function update(){
   panel.querySelector('.postStats').innerHTML=card.querySelector('.postStats').innerHTML=stats(p)
   react.textContent=studioText(p.mine?'게시 취소':p.liked?'♥ 좋아요 취소':'♡ 좋아요')
   react.classList.toggle('liked',p.liked)
  }
  update()
  panel.querySelector('video').onplaying=async function(){
   this.onplaying=null
   try{await call('view',{item});if(!active())return
    const rows=await load(pageIndex)||[]
    const current=rows.find(v=>v.id===item)
    if(current){p.views=current.views;update()}
   }catch(e){fail(e)}
  }
  react.onclick=async()=>{
   if(p.mine&&!confirm(studioText('게시물과 댓글을 삭제할까요? 보관함 영상은 유지돼요.')))return
   react.disabled=true
   try{
    await call(p.mine?'withdraw':p.liked?'unlike':'like',{item})
    if(p.mine){if(panel.isConnected)closeDialog()}
    else{p.liked=!p.liked;p.likes+=p.liked?1:-1;update()}
    if(active())load(pageIndex)
   }catch(e){fail(e)}finally{react.disabled=false}
  }
  let version=0
  async function comments(){
   const ticket=++version,rows=await call('comments',{item})
   if(ticket!==version||!panel.isConnected)return
   p.replies=rows.length;update()
   panel.querySelector('.replies').innerHTML=rows.map(c=>`<div translate="no"><b>${esc(c.author)}</b> · ${date(c.created)}<div class="copy">${esc(c.content)}</div><button class="text" data-report="${esc(c.id)}">댓글 신고</button></div>`).join('')||'<p>첫 댓글을 남겨보세요.</p>'
  }
  panel.querySelector('.replies').onclick=e=>{if(e.target.dataset.report)Beta.contact('comment',e.target.dataset.report)}
  form.onsubmit=async e=>{
   e.preventDefault()
   const input=form.querySelector('input'),message=input.value.trim(),b=form.querySelector('button')
   if(!message)return
   b.disabled=true
   try{await call('comment',{item,message});input.value='';await comments();if(active())load(pageIndex)}
   catch(err){fail(err)}finally{b.disabled=false}
  }
  await comments()
 }
 load()
}
