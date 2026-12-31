import {createClient} from '@supabase/supabase-js'
import {inject} from '@vercel/analytics'

// Public project identifiers only. PostgreSQL + Storage policies enforce ownership.
const project='https://fctmimpvutcvzlnwzqtc.supabase.co'
const publishable='sb_publishable_bG4xKWnUurbLt7GzecMoyQ_GZHyZVAU'
const client=createClient(project,publishable)
const bucket='mad-library', files=client.storage.from(bucket), limit=50000000
const table=()=>client.from('mad_videos')
const profile=u=>u?{id:u.id,plan:'basic',email:u.email,name:String(u.user_metadata?.name||u.email.split('@')[0]).slice(0,24)}:null
function check(res,fallback='보관함에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'){
 if(res.error){
  const message={
   invalid_credentials:'이메일 또는 비밀번호를 확인해 주세요.',
   email_not_confirmed:'메일에서 가입을 확인한 뒤 다시 로그인해 주세요.',
   email_address_not_authorized:'현재 초대된 테스트 이메일만 인증할 수 있어요. 관리자에게 문의해 주세요.',
   user_already_exists:'등록된 이메일이에요. 로그인해 주세요.',
   weak_password:'더 안전한 비밀번호를 입력해 주세요.',
   over_email_send_rate_limit:'인증 메일 발송 한도를 초과했어요. 잠시 후 다시 시도해 주세요.',
   over_request_rate_limit:'요청이 많아요. 잠시 후 다시 시도해 주세요.',
   email_address_invalid:'사용할 수 있는 이메일 주소인지 확인해 주세요.'
  }[res.error.code]
  throw Error(message||fallback)
 }
 return res.data
}
async function session(expected){
 const s=check(await client.auth.getSession()).session
 if(!s||s.user.id!==expected)throw Error('로그인 상태가 변경됐어요. 새로고침 후 다시 시도해 주세요.')
 return s
}
const key=(v,cover=false)=>v.user_id+'/'+v.id+'.'+(cover?'jpg':v.format)
async function api(path,method,data,expected){
 if(path==='me'){
  const s=check(await client.auth.getSession()).session
  if(!s)return null
  return profile(check(await client.auth.getUser(),'다시 로그인해 주세요.').user)
 }
 if(path==='signup'||path==='login'){
  const address={email:data.email.trim(),password:data.password}
  if(path==='signup'&&!data.name?.trim())throw Error('닉네임을 입력해 주세요.')
  const response=path==='signup'
   ?await client.auth.signUp({...address,options:{data:{name:data.name.trim(),plan:'basic'},emailRedirectTo:'https://lolmmm.vercel.app/'}})
   :await client.auth.signInWithPassword(address)
  const signed=check(response,'인증하지 못했어요. 이메일과 비밀번호를 확인해 주세요.')
  return signed.session?profile(signed.user):{verify:true}
 }
 if(path==='logout'){check(await client.auth.signOut({scope:'local'}),'로그아웃에 실패했어요.');return true}
 await session(expected)
 if(path==='pack'&&method==='POST')return check(await client.rpc('demo_pack',{job_id:data.job||null,renew:data.renew===true}))
 if(path==='videos'&&method==='GET'){
  const rows=check(await table().select('*').eq('user_id',expected).order('created',{ascending:false}))
  if(!rows.length)return []
  const signed=await files.createSignedUrls(rows.map(r=>key(r,true)),1800)
  const urls=new Map((signed.data||[]).map(o=>[o.path,o.signedUrl]))
  return rows.map(v=>({...v,cover:!!urls.get(key(v,true)),poster:urls.get(key(v,true))}))
 }
 const id=path.split('/')[1]
 if(!id)throw Error('잘못된 영상입니다.')
 if(method==='PATCH'){
  const title=data.title.trim()
  if(!title||title.length>80)throw Error('제목을 1~80자로 입력해 주세요.')
  check(await table().update({title}).eq('id',id).eq('user_id',expected).select('id').single())
  return true
 }
 if(method==='DELETE'){
  const v=check(await table().select('id,format,user_id').eq('id',id).eq('user_id',expected).single())
  check(await files.remove([key(v),key(v,true)]),'파일 삭제를 마치지 못했어요. 다시 시도해 주세요.')
  check(await table().delete().eq('id',id).eq('user_id',expected))
  return true
 }
 throw Error('지원하지 않는 요청이에요.')
}
async function url(v,cover=false,download=false){
 await session(v.user_id)
 const opts=download?{download:cover?'cover.jpg':'mad-movie.'+v.format}:{}
 return check(await files.createSignedUrl(key(v,cover),download?120:3600,opts),'파일을 열지 못했어요. 다시 시도해 주세요.').signedUrl
}
function upload(path,body,mime,s,onProgress,signal){
 return new Promise((ok,no)=>{
  const x=new XMLHttpRequest()
  x.open('POST',project+'/storage/v1/object/'+bucket+'/'+path)
  x.setRequestHeader('apikey',publishable)
  x.setRequestHeader('Authorization','Bearer '+s.access_token)
  x.setRequestHeader('Content-Type',mime)
  x.setRequestHeader('x-upsert','false')
  x.timeout=300000
  x.upload.onprogress=e=>onProgress(e.loaded/body.size)
  x.onload=()=>x.status>=200&&x.status<300?ok():no(Error('파일을 저장하지 못했어요. 용량과 로그인 상태를 확인해 주세요.'))
  x.onerror=x.ontimeout=()=>no(Error('전송에 실패했어요. 연결을 확인해 주세요.'))
  x.onabort=()=>no(Error('저장을 취소했어요.'))
  signal.throwIfAborted()
  signal.addEventListener('abort',()=>x.abort(),{once:true})
  x.send(body)
 })
}
async function save(expected,query,blob,poster,onProgress,signal){
 if(blob.size>limit)throw Error('보관함은 파일당 50MB까지 지원해요. 더 짧게 편집하거나 PC에 다운로드하세요.')
 const s=await session(expected)
 if(query.get('kind')==='edit'){
  const u=check(await client.auth.getUser()).user
  const count=await table().select('id',{count:'exact',head:true}).eq('user_id',expected).eq('kind','edit')
  check(count)
  if(count.count>=(profile(u).plan==='pro'?30:10))throw Error('Library limit reached / 보관함 저장 한도에 도달했어요.')
 }
 const head=new Uint8Array(await blob.slice(0,12).arrayBuffer())
 const format=String.fromCharCode(...head.slice(4,8))==='ftyp'?'mp4':head[0]===26&&head[1]===69&&head[2]===223&&head[3]===163?'webm':null
 if(!format)throw Error('MP4 또는 WebM 영상을 확인해 주세요.')
 const row={id:crypto.randomUUID(),title:query.get('title'),champ:query.get('champ'),style:query.get('style'),kind:query.get('kind'),format,seconds:Number(query.get('seconds')),size:blob.size}
 const v={...row,user_id:expected},paths=[key(v),key(v,true)]
 let inserting=false
 try{
  await upload(paths[0],blob,'video/'+format,s,n=>onProgress(n*92),signal)
  await upload(paths[1],poster,'image/jpeg',s,n=>onProgress(92+n*6),signal)
  await session(expected);signal.throwIfAborted()
  inserting=true
  const result=await table().insert(row)
  if(result.error){
   if(result.status>0&&result.status<500)inserting=false
   if(result.error.message?.includes('mad_limit')){inserting=false;throw Error('Library limit reached / 보관함 저장 한도에 도달했어요.')}
   check(result,'영상 정보를 저장하지 못했어요. 보관함을 확인해 주세요.')
  }
  onProgress(100)
 }catch(e){
  if(!inserting)await files.remove(paths).catch(()=>{})
  throw e
 }
}
async function delivery(action,data,expected){
 const headers={'Content-Type':'application/json','X-Studio':'1'}
 if(expected)headers.Authorization='Bearer '+(await session(expected)).access_token
 const res=await fetch('/api/delivery',{method:'POST',headers,body:JSON.stringify({...data,action})})
 if(!res.ok)throw Error(res.status===429?'잠시 후 다시 시도해 주세요.':res.status===403||res.status===410?'인증번호와 유효 시간을 확인하세요.':'이메일을 보내지 못했어요. PC 다운로드는 계속 이용할 수 있어요.')
 return res.json()
}
async function sendMovie(blob,expected,guest){
 const ext=blob.type.split(';')[0]==='video/mp4'?'mp4':'webm'
 const ticket=await delivery(expected?'member':'verify',{...guest,ext},expected)
 check(await client.storage.from('mad-delivery').uploadToSignedUrl(ticket.path,ticket.token,blob,{contentType:'video/'+ext}),'이메일용 영상 업로드 실패')
 try{await delivery('send',{id:ticket.id})}
 catch(err){err.retryTicket=ticket.id;throw err}
}
async function board(expected,action,args={}){
 await session(expected)
 const res=await client.rpc('movie_board',{action,...args})
 if(res.error?.message==='comment rate')throw Error('잠시 후 다시 시도해 주세요.')
 const rows=check(res,res.error?.code==='23505'?'이미 게시한 영상이에요.':'게시물을 처리하지 못했어요. 다시 시도해 주세요.')
 if(action==='feed'&&rows.length){
  const covers=await files.createSignedUrls(rows.map(p=>p.base+'.jpg'),600)
  const byPath=new Map((covers.data||[]).map(o=>[o.path,o.signedUrl]))
  for(const p of rows)p.poster=byPath.get(p.base+'.jpg')
 }
 return rows
}
async function sharedURL(expected,p){
 await session(expected)
 return check(await files.createSignedUrl(p.base+'.'+p.format,300),'영상을 열 수 없어요.').signedUrl
}
async function beta(action,payload={},uid){
 if(uid)await session(uid)
 const {data,error}=await client.rpc('beta',{action,payload})
 if(error)throw Error(error.message==='slow down'?'잠시 후 다시 시도해 주세요.':error.code==='23505'?'이미 평가한 영상입니다.':'요청을 처리하지 못했어요. 로그인과 입력 내용을 확인해 주세요.')
 return data
}
function watchSession(fn){
 const {data:{subscription}}=client.auth.onAuthStateChange((_,s)=>queueMicrotask(()=>fn(s?.user?.id)))
 return ()=>subscription.unsubscribe()
}
globalThis.madCloud={watchSession,beta,board,sharedURL,api,save,url,limit,delivery,sendMovie}

// Supabase confirmation links may contain credentials in the query or fragment.
function allowAnalytics(){try{return !navigator.globalPrivacyControl&&!localStorage.getItem('mmm-no-stats')}catch{return false}}
if(__VERCEL_ANALYTICS__ && allowAnalytics())inject({
 ...__VERCEL_ANALYTICS__,
 mode:'production',
 beforeSend(event){
  if(!allowAnalytics())return null
  const {origin,pathname}=new URL(event.url,location.origin)
  return {...event,url:origin+pathname}
 }
})
