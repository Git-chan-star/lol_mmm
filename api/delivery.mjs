import {randomInt,randomUUID,createHmac} from 'node:crypto'
const env=process.env
const project='https://fctmimpvutcvzlnwzqtc.supabase.co'
const enabled=()=>!!(env.RESEND_API_KEY&&env.MAD_FROM&&env.SUPABASE_SERVICE_ROLE_KEY&&env.CRON_SECRET)
const token=value=>createHmac('sha256',env.SUPABASE_SERVICE_ROLE_KEY).update(value).digest('hex')
const ago=ms=>new Date(Date.now()-ms).toISOString()
const hour=3600000
const fail=status=>{throw Object.assign(Error(),{status})}
const ok=({data,error})=>{if(error)fail(503);return data}
async function mail(to,subject,text,id){
 const response=await fetch('https://api.resend.com/emails',{
  method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':id},
  body:JSON.stringify({from:env.MAD_FROM,to:[to],subject,text})
 })
 if(!response.ok)fail(502)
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
export async function serve(req,res,db){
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
 if(action==='code'||action==='member'){
  let email=String(req.body.email||'').trim().toLowerCase()
  if(action==='member'){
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
  if(action==='code'){
   const pin=String(randomInt(100000,1000000))
   ok(await table().insert({id:key,recipient:email,challenge:token(key+pin),phase:'verify'}))
   await mail(email,'Mad Movie Maker · Email verification',pin+' is your one-time code. It expires in 10 minutes. Ignore this if you did not request a video.',key)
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
 if(!row||row.created<ago(hour))fail(410)
 if(action==='verify'){
  if(!['mp4','webm'].includes(ext)||!/^\d{6}$/.test(code)||row.phase!=='verify'||row.attempts>=5||row.created<ago(600000))fail(410)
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
 if(sample.status!==206){await sample.body?.cancel();fail(400)}
 const bytes=Buffer.from(await sample.arrayBuffer())
 if(path.endsWith('.mp4')?bytes.toString('ascii',4,8)!=='ftyp':bytes.toString('hex',0,4)!=='1a45dfa3')fail(400)
 if(!ok(await table().update({phase:'sent'}).eq('id',id).eq('phase','upload').select('id').maybeSingle()))fail(409)
 try{
  await mail(row.recipient,'Mad Movie Maker · Your video is ready','Download your video within 24 hours. Anyone with this private link can access it.\n\n'+signedUrl,'video-'+id)
 }catch(e){await table().update({phase:'upload'}).eq('id',id);throw e}
 return res.json({sent:true})
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method==='GET'&&!req.headers.authorization)return res.json({enabled:enabled()})
 if(!enabled())return res.status(503).json({enabled:false})
 try{
  const {createClient}=await import('@supabase/supabase-js')
  const db=createClient(project,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  return await serve(req,res,db)
 }catch(e){return res.status(e.status||503).json({sent:false})}
}
