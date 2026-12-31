import {randomInt,randomUUID,createHmac} from 'node:crypto'
const env=process.env
const project='https://fctmimpvutcvzlnwzqtc.supabase.co'
const clean=s=>s?.replace(/[\s\u200B-\u200D\u2060]/gu,'')
const sender=()=>clean(env.GMAIL_USER)?.toLowerCase()
const password=()=>clean(env.GMAIL_APP_PASSWORD)
const missing=()=>Object.entries({
 GMAIL_USER:/^[a-z0-9.]+@gmail\.com$/.test(sender()),
 GMAIL_APP_PASSWORD:/^[a-zA-Z0-9]{16}$/.test(password()),
 SUPABASE_SERVICE_ROLE_KEY:!!env.SUPABASE_SERVICE_ROLE_KEY,
 CRON_SECRET:!!env.CRON_SECRET?.trim()
}).filter(([,ok])=>!ok).map(([key])=>key)
const enabled=()=>missing().length===0
const token=value=>createHmac('sha256',env.SUPABASE_SERVICE_ROLE_KEY).update(value).digest('hex')
const ago=ms=>new Date(Date.now()-ms).toISOString()
const hour=3600000
const fail=status=>{throw Object.assign(Error(),{status})}
const ok =({data,error})=>{if(error)fail(503);return data}
export async function gmail(to,subject,text,id,makeTransport){
 if(!makeTransport)makeTransport=(await import('nodemailer')).default.createTransport
 const user=sender()
 const smtp=makeTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user,pass:password()},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true})
 try{
  const result=await smtp.sendMail({from:{name:'Mad Movie Maker',address:user},to:[{address:to}],subject,text,messageId:'<'+id+'@gmail.com>'})
  if(!result.accepted?.length)fail(502)
 }catch{fail(502)}finally{smtp.close()}
}
async function throttle(db,email,req){
 const ip=req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'unknown'
 const now=Date.now()
 // Atomic slots cap verification spam even across separate serverless instances.
 const slots=[email+'@'+Math.floor(now/60000),ip+'#'+Math.floor(now/10000)]
 // Atomic, bounded hourly budgets across all serverless instances.
 for(const [key,max] of [[email.toLowerCase(),5],[ip,20]]){
  let acquired=false
  for(let i=0;i<max;i++){
   const {error}=await db.from('mad_mail_rates').insert([{slot:token('hour:'+key+':'+Math.floor(now/hour)+':'+i)}])
   if(!error){acquired=true;break}
   if(error.code!=='23505')fail(503)
  }
  if(!acquired)fail(429)
 }
 const {error}=await db.from('mad_mail_rates').insert(slots.map(s=>({slot:token(s)})))
 if(error)fail(error.code==='23505'?429:503)
}
export async function serve(req,res,db,mail=gmail){
 const table=()=>db.from('mad_delivery'),files=db.storage.from('mad-delivery')
 if(req.method==='GET'){
  if(!env.CRON_SECRET||req.headers.authorization!=='Bearer '+env.CRON_SECRET)fail(401)
  const old=ok(await table().select('id,object_key').lt('created',ago(26*hour)).limit(1000))
  const paths=old.map(x=>x.object_key).filter(Boolean)
  if(paths.length)ok(await files.remove(paths))
  if(old.length)ok(await table().delete().in('id',old.map(x=>x.id)))
  ok(await db.from('mad_mail_rates').delete().lt('created',ago(hour)))
  return res.json({deleted:old.length})
 }
 if(req.method!=='POST'||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))fail(400)
 const {action,id,code,ext}=req.body||{}
 if(action==='code'||action==='member'||action==='test'){
  let email=String(req.body.email||'').trim().toLowerCase()
  if(action==='member'||action==='test'){
   const jwt=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
   if(!jwt)fail(401)
   const {data,error}=await db.auth.getUser(jwt)
   if(error||!data.user?.email_confirmed_at)fail(401)
   email=data.user.email
  }
  if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)||email.length>254)fail(400)
  if(action==='member'&&!['mp4','webm'].includes(ext))fail(400)
  await throttle(db,email,req)
  const key=randomUUID()
  if(action==='test'){
   await mail(email,'Mad Movie Maker · 발송 테스트','이메일 발송 테스트입니다. 영상이나 다운로드 링크는 포함되지 않았습니다.',key)
   return res.json({sent:true})
  }
  if(action==='code'){
   const pin=String(randomInt(100000,1000000))
   ok(await table().insert({id:key,recipient:email,challenge:token(key+pin),phase:'verify'}))
   await mail(email,'Mad Movie Maker · 이메일 인증 / Verification',pin+'\n\n10분 이내에 인증번호를 입력하세요. 직접 요청하지 않았다면 무시하세요.\nEnter this code within 10 minutes. Ignore this email if you did not request it.',key)
   return res.json({id:key})
  }
  return ticket(key,ext,email)
 }
 async function ticket(key,format,email,attempts){
  const object_key=randomUUID()+'.'+format
  const record={object_key,phase:'upload',challenge:null}
  if(attempts===undefined)ok(await table().insert({id:key,recipient:email,...record}))
  else if(!ok(await table().update(record).eq('id',key).eq('phase','verify').eq('attempts',attempts).select('id').maybeSingle()))fail(409)
  const signed=ok(await files.createSignedUploadUrl(object_key))
  return res.json({id:key,path:object_key,token:signed.token})
 }
 if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))fail(400)
 const row=ok(await table().select('*').eq('id',id).maybeSingle())
 if(!row||Date.parse(row.created)<Date.now()-hour)fail(410)
 if(action==='verify'){
  if(!['mp4','webm'].includes(ext)||!/^\d{6}$/.test(code)||row.phase!=='verify'||row.attempts>=5||Date.parse(row.created)<Date.now()-600000)fail(410)
  if(token(id+code)!==row.challenge||row.recipient!==String(req.body.email).toLowerCase()){
   ok(await table().update({attempts:row.attempts+1}).eq('id',id).eq('attempts',row.attempts))
   fail(403)
  }
  return ticket(id,ext,row.recipient,row.attempts)
 }
 if(action!=='send'||row.phase!=='upload')fail(409)
 // The destination and path are fixed by the ticket. Clients cannot provide URLs.
 const path=row.object_key
 const {signedUrl}=ok(await files.createSignedUrl(path,86400,{download:'mad-movie.'+path.split('.').pop()}))
 const sample=await fetch(signedUrl,{headers:{Range:'bytes=0-11'}})
 if(sample.status!==206&&sample.status!==200){await sample.body?.cancel();fail(400)}
 const reader=sample.body.getReader()
 let bytes=Buffer.alloc(0)
 try{while(bytes.length<12){const {value,done}=await reader.read();if(done)break;bytes=Buffer.concat([bytes,Buffer.from(value.subarray(0,12))])}}finally{await reader.cancel()}
 if(bytes.length<12)fail(400)
 if(path.endsWith('.mp4')?bytes.toString('ascii',4,8)!=='ftyp':bytes.toString('hex',0,4)!=='1a45dfa3')fail(400)
 if(!ok(await table().update({phase:'sent'}).eq('id',id).eq('phase','upload').select('id').maybeSingle()))fail(409)
 try{
  await mail(row.recipient,'Mad Movie Maker · 매드무비 완성 / Your video is ready','아래 링크에서 24시간 이내에 영상을 다운로드하세요. 링크를 가진 사람은 누구나 열 수 있으니 공유에 주의하세요.\nDownload within 24 hours. Anyone with this link can access your video.\n\n'+signedUrl,'video-'+id)
 }catch(e){await table().update({phase:'upload'}).eq('id',id);throw e}
 return res.json({sent:true})
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method==='GET'&&!req.headers.authorization)return res.json({enabled:enabled()})
 const diagnose=req.method==='POST'&&req.body?.action==='diagnose'
 if(!diagnose&&req.method!=='GET'&&!enabled())return res.status(503).json({enabled:false})
 try{
  const {createClient}=await import('@supabase/supabase-js')
  if(diagnose){
   const auth=req.headers.authorization
   if(!auth?.startsWith('Bearer ')||req.headers['x-studio']!=='1')fail(401)
   const client=createClient(project,env.SUPABASE_ANON_KEY||env.SUPABASE_SERVICE_ROLE_KEY,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}})
   const role=await client.rpc('beta',{action:'role',payload:{}})
   if(role.error||role.data!==true)fail(403)
   return res.json({missing:missing()})
  }
  const db=createClient(project,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  return await serve(req,res,db)
 }catch(e){return res.status(e.status||503).json({sent:false})}
}
